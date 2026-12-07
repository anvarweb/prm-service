// ===== Итоги: доход, периоды, по дням =====
import { useMemo } from 'react';
import { formatMoney, netOf } from '../data/prices';
import { fmtDMY, localDateKey, monthKey, todayStr } from '../data/store';
import type { AppData, WorkPeriod } from '../data/store';
import { Card, EmptyState } from '../ui';

function sum<T>(arr: T[], f: (x: T) => number): number {
  return arr.reduce((s, x) => s + f(x), 0);
}

export default function StatsScreen({ data, openShift, openSideJob }: { data: AppData; openShift: WorkPeriod | null; openSideJob: WorkPeriod | null }) {
  const stats = useMemo(() => {
    const flights = data.flightBlocks;
    const fixed = data.standaloneFixedTasks;
    const timed = data.timedTaskEntries;
    const disputes = data.disputedTasks;

    const gross = sum(flights, (f) => f.totalPrice) + sum(fixed, (t) => t.price) + sum(timed, (t) => t.totalPrice);
    const today = todayStr();
    const month = monthKey(new Date().toISOString());

    const sumByPeriod = (p: WorkPeriod | null) => {
      if (!p) return 0;
      const inP = <T extends { periodId?: string }>(arr: T[]) => arr.filter((x) => x.periodId === p.id);
      return (
        sum(inP(flights), (f) => f.totalPrice) +
        sum(inP(fixed), (t) => t.price) +
        sum(inP(timed), (t) => t.totalPrice)
      );
    };

    const inDay = <T extends { date: string }>(arr: T[], key: string) => arr.filter((x) => localDateKey(x.date) === key);
    const inMonth = <T extends { date: string }>(arr: T[], key: string) => arr.filter((x) => monthKey(x.date) === key);
    const dayGross =
      sum(inDay(flights, today), (f) => f.totalPrice) +
      sum(inDay(fixed, today), (t) => t.price) +
      sum(inDay(timed, today), (t) => t.totalPrice);
    const monthGross =
      sum(inMonth(flights, month), (f) => f.totalPrice) +
      sum(inMonth(fixed, month), (t) => t.price) +
      sum(inMonth(timed, month), (t) => t.totalPrice);

    // По дням
    const dayKeys = new Set<string>();
    for (const f of flights) dayKeys.add(localDateKey(f.date));
    for (const t of fixed) dayKeys.add(localDateKey(t.date));
    for (const t of timed) dayKeys.add(localDateKey(t.date));
    dayKeys.delete('');
    const byDays = [...dayKeys]
      .sort((a, b) => (a < b ? 1 : -1))
      .map((key) => {
        const f = inDay(flights, key);
        const fx = inDay(fixed, key);
        const tm = inDay(timed, key);
        return {
          key,
          flights: sum(f, (x) => x.totalPrice),
          tasks: sum(fx, (x) => x.price) + sum(tm, (x) => x.totalPrice),
          total: sum(f, (x) => x.totalPrice) + sum(fx, (x) => x.price) + sum(tm, (x) => x.totalPrice),
        };
      });

    // Таблицы по задачам/рейсам
    const flightGroups = new Map<string, { count: number; total: number }>();
    for (const f of flights) {
      const key = f.flightNumber || '—';
      const g = flightGroups.get(key) || { count: 0, total: 0 };
      g.count += 1;
      g.total += f.totalPrice;
      flightGroups.set(key, g);
    }
    const timedGroups = new Map<string, { count: number; minutes: number; total: number }>();
    for (const t of timed) {
      const g = timedGroups.get(t.taskName) || { count: 0, minutes: 0, total: 0 };
      g.count += 1;
      g.minutes += t.minutes;
      g.total += t.totalPrice;
      timedGroups.set(t.taskName, g);
    }
    const fixedGroups = new Map<string, { count: number; total: number }>();
    for (const t of fixed) {
      const g = fixedGroups.get(t.taskName) || { count: 0, total: 0 };
      g.count += 1;
      g.total += t.price;
      fixedGroups.set(t.taskName, g);
    }

    return {
      gross,
      shiftSum: sumByPeriod(openShift),
      sideSum: sumByPeriod(openSideJob),
      dayGross,
      monthGross,
      flightCount: flights.length,
      fixedCount: fixed.length,
      timedCount: timed.length,
      flightTotal: sum(flights, (f) => f.totalPrice),
      fixedTotal: sum(fixed, (t) => t.price),
      timedTotal: sum(timed, (t) => t.totalPrice),
      byDays,
      flightGroups: [...flightGroups.entries()].sort((a, b) => b[1].total - a[1].total),
      timedGroups: [...timedGroups.entries()],
      fixedGroups: [...fixedGroups.entries()],
      disputes,
    };
  }, [data, openShift, openSideJob]);

  const empty = stats.gross === 0 && data.disputedTasks.length === 0;

  return (
    <div className="space-y-3">
      {/* Общий доход */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 p-5 text-center">
        <div className="text-[13px] font-semibold text-emerald-100">💰 Общий доход</div>
        <div className="text-[34px] font-extrabold text-white">{formatMoney(stats.gross)} ₽</div>
        <div className="mt-1 text-[13px] font-semibold text-emerald-100/90">
          После вычета 13%: {formatMoney(netOf(stats.gross))} ₽
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card className="text-center">
          <div className="text-[12px] font-semibold text-indigo-300">🕐 Текущая смена</div>
          <div className="text-[20px] font-extrabold text-gray-100">{formatMoney(stats.shiftSum)} ₽</div>
          <div className="text-[11px] text-gray-500">на руки: {formatMoney(netOf(stats.shiftSum))} ₽</div>
        </Card>
        <Card className="text-center">
          <div className="text-[12px] font-semibold text-amber-300">🛠 Подработка</div>
          <div className="text-[20px] font-extrabold text-gray-100">{formatMoney(stats.sideSum)} ₽</div>
          <div className="text-[11px] text-gray-500">на руки: {formatMoney(netOf(stats.sideSum))} ₽</div>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card className="text-center">
          <div className="text-[12px] font-semibold text-gray-400">📅 Сегодня</div>
          <div className="text-[20px] font-extrabold text-gray-100">{formatMoney(stats.dayGross)} ₽</div>
        </Card>
        <Card className="text-center">
          <div className="text-[12px] font-semibold text-gray-400">🗓 Этот месяц</div>
          <div className="text-[20px] font-extrabold text-gray-100">{formatMoney(stats.monthGross)} ₽</div>
        </Card>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Card className="text-center">
          <div className="text-[11px] font-semibold text-gray-400">✈️ Рейсы</div>
          <div className="text-[17px] font-extrabold text-gray-100">{formatMoney(stats.flightTotal)} ₽</div>
          <div className="text-[11px] text-gray-500">{stats.flightCount} шт.</div>
        </Card>
        <Card className="text-center">
          <div className="text-[11px] font-semibold text-gray-400">📋 Фикс.</div>
          <div className="text-[17px] font-extrabold text-gray-100">{formatMoney(stats.fixedTotal)} ₽</div>
          <div className="text-[11px] text-gray-500">{stats.fixedCount} шт.</div>
        </Card>
        <Card className="text-center">
          <div className="text-[11px] font-semibold text-gray-400">⏱ Врем.</div>
          <div className="text-[17px] font-extrabold text-gray-100">{formatMoney(stats.timedTotal)} ₽</div>
          <div className="text-[11px] text-gray-500">{stats.timedCount} шт.</div>
        </Card>
      </div>

      {empty && <EmptyState text="Записей пока нет — доход появится после первой смены" />}

      {/* По дням */}
      {stats.byDays.length > 0 && (
        <Card>
          <div className="mb-2 text-[14px] font-bold text-gray-200">📊 По дням</div>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-gray-500">
                <th className="pb-1 font-semibold">Дата</th>
                <th className="pb-1 text-right font-semibold">Рейсы</th>
                <th className="pb-1 text-right font-semibold">Фикс+Врем</th>
                <th className="pb-1 text-right font-semibold">Итого</th>
              </tr>
            </thead>
            <tbody>
              {stats.byDays.map((d) => (
                <tr key={d.key} className="border-t border-gray-800">
                  <td className="py-1.5 text-gray-300">{fmtDMY(new Date(d.key + 'T12:00:00'))}</td>
                  <td className="py-1.5 text-right text-gray-300">{formatMoney(d.flights)}</td>
                  <td className="py-1.5 text-right text-gray-300">{formatMoney(d.tasks)}</td>
                  <td className="py-1.5 text-right font-bold text-emerald-400">{formatMoney(d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Рейсы */}
      {stats.flightGroups.length > 0 && (
        <Card>
          <div className="mb-2 text-[14px] font-bold text-gray-200">✈️ Рейсы</div>
          <table className="w-full text-[13px]">
            <tbody>
              {stats.flightGroups.map(([num, g]) => (
                <tr key={num} className="border-t border-gray-800 first:border-t-0">
                  <td className="py-1.5 font-bold text-gray-200">{num}</td>
                  <td className="py-1.5 text-right text-gray-500">{g.count} шт.</td>
                  <td className="py-1.5 text-right font-bold text-emerald-400">{formatMoney(g.total)} ₽</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Временные */}
      {stats.timedGroups.length > 0 && (
        <Card>
          <div className="mb-2 text-[14px] font-bold text-gray-200">⏱ Временные задачи</div>
          <table className="w-full text-[13px]">
            <tbody>
              {stats.timedGroups.map(([name, g]) => (
                <tr key={name} className="border-t border-gray-800 first:border-t-0">
                  <td className="py-1.5 font-bold text-gray-200">{name}</td>
                  <td className="py-1.5 text-right text-gray-500">
                    {g.count} шт. · {g.minutes} мин
                  </td>
                  <td className="py-1.5 text-right font-bold text-emerald-400">{formatMoney(g.total)} ₽</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Фиксированные */}
      {stats.fixedGroups.length > 0 && (
        <Card>
          <div className="mb-2 text-[14px] font-bold text-gray-200">📋 Фиксированные задачи</div>
          <table className="w-full text-[13px]">
            <tbody>
              {stats.fixedGroups.map(([name, g]) => (
                <tr key={name} className="border-t border-gray-800 first:border-t-0">
                  <td className="py-1.5 font-bold text-gray-200">{name}</td>
                  <td className="py-1.5 text-right text-gray-500">{g.count} шт.</td>
                  <td className="py-1.5 text-right font-bold text-emerald-400">{formatMoney(g.total)} ₽</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Спорные */}
      {stats.disputes.length > 0 && (
        <Card>
          <div className="mb-2 text-[14px] font-bold text-gray-200">❓ Спорные ситуации ({stats.disputes.length})</div>
          <div className="space-y-2">
            {stats.disputes.map((d) => (
              <div key={d.id} className="rounded-xl border border-gray-800 bg-gray-950 p-2.5 text-[13px]">
                <div className="text-gray-200">{d.description}</div>
                {d.note && <div className="mt-0.5 text-[12px] text-gray-500">{d.note}</div>}
                <div className="mt-0.5 text-[11px] text-gray-600">{fmtDMY(new Date(d.date))}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Итог */}
      <Card className="text-center">
        <div className="text-[13px] font-semibold text-gray-400">💵 Итого на руки (после -13%)</div>
        <div className="text-[26px] font-extrabold text-emerald-400">{formatMoney(netOf(stats.gross))} ₽</div>
      </Card>
    </div>
  );
}
