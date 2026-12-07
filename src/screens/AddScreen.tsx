// ===== Экран «Добавить»: рейс, фиксированные, временные, спор (компактно) =====
import { useEffect, useState } from 'react';
import {
  formatMoney,
  getFlightPrice,
  getTimedTaskPrice,
  sortCategories,
} from '../data/prices';
import type { ParkingType, PassengerCategory, FlightType } from '../data/prices';
import { generateId, periodLabel } from '../data/store';
import type {
  AppData,
  FlightBlock,
  StandaloneFixedTask,
  TimedTaskEntry,
  DisputedTaskEntry,
  WorkPeriod,
} from '../data/store';
import { detectAirlineByFlightNumber, searchAirlines } from '../data/airlines';
import type { AirlineInfo } from '../data/airlines';
import { lookupFlight, normalizeFlightNumber } from '../data/flightLookup';
import { normalizeSeq, routeText, splitFlightNumber, formatFlightCode } from '../data/boardingPass';
import type { BoardingPassData } from '../data/boardingPass';
import { Btn, Card, Field, Modal, RateForm, SegNullable, cx } from '../ui';

type SubTab = 'flight' | 'fixed' | 'timed' | 'dispute';

const BORD_LOOKUP_DEBOUNCE_MS = 700;

function displayFlightNumber(raw: string): string {
  const { carrier, number } = splitFlightNumber(raw);
  return carrier ? formatFlightCode(carrier, number) : raw.trim();
}

export function AirlineLogo({
  code,
  name,
  logo,
}: {
  code: string;
  name: string;
  logo?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !logo) {
    return (
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gray-700 text-[11px]"
        title={name}
      >
        ✈
      </span>
    );
  }
  return (
    <img
      src={logo}
      alt={code}
      className="h-6 w-6 shrink-0 rounded-md bg-gray-800 object-contain"
      onError={() => setFailed(true)}
    />
  );
}

export default function AddScreen({
  data,
  activePeriod,
  lastFlight,
  scanData,
  onAddFlight,
  onAddFixed,
  onAddTimed,
  onAddDispute,
  onOpenPeriod,
  onOpenScanner,
  onChangeRate,
}: {
  data: AppData;
  activePeriod: WorkPeriod | null;
  lastFlight: FlightBlock | null;
  scanData: BoardingPassData | null;
  onAddFlight: (f: FlightBlock) => void;
  onAddFixed: (t: StandaloneFixedTask) => void;
  onAddTimed: (t: TimedTaskEntry) => void;
  onAddDispute: (d: DisputedTaskEntry) => void;
  onOpenPeriod: () => void;
  onOpenScanner: () => void;
  onChangeRate: (rate: number) => void;
}) {
  const [subTab, setSubTab] = useState<SubTab>('flight');
  const salaryRate = data.settings.salaryRate;
  const [rateOpen, setRateOpen] = useState(false);

  // ---------- Рейс ----------
  const [flightNumber, setFlightNumber] = useState('');
  const [direction, setDirection] = useState<'arrival' | 'departure' | null>(null);
  const [airline, setAirline] = useState<AirlineInfo | null>(null);
  const [airlineManual, setAirlineManual] = useState(false);
  const [matches, setMatches] = useState<AirlineInfo[]>([]);
  const [matchIdx, setMatchIdx] = useState(0);
  const [flightType, setFlightType] = useState<FlightType | null>(null);
  const [parkingType, setParkingType] = useState<ParkingType | null>(null);
  const [category, setCategory] = useState<PassengerCategory | null>(null);
  const [passengerName, setPassengerName] = useState('');
  const [passengerNote, setPassengerNote] = useState('');
  const [routeInfo, setRouteInfo] = useState('');
  const [boardingSeq, setBoardingSeq] = useState('');
  const [bord, setBord] = useState('');
  const [shareMsg, setShareMsg] = useState('');
  const [enteredAt, setEnteredAt] = useState<string | undefined>(undefined);

  const touch = () => {
    setEnteredAt((v) => v || new Date().toISOString());
  };

  const resetFlightForm = () => {
    setFlightNumber('');
    setDirection(null);
    setAirline(null);
    setAirlineManual(false);
    setMatches([]);
    setFlightType(null);
    setParkingType(null);
    setCategory(null);
    setPassengerName('');
    setPassengerNote('');
    setRouteInfo('');
    setBoardingSeq('');
    setBord('');
    setEnteredAt(undefined);
  };

  // Автоподстановка авиакомпании по номеру рейса
  const changeFlightNumber = (v: string) => {
    touch();
    const upper = v.toUpperCase();
    setFlightNumber(upper);
    setMatchIdx(0);
    if (!airlineManual) {
      setAirline(detectAirlineByFlightNumber(upper));
    }
    setMatches(upper.trim().length >= 2 ? searchAirlines(upper, 8) : []);
  };

  // Автоподстановка борта: ≥ 3 символа, задержка 700 мс
  useEffect(() => {
    const norm = normalizeFlightNumber(flightNumber);
    if (norm.length < 3) return;
    const t = setTimeout(() => {
      void lookupFlight(norm, data.settings.airlabsKey).then((res) => {
        if (res?.registration) setBord(res.registration);
      });
    }, BORD_LOOKUP_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [flightNumber, data.settings.airlabsKey]);

  // Скан → форма рейса
  useEffect(() => {
    if (!scanData) return;
    touch();
    if (scanData.flightNumber) setFlightNumber(scanData.flightNumber.toUpperCase());
    if (scanData.carrier) {
      const found = detectAirlineByFlightNumber(scanData.carrier);
      if (found) setAirline(found);
    }
    if (scanData.passengerName) setPassengerName(scanData.passengerName);
    if (scanData.seq) setBoardingSeq(scanData.seq);
    setBord('');
    if (scanData.fromAirport || scanData.toAirport) {
      setRouteInfo(routeText(scanData.fromAirport, scanData.toAirport));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanData]);

  const categories = sortCategories(data.settings.passengerCategories);
  const canAddFlight = !!(direction && flightType && parkingType && category);
  const price = canAddFlight
    ? getFlightPrice(salaryRate, flightType!, parkingType!, category!.category)
    : null;

  const addFlight = () => {
    if (!canAddFlight) return;
    const flight: FlightBlock = {
      id: generateId(),
      date: new Date().toISOString(),
      flightNumber: displayFlightNumber(flightNumber) || flightNumber.trim(),
      direction: direction || undefined,
      flightType: flightType!,
      parkingType: parkingType!,
      categoryCode: category!.code,
      categoryNumber: category!.category,
      flightPrice: price || 0,
      totalPrice: price || 0,
      passengerName: passengerName.trim() || undefined,
      passengerNote: passengerNote.trim() || undefined,
      airlineCode: airline?.code,
      airlineName: airline?.name,
      airlineLogo: airline?.logo,
      boardingSeq: normalizeSeq(boardingSeq) || undefined,
      routeInfo: routeInfo.trim() || undefined,
      enteredAt,
      bord: bord.trim() || undefined,
      periodId: activePeriod?.id,
    };
    onAddFlight(flight);
    resetFlightForm();
  };

  const shareLast = async () => {
    if (!lastFlight) return;
    const f = lastFlight;
    const cat = data.settings.passengerCategories.find((c) => c.code === f.categoryCode);
    const text = [
      `Пассажир: ${f.passengerName || '—'}`,
      `Рейс: ${f.flightNumber || '—'}`,
      `Борт: ${f.bord || '—'}`,
      `Направление: ${f.routeInfo || '—'}`,
      `SEQ: ${f.boardingSeq || '—'}`,
      `Категория: ${f.categoryCode} (кат. ${cat ? cat.category : f.categoryNumber})`,
      `Обслуживание: ${f.direction === 'arrival' ? 'Прилёт 🛬' : 'Вылет 🛫'}, ${
        f.parkingType === 'field' ? 'амбулифт' : 'телетрап'
      }`,
    ].join('\n');
    const copyToClipboard = async () => {
      await navigator.clipboard.writeText(text);
      setShareMsg('✓ Скопировано — вставьте в чат менеджеру');
      setTimeout(() => setShareMsg(''), 2500);
    };
    try {
      if (navigator.share) {
        await navigator.share({ title: 'PRM Service', text });
      } else {
        await copyToClipboard();
      }
    } catch {
      try {
        await copyToClipboard();
      } catch {
        /* не удалось скопировать */
      }
    }
  };

  // ---------- Фиксированные ----------
  const [fixedTaskId, setFixedTaskId] = useState<string | null>(null);
  const [fixedNote, setFixedNote] = useState('');
  const fixedTask = data.settings.fixedTasks.find((t) => t.id === fixedTaskId) || null;
  const addFixed = () => {
    if (!fixedTask) return;
    onAddFixed({
      id: generateId(),
      date: new Date().toISOString(),
      taskId: fixedTask.id,
      taskName: fixedTask.name,
      price: fixedTask.price,
      icon: fixedTask.icon,
      note: fixedNote.trim() || undefined,
      periodId: activePeriod?.id,
    });
    setFixedTaskId(null);
    setFixedNote('');
  };

  // ---------- Временные ----------
  const [timedTaskId, setTimedTaskId] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(30);
  const timedTask = data.settings.timedTasks.find((t) => t.id === timedTaskId) || null;
  const timedTotal = getTimedTaskPrice(minutes, timedTask?.pricePerHour || 0);
  const addTimed = () => {
    if (!timedTask) return;
    onAddTimed({
      id: generateId(),
      date: new Date().toISOString(),
      taskId: timedTask.id,
      taskName: timedTask.name,
      minutes,
      pricePerHour: timedTask.pricePerHour,
      totalPrice: timedTotal,
      icon: timedTask.icon,
      mode: 'timed',
      periodId: activePeriod?.id,
    });
    setTimedTaskId(null);
    setMinutes(30);
  };

  // ---------- Спор ----------
  const [disputeDate, setDisputeDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  });
  const [disputeFlight, setDisputeFlight] = useState('');
  const [disputeText, setDisputeText] = useState('');
  const [disputeNote, setDisputeNote] = useState('');
  const addDispute = () => {
    if (!disputeText.trim()) return;
    const now = new Date();
    onAddDispute({
      id: generateId(),
      date: new Date(`${disputeDate}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`).toISOString(),
      icon: '❓',
      description: disputeFlight.trim()
        ? `${normalizeFlightNumber(disputeFlight)} — ${disputeText.trim()}`
        : disputeText.trim(),
      note: disputeNote.trim() || undefined,
      periodId: activePeriod?.id,
    });
    setDisputeFlight('');
    setDisputeText('');
    setDisputeNote('');
  };

  return (
    <div className="space-y-2">
      {/* Плашка периода */}
      {activePeriod ? (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[12px] font-semibold text-emerald-300">
          ✓ Записи идут в: {periodLabel(activePeriod)}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5">
          <span className="text-[12px] font-semibold text-rose-300">
            ⛔ Смена не открыта
          </span>
          <Btn variant="primary" className="!px-2.5 !py-1 text-[12px]" onClick={onOpenPeriod}>
            🕐 Открыть
          </Btn>
        </div>
      )}

      {/* Пассажир в работе */}
      {lastFlight && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-800/60 bg-indigo-950/30 px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-semibold text-indigo-300">Пассажир в работе</div>
            <div className="truncate text-[13px] font-bold text-gray-100">
              {lastFlight.flightNumber} · {lastFlight.categoryCode}
              {lastFlight.passengerName ? ` · ${lastFlight.passengerName}` : ''}
            </div>
          </div>
          <Btn variant="default" className="!px-2.5 !py-1 text-[12px]" onClick={() => void shareLast()}>
            📤 Поделиться
          </Btn>
        </div>
      )}
      {shareMsg && <div className="text-[11px] font-semibold text-emerald-300">{shareMsg}</div>}

      {/* Вкладки */}
      <div className="grid grid-cols-4 gap-1.5">
        {(
          [
            ['flight', '✈️ Рейс'],
            ['fixed', '📋 Доп.'],
            ['timed', '⏱ Врем.'],
            ['dispute', '❓ Спор'],
          ] as Array<[SubTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={'rounded-lg px-1 py-1.5 text-[12px] font-bold ' + (subTab === id ? 'tab-active' : 'chip-idle')}
          >
            {label}
          </button>
        ))}
      </div>

      {activePeriod && subTab === 'flight' && (
        <Card className="space-y-2">
          {/* Номер рейса + сканер */}
          <div className="flex gap-1.5">
            <input
              className="field-input flex-1 uppercase"
              placeholder="SU 1234"
              value={flightNumber}
              onChange={(e) => changeFlightNumber(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') setMatchIdx((i) => Math.min(i + 1, matches.length - 1));
                if (e.key === 'ArrowUp') setMatchIdx((i) => Math.max(i - 1, 0));
                if (e.key === 'Enter' && matches[matchIdx]) {
                  setAirline(matches[matchIdx]);
                  setAirlineManual(true);
                  setMatches([]);
                }
              }}
            />
            <Btn variant="default" className="!px-3" onClick={onOpenScanner}>
              📷
            </Btn>
          </div>

          {/* SEQ из скана */}
          {boardingSeq && (
            <span className="inline-block rounded-md border border-gray-700 bg-gray-950 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              SEQ: {boardingSeq}
            </span>
          )}

          {/* Совпадения авиакомпаний */}
          {matches.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-gray-700 bg-gray-950">
              {matches.slice(0, 8).map((a, i) => (
                <button
                  key={a.code + String(i)}
                  type="button"
                  onClick={() => {
                    setAirline(a);
                    setAirlineManual(true);
                    setMatches([]);
                  }}
                  className={cx(
                    'flex w-full items-center gap-2 px-2 py-1.5 text-left text-[12px]',
                    i === matchIdx ? 'bg-indigo-600/25' : 'hover:bg-gray-800'
                  )}
                >
                  <AirlineLogo code={a.code} name={a.name} logo={a.logo} />
                  <span className="font-bold text-gray-100">{a.code}</span>
                  <span className="flex-1 truncate text-gray-300">{a.name}</span>
                  <span className="text-[10px] text-gray-500">✓ Enter</span>
                </button>
              ))}
            </div>
          )}

          {/* Авиакомпания */}
          {airline && (
            <div className="flex items-center gap-2 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5">
              <AirlineLogo code={airline.code} name={airline.name} logo={airline.logo} />
              <span className="text-[12px] font-bold text-gray-100">{airline.code}</span>
              <span className="flex-1 truncate text-[12px] text-gray-300">{airline.name}</span>
              {airlineManual && (
                <button
                  type="button"
                  onClick={() => {
                    setAirline(null);
                    setAirlineManual(false);
                  }}
                  className="px-1 text-gray-500 hover:text-gray-200"
                  aria-label="Убрать авиакомпанию"
                >
                  ✕
                </button>
              )}
            </div>
          )}

          {/* Направление */}
          <SegNullable
            options={[
              { value: 'arrival', label: '🛬 Прилёт' },
              { value: 'departure', label: '🛫 Вылет' },
            ]}
            value={direction}
            onChange={(v) => {
              touch();
              setDirection(v);
            }}
          />

          {/* Тип рейса + стоянка в два столбца */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              {(['ВВЛ', 'МВЛ'] as FlightType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    touch();
                    setFlightType(flightType === t ? null : t);
                  }}
                  className={'rounded-xl border px-1 py-2 text-[13px] font-bold ' + (flightType === t ? 'chip-active' : 'chip-idle')}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['jetbridge', 'Телетрап'],
                  ['field', 'Амбулифт'],
                ] as Array<[ParkingType, string]>
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    touch();
                    setParkingType(parkingType === t ? null : t);
                  }}
                  className={'rounded-xl border px-1 py-2 text-[12px] font-bold leading-tight ' + (parkingType === t ? 'chip-active' : 'chip-idle')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Категория 3×3, компактно */}
          <div className="grid grid-cols-3 gap-1.5">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  touch();
                  setCategory(category?.code === c.code ? null : c);
                }}
                className={
                  'rounded-lg px-1 py-1.5 text-center leading-tight ' +
                  (category?.code === c.code ? 'chip-active' : 'chip-idle')
                }
              >
                <div className="text-[12px] font-bold">{c.code}</div>
                <div className="text-[9px] opacity-80">Кат. {c.category}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              className="field-input"
              placeholder="ФИО пассажира"
              value={passengerName}
              onChange={(e) => {
                touch();
                setPassengerName(e.target.value);
              }}
            />
            <input
              className="field-input"
              placeholder="Примечание"
              value={passengerNote}
              onChange={(e) => {
                touch();
                setPassengerNote(e.target.value);
              }}
            />
          </div>
          <input
            className="field-input"
            placeholder="Направление (необяз.) — Ташкент → Москва"
            value={routeInfo}
            onChange={(e) => {
              touch();
              setRouteInfo(e.target.value);
            }}
          />

          {/* Стоимость — всегда видна */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-3 py-2">
            <span className="text-[12px] font-semibold text-indigo-100">Стоимость</span>
            <div className="flex items-center gap-2">
              <span className="text-[20px] font-extrabold text-white">
                {formatMoney(price ?? 0)} ₽
              </span>
              {canAddFlight && salaryRate <= 0 && (
                <button
                  type="button"
                  onClick={() => setRateOpen(true)}
                  className="rounded-lg bg-white/20 px-2 py-1 text-[11px] font-bold text-white active:scale-[.975]"
                >
                  💵 ставка
                </button>
              )}
            </div>
          </div>

          <Btn variant="primary" disabled={!canAddFlight} onClick={addFlight} className="w-full">
            ✈️ Добавить рейс
          </Btn>
        </Card>
      )}

      {activePeriod && subTab === 'fixed' && (
        <Card className="space-y-2">
          <div className="space-y-1.5">
            {data.settings.fixedTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFixedTaskId(fixedTaskId === t.id ? null : t.id)}
                className={
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left ' +
                  (fixedTaskId === t.id ? 'chip-active' : 'chip-idle')
                }
              >
                <span className="text-[17px]" aria-hidden>
                  {t.icon}
                </span>
                <span className="flex-1 text-[13px] font-bold">{t.name}</span>
                <span className="text-[13px] font-extrabold">{formatMoney(t.price)} ₽</span>
              </button>
            ))}
          </div>
          <input
            className="field-input"
            placeholder="Примечание"
            value={fixedNote}
            onChange={(e) => setFixedNote(e.target.value)}
          />
          <Btn
            variant="primary"
            className="!bg-purple-600 !shadow-purple-600/30 w-full"
            disabled={!fixedTask}
            onClick={addFixed}
          >
            📋 Добавить{fixedTask ? ` · ${formatMoney(fixedTask.price)} ₽` : ''}
          </Btn>
        </Card>
      )}

      {activePeriod && subTab === 'timed' && (
        <Card className="space-y-2">
          <div className="space-y-1.5">
            {data.settings.timedTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTimedTaskId(timedTaskId === t.id ? null : t.id)}
                className={
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left ' +
                  (timedTaskId === t.id ? 'chip-active' : 'chip-idle')
                }
              >
                <span className="text-[17px]" aria-hidden>
                  {t.icon}
                </span>
                <span className="flex-1 text-[13px] font-bold">{t.name}</span>
                <span className="text-[13px] font-extrabold">{formatMoney(t.pricePerHour)} ₽/ч</span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-center gap-2">
            <Btn variant="default" className="!px-4" onClick={() => setMinutes((m) => Math.max(1, m - 5))}>
              −
            </Btn>
            <input
              type="number"
              min={1}
              className="field-input w-20 text-center"
              value={minutes}
              onChange={(e) => setMinutes(Math.max(1, Math.round(Number(e.target.value) || 1)))}
            />
            <Btn variant="default" className="!px-4" onClick={() => setMinutes((m) => m + 5)}>
              +
            </Btn>
            <div className="flex flex-wrap justify-center gap-1">
              {(
                [
                  [15, '15м'],
                  [30, '30м'],
                  [45, '45м'],
                  [60, '1ч'],
                  [90, '1.5ч'],
                  [120, '2ч'],
                ] as Array<[number, string]>
              ).map(([m, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setMinutes(m)}
                  className={'rounded-lg px-2 py-1.5 text-[11px] font-bold ' + (minutes === m ? 'chip-active' : 'chip-idle')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* ИТОГО — всегда виден */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-orange-600 to-amber-500 px-3 py-2">
            <span className="text-[12px] font-semibold text-orange-100">ИТОГО</span>
            <span className="text-[20px] font-extrabold text-white">{formatMoney(timedTotal)} ₽</span>
          </div>
          <Btn variant="primary" className="w-full" disabled={!timedTask} onClick={addTimed}>
            ⏱ Добавить{timedTask ? ` · ${formatMoney(timedTotal)} ₽` : ''}
          </Btn>
        </Card>
      )}

      {activePeriod && subTab === 'dispute' && (
        <Card className="space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="Дата">
              <input
                type="date"
                className="field-input"
                value={disputeDate}
                onChange={(e) => setDisputeDate(e.target.value)}
              />
            </Field>
            <Field label="Рейс (необяз.)">
              <input
                className="field-input uppercase"
                value={disputeFlight}
                onChange={(e) => setDisputeFlight(e.target.value.toUpperCase())}
              />
            </Field>
          </div>
          <Field label="Описание">
            <textarea
              className="field-input min-h-16"
              value={disputeText}
              onChange={(e) => setDisputeText(e.target.value)}
            />
          </Field>
          <input
            className="field-input"
            placeholder="Примечание"
            value={disputeNote}
            onChange={(e) => setDisputeNote(e.target.value)}
          />
          <div className="flex gap-2">
            <Btn
              variant="default"
              className="flex-1"
              onClick={() => {
                setDisputeFlight('');
                setDisputeText('');
                setDisputeNote('');
              }}
            >
              Отмена
            </Btn>
            <Btn variant="danger" className="flex-1" disabled={!disputeText.trim()} onClick={addDispute}>
              Добавить
            </Btn>
          </div>
        </Card>
      )}

      {/* Модалка ставки */}
      {rateOpen && (
        <Modal title="💵 Введите ставку в рублях" onClose={() => setRateOpen(false)}>
          <p className="mb-2 text-[12px] text-gray-400">
            Цена рейса = ставка / 165 × коэффициент. Пример: 69795.
          </p>
          <RateForm
            onSave={(rate) => {
              onChangeRate(rate);
              setRateOpen(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
