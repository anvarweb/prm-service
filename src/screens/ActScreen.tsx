// ===== Акт обслуживания: компактный экран + точный печатный бланк =====
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { companionSeqsOf, generateId, realDateStr } from '../data/store';
import type { ActEntry, ActPassenger, AppData, FlightBlock } from '../data/store';
import { hmOf } from '../data/store';
import { parseSeqs, routeText } from '../data/boardingPass';
import type { BoardingPassData } from '../data/boardingPass';
import { lookupFlight, normalizeFlightNumber } from '../data/flightLookup';
import { Btn, Card, cx } from '../ui';

// ---------- helpers ----------

function emptyPax(): ActPassenger {
  return { fullName: '', seq: '', remark: '', note: '', companionSeqs: [] };
}

function emptyDraft(agentName: string): ActEntry {
  return {
    id: '',
    createdAt: '',
    date: '',
    airport: '',
    direction: '',
    flightNumber: '',
    bord: '',
    depPlan: '',
    arrPlan: '',
    depFact: '',
    arrFact: '',
    planRole: 'dep',
    factRole: 'dep',
    rmsTime: '',
    serviceStart: '',
    sabTime: '',
    borderTime: '',
    ambuliftTime: '',
    msAircraftTime: '',
    ambuliftDockTime: '',
    boardingTime: '',
    ambuliftDepartTime: '',
    serviceEnd: '',
    conditions: '',
    deboardedCount: '',
    refusedCount: '',
    passengers: [emptyPax()],
    agentName,
    acRepresentative: '',
  };
}

function keepFilledPax(passengers: ActPassenger[]): ActPassenger[] {
  return passengers.filter(
    (p) =>
      (p.fullName || '').trim() ||
      (p.seq || '').trim() ||
      companionSeqsOf(p).length > 0 ||
      (p.remark || '').trim() ||
      (p.note || '').trim()
  );
}

export function actVisibility(conditions: string) {
  const list = conditions
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const isDomestic = list.includes('ВВЛ') && !list.includes('МВЛ');
  const hasAmbulift = list.includes('Амбулифт');
  return { isDomestic, hasAmbulift, showBorder: !isDomestic, showAmbulift: hasAmbulift };
}

function nowHM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const BASE_CONDITIONS = ['— не выбрано —', 'Амбулифт', 'МВЛ', 'ВВЛ', 'Амбулифт, МВЛ', 'Амбулифт, ВВЛ'];

function timeField(value: string, onChange: (v: string) => void): ReactNode {
  return (
    <input
      className="field-input !w-full !py-1 text-center font-mono !text-[13px]"
      placeholder="--:--"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export default function ActScreen({
  agentNameUpper,
  data,
  activePeriodId,
  freshFlight,
  scanData,
  pendingScans,
  onConsumePendingScans,
  onSaveAct,
  onDeleteAct,
  toast,
  airlabsKey,
}: {
  agentNameUpper: string;
  data: AppData;
  activePeriodId?: string;
  freshFlight: FlightBlock | null;
  scanData: BoardingPassData | null;
  pendingScans: BoardingPassData[];
  onConsumePendingScans: () => void;
  onSaveAct: (entry: ActEntry) => void;
  onDeleteAct: (id: string) => void;
  toast: (text: string) => void;
  airlabsKey?: string;
}) {
  const [draft, setDraft] = useState<ActEntry>(() => emptyDraft(agentNameUpper));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savedOpen, setSavedOpen] = useState(false);
  const [paxOpen, setPaxOpen] = useState(true);
  const [sprTexts, setSprTexts] = useState<Record<number, string>>({});
  const paperRef = useRef<HTMLDivElement | null>(null);

  // ---------- Автозаполнение из рейса ----------
  useEffect(() => {
    if (!freshFlight) return;
    const f = freshFlight;
    setDraft((prev) => {
      const conditions = [f.parkingType === 'field' ? 'Амбулифт' : '', f.flightType]
        .filter(Boolean)
        .join(', ');
      const planRole: 'dep' | 'arr' =
        f.direction === 'arrival' ? 'arr' : f.direction === 'departure' ? 'dep' : prev.planRole || 'dep';
      const touchTime = hmOf(f.enteredAt || f.date) || nowHM();
      const passengers: ActPassenger[] = [
        {
          fullName: f.passengerName || '',
          seq: f.boardingSeq || '',
          remark: f.categoryCode || '',
          note: f.passengerNote || '',
          companionSeqs: [],
        },
      ];
      return {
        ...prev,
        date: realDateStr(new Date(f.date)),
        flightNumber: f.flightNumber && f.flightNumber !== '—' ? f.flightNumber : prev.flightNumber,
        bord: f.bord || '',
        direction: f.routeInfo || prev.direction,
        conditions,
        planRole,
        factRole: planRole,
        passengers,
        rmsTime: !prev.rmsTime ? touchTime : prev.rmsTime,
        periodId: prev.periodId || f.periodId || activePeriodId,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshFlight]);

  // ---------- Автозаполнение из скана ----------
  const applyScan = (scan: BoardingPassData) => {
    setDraft((prev) => {
      const next: ActEntry = { ...prev };
      if (!next.date && scan.flightDate) next.date = scan.flightDate;
      if (!next.flightNumber && scan.flightNumber) next.flightNumber = scan.flightNumber;
      if ((scan.fromAirport || scan.toAirport) && !next.direction) {
        next.direction = routeText(scan.fromAirport, scan.toAirport);
      }
      const p = scan.passengerName || '';
      const s = scan.seq || '';
      const dup =
        (s !== '' && next.passengers.some((x) => (x.seq || '') === s)) ||
        (p !== '' && next.passengers.some((x) => (x.fullName || '') === p));
      if (dup) return next;
      const row: ActPassenger = { fullName: p, seq: s, remark: '', note: '', companionSeqs: [] };
      const emptyIdx = next.passengers.findIndex(
        (x) =>
          !(x.fullName || '').trim() &&
          !(x.seq || '').trim() &&
          companionSeqsOf(x).length === 0 &&
          !(x.remark || '').trim() &&
          !(x.note || '').trim()
      );
      const passengers = [...next.passengers];
      if (emptyIdx >= 0) passengers[emptyIdx] = row;
      else passengers.push(row);
      return { ...next, passengers };
    });
  };

  useEffect(() => {
    if (scanData) applyScan(scanData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanData]);

  useEffect(() => {
    if (pendingScans.length === 0) return;
    for (const s of pendingScans) applyScan(s);
    onConsumePendingScans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingScans]);

  // ---------- Правка полей ----------
  const set = <K extends keyof ActEntry>(key: K, value: ActEntry[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const setPax = (i: number, patch: Partial<ActPassenger>) =>
    setDraft((prev) => {
      const passengers = prev.passengers.map((p, idx) => (idx === i ? { ...p, ...patch } : p));
      return { ...prev, passengers };
    });

  const removePax = (i: number) =>
    setDraft((prev) => {
      const passengers = prev.passengers.filter((_, idx) => idx !== i);
      return { ...prev, passengers: passengers.length ? passengers : [emptyPax()] };
    });

  const addPax = () => {
    setPaxOpen(true);
    setDraft((prev) => ({ ...prev, passengers: [...prev.passengers, emptyPax()] }));
  };

  // ---------- Видимость графов и нумерация ----------
  const vis = actVisibility(draft.conditions);
  const conditionsOptions = useMemo(() => {
    const list = [...BASE_CONDITIONS];
    const raw = draft.conditions.trim();
    if (raw && !list.includes(raw) && raw !== '— не выбрано —') list.push(raw);
    return list;
  }, [draft.conditions]);

  const rows: Array<{ key: string; n: number }> = [];
  const pushRow = (key: string, show: boolean) => {
    if (show) rows.push({ key, n: rows.length + 1 });
  };
  pushRow('flight', true);
  pushRow('bord', true);
  pushRow('plan', true);
  pushRow('fact', true);
  pushRow('rms', true);
  pushRow('serviceStart', true);
  pushRow('sab', true);
  pushRow('border', vis.showBorder);
  pushRow('ambulift', vis.showAmbulift);
  pushRow('msAircraft', true);
  pushRow('ambuliftDock', vis.showAmbulift);
  pushRow('boarding', true);
  pushRow('serviceEnd', true);
  pushRow('conditions', true);
  const nOf = (key: string): number => rows.find((r) => r.key === key)?.n || 0;

  // ---------- Datalist из прошлых актов ----------
  const pastFlights = useMemo(
    () => [...new Set(data.acts.map((a) => a.flightNumber).filter(Boolean))],
    [data.acts]
  );
  const pastDirections = useMemo(
    () => [...new Set(data.acts.map((a) => a.direction).filter(Boolean))],
    [data.acts]
  );
  const pastBords = useMemo(
    () => [...new Set(data.acts.map((a) => a.bord).filter(Boolean))],
    [data.acts]
  );

  // ---------- Ручной поиск борта ----------
  const manualLookup = async () => {
    const num = normalizeFlightNumber(draft.flightNumber);
    if (!num) return;
    const res = await lookupFlight(num, airlabsKey);
    if (!res) {
      toast(
        airlabsKey ? 'Рейс не найден — проверьте номер' : 'Рейс не найден. Ключ AirLabs не задан — см. «Справка»'
      );
      return;
    }
    if (res.registration) set('bord', res.registration);
    const parts = [
      res.registration ? `Борт ${res.registration}` : 'Борт не найден.',
      res.airlineName ? ` • ${res.airlineName}` : '',
      res.originIata || res.destinationIata ? ` • ${res.originIata || '—'}→${res.destinationIata || '—'}` : '',
      res.aircraftType ? ` • ${res.aircraftType}` : '',
    ];
    toast(parts.join('').trim());
  };

  // ---------- Сохранение ----------
  const save = () => {
    const prev = editingId ? data.acts.find((a) => a.id === editingId) : undefined;
    const entry: ActEntry = {
      ...draft,
      passengers: keepFilledPax(draft.passengers),
      id: editingId || generateId(),
      createdAt: prev?.createdAt || new Date().toISOString(),
      sentToAdminAt: prev?.sentToAdminAt,
      periodId: draft.periodId || activePeriodId,
    };
    onSaveAct(entry);
    setEditingId(entry.id);
    toast('Акт сохранён');
  };

  const editSaved = (act: ActEntry) => {
    setDraft({
      ...act,
      passengers: act.passengers.length ? act.passengers.map((p) => ({ ...p })) : [emptyPax()],
    });
    setEditingId(act.id);
    setSavedOpen(false);
    setPaxOpen(true);
    setSprTexts({});
  };

  const newAct = () => {
    setDraft(emptyDraft(agentNameUpper));
    setEditingId(null);
    setSprTexts({});
  };

  // ---------- Печать / PDF ----------
  // Растр html2canvas в PDF выглядел бледнее экрана (тонкий серый текст).
  // Печать средствами браузера даёт векторный текст — как в образце
  // «Правильный Акт»: бланк 794 px = 210 мм на всю ширину листа A4.
  const printAct = () => {
    const el = paperRef.current;
    if (!el) return;
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc) {
      frame.remove();
      return;
    }
    doc.head.innerHTML =
      '<meta charset="utf-8"><title>Акт обслуживания пассажиров</title>' +
      '<style>@page { size: A4 portrait; margin: 0; } ' +
      // В приложении Tailwind задаёт box-sizing: border-box всем элементам;
      // без него в печатном документе ячейки выше и бланк вылезает на 2-ю страницу
      '*, *::before, *::after { box-sizing: border-box; } ' +
      'html, body { margin: 0; padding: 0; background: #ffffff; }</style>';
    doc.body.innerHTML = el.outerHTML;
    const run = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        /* диалог печати не открылся */
      }
      window.setTimeout(() => frame.remove(), 10000);
    };
    if (doc.readyState === 'complete') window.setTimeout(run, 100);
    else frame.onload = () => window.setTimeout(run, 100);
  };

  // ---------- Компактные ячейки граф ----------
  const cell = (key: string, label: string, control: ReactNode, wide = false) => (
    <div
      key={key}
      className={cx(
        'flex items-center gap-1.5 rounded-lg border border-gray-800 bg-gray-950 px-2 py-1',
        wide && 'col-span-2'
      )}
    >
      <span className="w-[104px] shrink-0 text-[10px] leading-tight text-gray-400" title={label}>
        {nOf(key)}. {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1">{control}</div>
    </div>
  );

  const paxFilled = keepFilledPax(draft.passengers);

  return (
    <div className="space-y-2">
      {/* Режим редактирования */}
      {editingId ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5">
          <span className="text-[12px] font-semibold text-amber-300">✏️ Изменяется сохранённый акт</span>
          <Btn variant="default" className="!px-2.5 !py-1 text-[11px]" onClick={newAct}>
            🆕 Новый
          </Btn>
        </div>
      ) : null}

      {/* Сохранённые акты */}
      <Btn variant="default" className="w-full !py-1.5 text-[12px]" onClick={() => setSavedOpen((v) => !v)}>
        🗂 Сохранённые акты ({data.acts.length})
      </Btn>
      {savedOpen && (
        <Card className="space-y-1.5">
          {data.acts.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-gray-800 bg-gray-950 px-2.5 py-1.5"
            >
              <div className="min-w-0">
                <div className="truncate text-[13px] font-bold text-gray-100">
                  {a.flightNumber || '— без рейса'} · {a.date || '—'}
                </div>
                <div className="truncate text-[11px] text-gray-500">
                  {a.direction || ''}
                  {a.createdAt ? ` · ${new Date(a.createdAt).toLocaleString('ru-RU')}` : ''}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Btn variant="default" className="!px-2 !py-1 text-[11px]" onClick={() => editSaved(a)}>
                  ✏️
                </Btn>
                <Btn
                  variant="default"
                  className="!px-2 !py-1 text-[11px]"
                  onClick={() => {
                    if (window.confirm('Удалить акт?')) onDeleteAct(a.id);
                  }}
                >
                  🗑
                </Btn>
              </div>
            </div>
          ))}
        </Card>
      )}

      {/* Шапка */}
      <Card className="space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <input
            className="field-input"
            placeholder="Дата — ДД.ММ.ГГГГ"
            value={draft.date}
            onChange={(e) => set('date', e.target.value)}
          />
          <input
            className="field-input"
            placeholder="Аэропорт"
            value={draft.airport}
            onChange={(e) => set('airport', e.target.value)}
          />
        </div>
        <input
          className="field-input"
          list="act-directions"
          placeholder="Направление: откуда → куда"
          value={draft.direction}
          onChange={(e) => set('direction', e.target.value)}
        />
        <datalist id="act-directions">
          {pastDirections.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
      </Card>

      {/* Графы 1–16, компактно в две колонки */}
      <Card className="space-y-1.5">
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {/* 1. Рейс — во всю ширину */}
          <div className="col-span-2 flex items-center gap-1.5 rounded-lg border border-gray-800 bg-gray-950 px-2 py-1">
            <span className="w-[104px] shrink-0 text-[10px] leading-tight text-gray-400">
              {nOf('flight')}. Номер рейса (с кодом АК)
            </span>
            <input
              className="field-input uppercase"
              list="act-flights"
              value={draft.flightNumber}
              onChange={(e) => set('flightNumber', e.target.value.toUpperCase())}
            />
            <datalist id="act-flights">
              {pastFlights.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>
          {/* 2. Борт — во всю ширину */}
          <div className="col-span-2 flex items-center gap-1.5 rounded-lg border border-gray-800 bg-gray-950 px-2 py-1">
            <span className="w-[104px] shrink-0 text-[10px] leading-tight text-gray-400">
              {nOf('bord')}. Номер борта
            </span>
            <input
              className="field-input uppercase"
              list="act-bords"
              value={draft.bord}
              onChange={(e) => set('bord', e.target.value.toUpperCase())}
            />
            <datalist id="act-bords">
              {pastBords.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
            <Btn variant="default" className="!px-2 !py-1 text-[11px]" onClick={() => void manualLookup()}>
              🔎
            </Btn>
          </div>

          {/* 3. План */}
          <div className="flex items-center gap-1.5 rounded-lg border border-gray-800 bg-gray-950 px-2 py-1">
            <span className="w-[104px] shrink-0 text-[10px] leading-tight text-gray-400">
              {nOf('plan')}. Время план
            </span>
            <select
              className="field-input !w-[72px] !py-1 !text-[12px]"
              value={draft.planRole || 'dep'}
              onChange={(e) => set('planRole', e.target.value as 'dep' | 'arr')}
            >
              <option value="dep">Вылет</option>
              <option value="arr">Прилёт</option>
            </select>
            <>
              {timeField(
                (draft.planRole || 'dep') === 'dep' ? draft.depPlan : draft.arrPlan,
                (v) => ((draft.planRole || 'dep') === 'dep' ? set('depPlan', v) : set('arrPlan', v))
              )}
              <Btn
                variant="default"
                className="!px-1.5 !py-1 text-[10px]"
                onClick={() =>
                  (draft.planRole || 'dep') === 'dep' ? set('depPlan', nowHM()) : set('arrPlan', nowHM())
                }
              >
                ⏱
              </Btn>
            </>
          </div>
          {/* 4. Факт */}
          {cell(
            'fact',
            `Факт — ${(draft.planRole || 'dep') === 'dep' ? 'вылет' : 'прилёт'}`,
            <>
              {timeField(
                (draft.planRole || 'dep') === 'dep' ? draft.depFact : draft.arrFact,
                (v) => ((draft.planRole || 'dep') === 'dep' ? set('depFact', v) : set('arrFact', v))
              )}
              <Btn
                variant="default"
                className="!px-1.5 !py-1 text-[10px]"
                onClick={() =>
                  (draft.planRole || 'dep') === 'dep' ? set('depFact', nowHM()) : set('arrFact', nowHM())
                }
              >
                ⏱
              </Btn>
            </>
          )}
          {/* 5–7 */}
          {cell(
            'rms',
            'Вызов-заявка',
            <>
              {timeField(draft.rmsTime, (v) => set('rmsTime', v))}
              <Btn variant="default" className="!px-1.5 !py-1 text-[10px]" onClick={() => set('rmsTime', nowHM())}>
                ⏱
              </Btn>
            </>
          )}
          {cell(
            'serviceStart',
            'Начало обслуж.',
            <>
              {timeField(draft.serviceStart || '', (v) => set('serviceStart', v))}
              <Btn variant="default" className="!px-1.5 !py-1 text-[10px]" onClick={() => set('serviceStart', nowHM())}>
                ⏱
              </Btn>
            </>
          )}
          {cell(
            'sab',
            'Прохождение САБ',
            <>
              {timeField(draft.sabTime, (v) => set('sabTime', v))}
              <Btn variant="default" className="!px-1.5 !py-1 text-[10px]" onClick={() => set('sabTime', nowHM())}>
                ⏱
              </Btn>
            </>
          )}
          {vis.showBorder &&
            cell(
              'border',
              'Таможня/граница',
              <>
                {timeField(draft.borderTime, (v) => set('borderTime', v))}
                <Btn
                  variant="default"
                  className="!px-1.5 !py-1 text-[10px]"
                  onClick={() => set('borderTime', nowHM())}
                >
                  ⏱
                </Btn>
              </>
            )}
          {vis.showAmbulift &&
            cell('ambulift', 'Приб. на МС амбул.', timeField(draft.ambuliftTime, (v) => set('ambuliftTime', v)))}
          {cell(
            'msAircraft',
            'Приб. на МС ВС',
            <>
              {timeField(draft.msAircraftTime || '', (v) => set('msAircraftTime', v))}
              <Btn
                variant="default"
                className="!px-1.5 !py-1 text-[10px]"
                onClick={() => set('msAircraftTime', nowHM())}
              >
                ⏱
              </Btn>
            </>
          )}
          {vis.showAmbulift &&
            cell('ambuliftDock', 'Подгон амбул.', timeField(draft.ambuliftDockTime || '', (v) => set('ambuliftDockTime', v)))}
          {cell(
            'boarding',
            'Посадка/снятие',
            <>
              {timeField(draft.boardingTime, (v) => set('boardingTime', v))}
              <Btn
                variant="default"
                className="!px-1.5 !py-1 text-[10px]"
                onClick={() => set('boardingTime', nowHM())}
              >
                ⏱
              </Btn>
            </>
          )}
          {cell(
            'serviceEnd',
            'Окончание обслуж.',
            <>
              {timeField(draft.serviceEnd || '', (v) => set('serviceEnd', v))}
              <Btn
                variant="default"
                className="!px-1.5 !py-1 text-[10px]"
                onClick={() => set('serviceEnd', nowHM())}
              >
                ⏱
              </Btn>
            </>
          )}

          {/* 15. Условия — во всю ширину */}
          <div className="col-span-2 flex items-center gap-1.5 rounded-lg border border-gray-800 bg-gray-950 px-2 py-1">
            <span className="w-[104px] shrink-0 text-[10px] leading-tight text-gray-400">
              {nOf('conditions')}. Условия обслуживания
            </span>
            <select
              className="field-input"
              value={draft.conditions || '— не выбрано —'}
              onChange={(e) => set('conditions', e.target.value === '— не выбрано —' ? '' : e.target.value)}
            >
              {conditionsOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {/* Снято / отказ */}
      <Card>
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <div className="mb-0.5 text-[10px] font-semibold text-gray-400">снято пассажиров</div>
            <input
              className="field-input text-center"
              value={draft.deboardedCount || ''}
              onChange={(e) => set('deboardedCount', e.target.value)}
            />
          </div>
          <div>
            <div className="mb-0.5 text-[10px] font-semibold text-gray-400">отказ от обслуживания</div>
            <input
              className="field-input text-center"
              value={draft.refusedCount || ''}
              onChange={(e) => set('refusedCount', e.target.value)}
            />
          </div>
        </div>
      </Card>

      {/* Пассажиры (сворачиваются) */}
      <Card className="space-y-1.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPaxOpen((v) => !v)}
            className="text-[13px] font-bold text-gray-200"
          >
            👥 Пассажиры ({paxFilled.length}) {paxOpen ? '▾' : '▸'}
          </button>
          <Btn variant="default" className="!px-2 !py-1 text-[11px]" onClick={addPax}>
            + Пассажир
          </Btn>
        </div>
        {paxOpen && (
          <div className="space-y-1.5">
            {draft.passengers.map((p, i) => {
              const spr = companionSeqsOf(p);
              return (
                <div
                  key={i}
                  className={cx(
                    'rounded-lg border p-2',
                    spr.length > 0 ? 'border-amber-500/50 bg-amber-500/5' : 'border-gray-800 bg-gray-950'
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-gray-500">№ {i + 1}</span>
                    <input
                      className="field-input flex-1"
                      placeholder="Ф.И.О. пассажира"
                      value={p.fullName}
                      onChange={(e) => setPax(i, { fullName: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => removePax(i)}
                      className="px-1 text-[14px] leading-none text-gray-500 hover:text-rose-400"
                      aria-label="Удалить пассажира"
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    <input
                      className="field-input font-mono !text-[12px]"
                      placeholder="SEQ №"
                      value={p.seq || ''}
                      onChange={(e) => setPax(i, { seq: e.target.value.replace(/\D/g, '') })}
                    />
                    <input
                      className="field-input font-mono !text-[12px]"
                      placeholder="СПР (запятая)"
                      value={sprTexts[i] ?? spr.join(', ')}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSprTexts((s) => ({ ...s, [i]: v }));
                        setPax(i, { companionSeqs: parseSeqs(v) });
                      }}
                      onBlur={() =>
                        setSprTexts((s) => {
                          const next = { ...s };
                          delete next[i];
                          return next;
                        })
                      }
                    />
                    <input
                      className="field-input !text-[12px]"
                      placeholder="РЕМАРКА"
                      value={p.remark || ''}
                      onChange={(e) => setPax(i, { remark: e.target.value })}
                    />
                  </div>
                  <input
                    className="field-input mt-1 !text-[12px] !text-sky-300"
                    placeholder="Примечание"
                    value={p.note}
                    onChange={(e) => setPax(i, { note: e.target.value })}
                  />
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Подписи */}
      <Card>
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <div className="mb-0.5 text-[10px] font-semibold text-gray-400">Подпись Ф.И.О. Агент</div>
            <input
              className="field-input uppercase"
              value={draft.agentName}
              onChange={(e) => set('agentName', e.target.value.toUpperCase())}
              placeholder={agentNameUpper}
            />
          </div>
          <div>
            <div className="mb-0.5 text-[10px] font-semibold text-gray-400">
              Подпись, Ф.И.О. Представитель авиакомпании
            </div>
            <input
              className="field-input"
              value={draft.acRepresentative}
              onChange={(e) => set('acRepresentative', e.target.value)}
            />
          </div>
        </div>
      </Card>

      <div className="flex gap-2 pb-2">
        <Btn variant="primary" className="flex-1" onClick={save}>
          💾 Сохранить акт
        </Btn>
        <Btn variant="default" className="flex-1" onClick={printAct}>
          🖨 Печать / PDF
        </Btn>
      </div>

      {/* Предпросмотр: тот же бумажный бланк в уменьшенном виде, подгоняется под экран */}
      <PaperPreview draft={draft} />

      {/* Скрытый печатный бланк A4 — точный формат бумажного акта */}
      <div style={{ position: 'fixed', top: 0, left: -10000, width: 794 }} aria-hidden>
        <div
          id="act-paper"
          ref={paperRef}
          style={paperStyle}
        >
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, lineHeight: '20px', marginBottom: 8 }}>
            Акт обслуживания пассажиров с ограниченной подвижностью в а/п Домодедово
          </div>
          <div style={{ position: 'relative', height: 22 }}>
            <span style={{ position: 'absolute', left: 110, top: 8.2, whiteSpace: 'nowrap' }}>
              Дата/<i>date</i>
            </span>
            <FitText
              text={draft.date}
              style={{ position: 'absolute', left: 173, width: 411, top: 0.9 }}
            />
            <div style={{ position: 'absolute', left: 167, width: 423, bottom: 0, borderBottom: '1px solid #000' }} />
          </div>
          <PaperBlank draft={draft} />
          <div style={{ position: 'relative', height: 33 }}>
            <b style={{ position: 'absolute', left: 0, top: 21.2 }}>снято пассажиров</b>
            <FitText
              text={draft.deboardedCount || ''}
              style={{ position: 'absolute', left: 126, width: 117, top: 11.9 }}
            />
            <b style={{ position: 'absolute', left: 264, top: 21.2 }}>отказ от обслуживания</b>
            <FitText
              text={draft.refusedCount || ''}
              style={{ position: 'absolute', left: 420, width: 124, top: 11.9 }}
            />
            <div style={{ position: 'absolute', left: 120, width: 130, bottom: 0, borderBottom: '1px solid #000' }} />
            <div style={{ position: 'absolute', left: 414, width: 130, bottom: 0, borderBottom: '1px solid #000' }} />
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
            <thead>
              <tr>
                <th style={{ ...paperTh, width: 62 }}>№ п/п</th>
                <th style={{ ...paperTh, padding: '4px 6px' }}>
                  Ф.И.О. пассажира
                  <br />
                  <i style={{ fontWeight: 400 }}>Name</i>
                </th>
                <th style={{ ...paperTh, width: 90 }}>SEQ №</th>
                <th style={{ ...paperTh, width: 190, padding: '4px 6px' }}>
                  Примечание (Ремарка):
                  <br />
                  <i style={{ fontWeight: 400 }}>Note:</i>
                </th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const tableRows: Array<{ fullName: string; seq: string; noteText: string }> = paxFilled.map(
                  (p) => ({
                    fullName: p.fullName,
                    seq: p.seq || '',
                    noteText: [p.remark, p.note].filter(Boolean).join(', '),
                  }),
                );
                const total = Math.max(9, tableRows.length);
                const out = [];
                for (let i = 0; i < total; i++) {
                  const r = tableRows[i];
                  out.push(
                    <tr key={i}>
                      <td style={{ ...paperTd, textAlign: 'center' }}>{i + 1}</td>
                      <td style={paperTd}>{r?.fullName || ''}</td>
                      <td style={{ ...paperTd, textAlign: 'center' }}>{r?.seq || ''}</td>
                      <td style={paperTd}>{r?.noteText || ''}</td>
                    </tr>
                  );
                }
                return out;
              })()}
            </tbody>
          </table>
          <div style={{ marginTop: 22.5 }}>
            Подпись Ф.И.О. <span style={{ ...paperLine, width: 320 }}>{draft.agentName}</span>
            <div style={{ fontStyle: 'italic', fontSize: 11, marginTop: 1 }}>Агент</div>
          </div>
          <div style={{ marginTop: 16 }}>
            Подпись, Ф.И.О <span style={{ ...paperLine, width: 320 }}>{draft.acRepresentative}</span>
            <div style={{ fontStyle: 'italic', fontSize: 11, marginTop: 1 }}>
              Представитель
              <br />
              авиакомпании
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Стили бумажного бланка A4: единые для скрытого печатного бланка и предпросмотра
const paperStyle: CSSProperties = {
  width: 794,
  background: '#ffffff',
  color: '#000000',
  fontFamily: "'Times New Roman', Times, serif",
  fontSize: 13,
  lineHeight: 1.35,
  // Геометрия снята с образца «Правильный Акт» (794×1080) попиксельно:
  // заголовок с 35 px, снизу поля листа. Строки «Время отгона амбулифта»
  // (25 px) и «Примечания» (24 px) удалены: 1080 − 49 = 1031 px.
  padding: '35px 44px 45px',
  // если пассажиров много и таблица выше — бланк вырастает, но остаётся
  // на одном листе A4 (лимит 1123 px)
  minHeight: 1031,
  boxSizing: 'border-box',
};

const paperTh: CSSProperties = {
  border: '1px solid #000',
  padding: '5px 6px',
  fontSize: 12,
  lineHeight: '15px',
  textAlign: 'center',
  verticalAlign: 'middle',
};
const paperTd: CSSProperties = {
  border: '1px solid #000',
  padding: '4px 6px',
  fontSize: 12,
  lineHeight: '16px',
  height: 28,
  // Текст по центру строки: ФИО больше не садится на нижнюю границу
  verticalAlign: 'middle',
  // Длинное ФИО переносится внутри графы, а не вылезает за неё
  wordBreak: 'break-word',
};
const paperLine: CSSProperties = {
  display: 'inline-block',
  width: '60%',
  borderBottom: '1px solid #000',
  minHeight: 16,
  // 3 px запаса между буквами и линией: при печати текст опускается
  // ниже, чем в макете, и линия раньше проходила по буквам
  padding: '0 6px 3px',
  margin: '0 6px',
  verticalAlign: 'baseline',
};

// Значение графы: если текст длиннее поля — шрифт уменьшается (автоподгон),
// строка остаётся однострочной и больше не «плывет» через линию.
function FitText({ text, style }: { text: string; style: CSSProperties }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.fontSize = '';
    let guard = 0;
    while (el.scrollWidth > el.clientWidth && guard++ < 20) {
      const fs = parseFloat(getComputedStyle(el).fontSize || '13');
      if (fs <= 7) break;
      el.style.fontSize = `${fs - 0.5}px`;
    }
  }, [text]);
  return (
    <span ref={ref} style={{ ...style, whiteSpace: 'nowrap', overflow: 'hidden' }}>
      {text}
    </span>
  );
}

// Предпросмотр: копия скрытого печатного бланка (#act-paper), ужатая под ширину
// экрана — акт выглядит как «Правильный Акт», только в уменьшенном виде.
function PaperPreview({ draft }: { draft: ActEntry }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.42);
  const [innerH, setInnerH] = useState(1080);

  // Копируем содержимое бланка после того, как отработал автоподгон текста
  useLayoutEffect(() => {
    const raf = requestAnimationFrame(() => {
      const src = document.getElementById('act-paper');
      const dst = contentRef.current;
      if (src && dst && dst.innerHTML !== src.innerHTML) dst.innerHTML = src.innerHTML;
    });
    return () => cancelAnimationFrame(raf);
  }, [draft]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const upd = () => {
      if (box.clientWidth > 0) setScale(Math.max(0.3, Math.min(1, (box.clientWidth - 2) / 794)));
      const c = contentRef.current;
      if (c && c.offsetHeight > 0) setInnerH(c.offsetHeight);
    };
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  return (
    <Card className="space-y-1.5">
      <div className="text-[14px] font-bold text-gray-200">
        📄 Предпросмотр акта — как «Правильный Акт», в уменьшенном виде
      </div>
      <div
        ref={boxRef}
        style={{
          height: Math.round(innerH * scale),
          overflow: 'hidden',
          background: '#ffffff',
          borderRadius: 8,
        }}
      >
        <div style={{ width: 794, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <div ref={contentRef} style={paperStyle} />
        </div>
      </div>
    </Card>
  );
}

// 15 граф бумажного бланка (по просьбе пользователя убраны «Время отгона
// амбулифта» и «Примечания»; нумерация последующих граф сдвинулась вверх).
// Геометрия каждой строки скопирована с образца «Правильный Акт» (794×1080):
// heights — высоты строк (нижняя линия строки на y из образца), lineLeft — где
// начинается линия после названия графы, текст сидит ПРЯМО НА линии.
const BLANK_ROWS = [
  { h: 35, line: 162 },
  { h: 39, line: 87 },
  { h: 40, line: 173 },
  { h: 39, line: 172 },
  { h: 39, line: 208 },
  { h: 25, line: 225 },
  { h: 24, line: 157 },
  { h: 25, line: 238 },
  { h: 25, line: 212 },
  { h: 24, line: 176 },
  { h: 25, line: 168 },
  { h: 24, line: 223 },
  { h: 24, line: 202 },
  { h: 30, line: 186 },
  { h: 20, line: 202 },
];

function PaperBlank({ draft }: { draft: ActEntry }) {
  const plan = draft.planRole === 'arr' ? draft.arrPlan : draft.depPlan;
  const fact = draft.planRole === 'arr' ? draft.arrFact : draft.depFact;
  const items: Array<[string, string, string | null]> = [
    ['Номер рейса (с кодом АК)', draft.flightNumber, 'Flight № (with airline’s code)'],
    ['Номер борта', draft.bord, 'A/C reg'],
    ['Время вылета/прилёта-план', plan, 'Time of departure/arrival-schedule'],
    ['Время вылета/прилёта-факт', fact, 'Time of departure/arrival-fact'],
    ['Время поступления вызова-заявки', draft.rmsTime, null],
    ['Время начала обслуживания (вызова)', draft.serviceStart || '', null],
    ['Время прохождения САБ', draft.sabTime, null],
    ['Время обслуживания таможни/границы', draft.borderTime, null],
    ['Время прибытия на МС амбулифта', draft.ambuliftTime, null],
    ['Время прибытия на МС ВС', draft.msAircraftTime || '', null],
    ['Время подгона амбулифта', draft.ambuliftDockTime || '', null],
    ['Время посадки/снятия на/с борт ВС', draft.boardingTime, null],
    ['Время окончания обслуживания', draft.serviceEnd || '', null],
    ['Условия обслуживания рейса', draft.conditions, null],
    ['Время окончания обслуживания', draft.serviceEnd || '', null],
  ];
  return (
    <div>
      {items.map(([label, value], i) => {
        const row = BLANK_ROWS[i];
        // В образце подзаголовок стоит ПОД линией своей графы — рисуем его
        // в следующей строке; значение графы приподнято над линией на ~7 px.
        const eng = i > 0 ? items[i - 1][2] : null;
        const top = row.h - 13.8; // базовая линия ярлыка — на нижней линии строки
        const vtop = row.h - 21.1; // базовая линия значения — на 7 px выше линии
        return (
          <div key={i} style={{ position: 'relative', height: row.h }}>
            <span style={{ position: 'absolute', left: 0, top, whiteSpace: 'nowrap' }}>
              {i + 1}. {label}
            </span>
            <FitText
              text={value}
              style={{ position: 'absolute', left: row.line + 4, right: 0, top: vtop }}
            />
            {eng && (
              <div style={{ position: 'absolute', left: 16, top: 3.9, fontStyle: 'italic', fontSize: 11 }}>
                {eng}
              </div>
            )}
            <div
              style={{ position: 'absolute', left: row.line, right: 0, bottom: 0, borderBottom: '1px solid #000' }}
            />
          </div>
        );
      })}
    </div>
  );
}
