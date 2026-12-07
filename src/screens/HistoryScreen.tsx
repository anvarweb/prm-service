// ===== История записей =====
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { formatMoney } from '../data/prices';
import { fmtDMY, localDateKey, periodShortLabel } from '../data/store';
import type { AppData, FlightBlock, WorkPeriod } from '../data/store';
import { AirlineLogo } from './AddScreen';
import { Btn, Card, EmptyState, cx } from '../ui';

export type HistoryFrame = 'shift' | 'sideJob' | 'all';
export type HistoryFilter = 'all' | 'flight' | 'fixed' | 'timed' | 'dispute';

export interface HistoryItem {
  kind: HistoryFilter;
  id: string;
  date: string;
  sum: number;
  label: string;
  periodId?: string;
  render: () => ReactNode;
}

function FlightCard({ f, all }: { f: FlightBlock; all: AppData }) {
  const cat = all.settings.passengerCategories.find((c) => c.code === f.categoryCode);
  return (
    <div className="text-[13px] leading-relaxed text-gray-300">
      <div className="flex items-center gap-2">
        <span className="text-[15px] font-extrabold text-gray-100">{f.flightNumber}</span>
        <span className="rounded-md bg-gray-800 px-1.5 py-0.5 text-[11px] font-bold text-gray-300">{f.flightType}</span>
        <span className="rounded-md bg-gray-800 px-1.5 py-0.5 text-[11px] font-bold text-gray-300">
          {f.categoryCode} · кат. {cat ? cat.category : f.categoryNumber}
        </span>
        {f.direction && (
          <span className="text-[13px]" aria-hidden>
            {f.direction === 'arrival' ? '🛬' : '🛫'}
          </span>
        )}
      </div>
      <div>
        {f.parkingType === 'field' ? 'Амбулифт' : 'Телетрап'}
        {f.bord ? ` · борт ${f.bord}` : ''}
        {f.boardingSeq ? ` · SEQ ${f.boardingSeq}` : ''}
      </div>
      <div className="text-gray-500">{new Date(f.date).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</div>
      {f.airlineName && (
        <div className="mt-1 flex items-center gap-2">
          <AirlineLogo code={f.airlineCode || ''} name={f.airlineName} logo={f.airlineLogo} />
          <span className="text-[12px] text-gray-400">
            {f.airlineCode ? `${f.airlineCode} · ` : ''}
            {f.airlineName}
          </span>
        </div>
      )}
      {f.passengerName && <div className="mt-0.5 font-semibold text-gray-200">{f.passengerName}</div>}
      {f.passengerNote && <div className="text-[12px] text-gray-500">{f.passengerNote}</div>}
    </div>
  );
}

function buildItems(data: AppData): HistoryItem[] {
  const items: HistoryItem[] = [];
  for (const f of data.flightBlocks) {
    items.push({
      kind: 'flight',
      id: f.id,
      date: f.date,
      sum: f.totalPrice,
      label: f.flightNumber,
      periodId: f.periodId,
      render: () => <FlightCard f={f} all={data} />,
    });
  }
  for (const t of data.standaloneFixedTasks) {
    items.push({
      kind: 'fixed',
      id: t.id,
      date: t.date,
      sum: t.price,
      label: t.taskName,
      periodId: t.periodId,
      render: () => (
        <div className="text-[13px] leading-relaxed text-gray-300">
          <div className="flex items-center gap-2">
            <span aria-hidden>{t.icon}</span>
            <span className="text-[15px] font-extrabold text-gray-100">{t.taskName}</span>
          </div>
          <div className="text-gray-500">{new Date(t.date).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</div>
          {t.note && <div className="text-[12px] text-gray-500">{t.note}</div>}
        </div>
      ),
    });
  }
  for (const t of data.timedTaskEntries) {
    items.push({
      kind: 'timed',
      id: t.id,
      date: t.date,
      sum: t.totalPrice,
      label: t.taskName,
      periodId: t.periodId,
      render: () => (
        <div className="text-[13px] leading-relaxed text-gray-300">
          <div className="flex items-center gap-2">
            <span aria-hidden>{t.icon}</span>
            <span className="text-[15px] font-extrabold text-gray-100">{t.taskName}</span>
          </div>
          <div>
            {t.minutes} мин · {formatMoney(t.pricePerHour)} ₽/ч
          </div>
          <div className="text-gray-500">{new Date(t.date).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</div>
        </div>
      ),
    });
  }
  for (const t of data.disputedTasks) {
    items.push({
      kind: 'dispute',
      id: t.id,
      date: t.date,
      sum: 0,
      label: t.description,
      periodId: t.periodId,
      render: () => (
        <div className="text-[13px] leading-relaxed text-gray-300">
          <div className="flex items-center gap-2">
            <span aria-hidden>{t.icon || '❓'}</span>
            <span className="font-bold text-rose-300">Спор</span>
          </div>
          <div className="text-gray-200">{t.description}</div>
          {t.note && <div className="text-[12px] text-gray-500">{t.note}</div>}
          <div className="text-gray-500">{new Date(t.date).toLocaleString('ru-RU')}</div>
        </div>
      ),
    });
  }
  items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return items;
}

export default function HistoryScreen({
  data,
  openShift,
  openSideJob,
  onDeleteFlight,
  onDeleteFixed,
  onDeleteTimed,
  onDeleteDispute,
  onClearAll,
}: {
  data: AppData;
  openShift: WorkPeriod | null;
  openSideJob: WorkPeriod | null;
  onDeleteFlight: (id: string) => void;
  onDeleteFixed: (id: string) => void;
  onDeleteTimed: (id: string) => void;
  onDeleteDispute: (id: string) => void;
  onClearAll: (items: HistoryItem[]) => void;
}) {
  const [frame, setFrame] = useState<HistoryFrame>('shift');
  const [filter, setFilter] = useState<HistoryFilter>('all');

  const all = useMemo(() => buildItems(data), [data]);

  const frameItems = useMemo(() => {
    if (frame === 'all') return all;
    const pid = frame === 'shift' ? openShift?.id : openSideJob?.id;
    if (!pid) return [];
    return all.filter((i) => i.periodId === pid);
  }, [all, frame, openShift, openSideJob]);

  const filtered = useMemo(
    () => (filter === 'all' ? frameItems : frameItems.filter((i) => i.kind === filter)),
    [frameItems, filter]
  );

  const counts = useMemo(() => {
    const c: Record<HistoryFilter, number> = { all: frameItems.length, flight: 0, fixed: 0, timed: 0, dispute: 0 };
    for (const i of frameItems) c[i.kind] += 1;
    return c;
  }, [frameItems]);

  // Группировка по дням (локальная дата записи), свежие сверху
  const days = useMemo(() => {
    const map = new Map<string, HistoryItem[]>();
    for (const i of filtered) {
      const key = localDateKey(i.date) || '—';
      const arr = map.get(key) || [];
      arr.push(i);
      map.set(key, arr);
    }
    return [...map.entries()];
  }, [filtered]);

  const emptyText =
    frame === 'shift'
      ? 'В этой смене пока нет записей'
      : frame === 'sideJob'
        ? 'В этой подработке пока нет записей'
        : 'История пуста';

  const del = (i: HistoryItem) => {
    if (!window.confirm('Удалить запись?')) return;
    if (i.kind === 'flight') onDeleteFlight(i.id);
    if (i.kind === 'fixed') onDeleteFixed(i.id);
    if (i.kind === 'timed') onDeleteTimed(i.id);
    if (i.kind === 'dispute') onDeleteDispute(i.id);
  };

  const clearAll = () => {
    if (filtered.length === 0) return;
    if (!window.confirm(`Удалить все записи (${filtered.length})?`)) return;
    if (!window.confirm('Точно удалить всё? Это действие нельзя отменить.')) return;
    onClearAll(filtered);
  };

  const frameButtons: Array<[HistoryFrame, string]> = [
    ['shift', '🕐 Смена'],
    ['sideJob', '🛠 Подработка'],
    ['all', '🗂 Всё'],
  ];

  const filterButtons: Array<[HistoryFilter, string]> = [
    ['all', 'Все'],
    ['flight', '✈️ Рейсы'],
    ['fixed', '📋 Фикс.'],
    ['timed', '⏱ Врем.'],
    ['dispute', '❓ Спор'],
  ];

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {frameButtons.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFrame(id)}
            className={'flex-1 rounded-xl px-2 py-2.5 text-[13px] font-bold ' + (frame === id ? 'tab-active' : 'chip-idle')}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {filterButtons.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={'rounded-xl px-3 py-1.5 text-[12px] font-bold ' + (filter === id ? 'chip-active' : 'chip-idle')}
          >
            {label} · {id === 'all' ? counts.all : counts[id]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState text={emptyText} />
      ) : (
        <div className="space-y-4">
          {days.map(([day, items]) => (
            <div key={day}>
              <div className="mb-1.5 flex items-center justify-between px-1">
                <div className="text-[13px] font-bold text-gray-400">{day === '—' ? '—' : fmtDMY(new Date(items[0].date))}</div>
                <div className="text-[13px] font-bold text-emerald-400">
                  {formatMoney(items.reduce((s, i) => s + i.sum, 0))} ₽
                </div>
              </div>
              <div className="space-y-2">
                {items.map((i) => (
                  <Card key={i.kind + i.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {i.render()}
                      {frame === 'all' && (
                        <div className="mt-1.5 inline-block rounded-md bg-gray-800 px-1.5 py-0.5 text-[11px] font-bold text-gray-400">
                          {i.periodId
                            ? periodShortLabel(
                                data.workPeriods.find((p) => p.id === i.periodId) || {
                                  id: i.periodId,
                                  mode: 'shift',
                                  startedAt: '',
                                }
                              )
                            : 'Без периода'}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      {i.sum > 0 && (
                        <div className="whitespace-nowrap text-[15px] font-extrabold text-emerald-400">
                          +{formatMoney(i.sum)} ₽
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => del(i)}
                        className={cx('rounded-lg px-2 py-1 text-[12px] font-bold text-gray-500 hover:text-rose-400')}
                        aria-label="Удалить"
                      >
                        🗑
                      </button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
          <Btn variant="danger" className="w-full" onClick={clearAll}>
            🗑 Очистить всё ({filtered.length})
          </Btn>
        </div>
      )}
    </div>
  );
}
