// ===== Модели данных и localStorage =====
import {
  DEFAULT_CATEGORIES,
  DEFAULT_FIXED_TASKS,
  DEFAULT_TIMED_TASKS,
} from './prices';
import type { PassengerCategory, FixedTask, TimedTask, FlightType, ParkingType } from './prices';

export type { FlightType, ParkingType };

// ---------- Записи учёта ----------

export interface FlightBlock {
  id: string;
  date: string; // ISO
  flightNumber: string;
  direction?: 'arrival' | 'departure';
  flightType: FlightType;
  parkingType: ParkingType;
  categoryCode: string;
  categoryNumber: number; // 1..4
  flightPrice: number;
  totalPrice: number;
  passengerName?: string;
  passengerNote?: string;
  airlineCode?: string;
  airlineName?: string;
  airlineLogo?: string;
  boardingSeq?: string;
  routeInfo?: string;
  enteredAt?: string; // момент первого касания формы — уходит в акт
  bord?: string; // номер борта, найденный через API
  periodId?: string;
}

export interface StandaloneFixedTask {
  id: string;
  date: string;
  taskId: string;
  taskName: string;
  price: number;
  icon: string;
  note?: string;
  periodId?: string;
}

export interface TimedTaskEntry {
  id: string;
  date: string;
  taskId: string;
  taskName: string;
  minutes: number;
  pricePerHour: number;
  totalPrice: number;
  icon: string;
  mode?: 'timed' | 'refusal';
  refusalFlightType?: FlightType;
  refusalParkingType?: ParkingType;
  refusalCategoryCode?: string;
  refusalCategoryNumber?: number;
  refusalBasePrice?: number;
  periodId?: string;
}

export interface DisputedTaskEntry {
  id: string;
  date: string;
  icon?: string;
  description: string;
  note?: string;
  periodId?: string;
}

// ---------- Акт обслуживания ----------

export interface ActPassenger {
  fullName: string;
  seq?: string; // SEQ № посадочного талона
  remark?: string; // ремарка (категория)
  note: string; // примечание
  companionSeqs?: string[]; // номера талонов сопровождающих (СПР)
  companionSeq?: string; // старое одиночное поле — читать для совместимости
}

export interface ActEntry {
  id: string;
  createdAt: string;
  sentToAdminAt?: string;
  date: string;
  airport: string;
  direction: string;
  flightNumber: string;
  bord: string;
  depPlan: string;
  arrPlan: string;
  depFact: string;
  arrFact: string;
  planRole?: 'dep' | 'arr'; // по умолчанию 'dep'
  factRole?: 'dep' | 'arr';
  rmsTime: string; // 5. Время поступления вызова-заявки
  serviceStart?: string; // 6. Время начала обслуживания (вызова)
  sabTime: string; // 7. Время прохождения САБ
  borderTime: string; // 8. Таможня/граница
  ambuliftTime: string; // 9. Прибытие на МС амбулифта
  msAircraftTime?: string; // 10. Прибытие на МС ВС
  ambuliftDockTime?: string; // 11. Подгон амбулифта
  boardingTime: string; // 12. Посадка/снятие на/с борт ВС
  ambuliftDepartTime?: string; // 13. Отгон амбулифта
  serviceEnd?: string; // 14. Окончание обслуживания
  conditions: string; // 15. Условия обслуживания рейса
  notes?: string; // 16/17. Примечания
  deboardedCount?: string; // «снято пассажиров»
  refusedCount?: string; // «отказ от обслуживания»
  passengers: ActPassenger[];
  agentName: string;
  acRepresentative: string;
  periodId?: string;
}

export function companionSeqsOf(p: ActPassenger): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === 'string' && v.trim()) out.push(v.trim());
  };
  if (Array.isArray(p.companionSeqs)) p.companionSeqs.forEach(push);
  push(p.companionSeq);
  const seen = new Set<string>();
  return out.filter((s) => {
    if (!s || seen.has(s)) return false;
    seen.add(s);
    return true;
  });
}

// ---------- Периоды учёта ----------

export interface WorkPeriod {
  id: string;
  mode: 'shift' | 'sideJob';
  startedAt: string;
  endedAt?: string;
}

export const SHIFT_WINDOW_MS = 24 * 60 * 60 * 1000;

export function activePeriod(data: AppData, now: Date = new Date()): WorkPeriod | null {
  const openSide = data.workPeriods.find((p) => p.mode === 'sideJob' && !p.endedAt);
  if (openSide) return openSide;
  const openShift = data.workPeriods.find(
    (p) => p.mode === 'shift' && p.endedAt && new Date(p.endedAt).getTime() > now.getTime()
  );
  if (openShift) return openShift;
  // Совместимость со старыми версиями:	currentShiftStartedAt
  if (data.currentShiftStartedAt) {
    const start = new Date(data.currentShiftStartedAt).getTime();
    if (Number.isFinite(start) && start + SHIFT_WINDOW_MS > now.getTime()) {
      return {
        id: 'legacy-shift',
        mode: 'shift',
        startedAt: data.currentShiftStartedAt,
        endedAt: new Date(start + SHIFT_WINDOW_MS).toISOString(),
      };
    }
  }
  return null;
}

export function openShiftOf(data: AppData, now: Date = new Date()): WorkPeriod | null {
  const p = activePeriod(data, now);
  return p && p.mode === 'shift' ? p : null;
}

export function openSideJobOf(data: AppData): WorkPeriod | null {
  return data.workPeriods.find((p) => p.mode === 'sideJob' && !p.endedAt) || null;
}

// ---------- Настройки и корень ----------

export interface Settings {
  salaryRate: number; // месячная ставка, ₽
  fixedTasks: FixedTask[];
  timedTasks: TimedTask[];
  passengerCategories: PassengerCategory[];
  showPassengerName: boolean;
  shiftStartTime: string; // '08:00' (в текущей версии не используется)
  shiftEndTime: string; // '08:00'
  airlabsKey?: string; // ключ AirLabs
}

export interface CompletedShift {
  id: string;
  startedAt: string;
  endedAt: string;
  total: number;
}

export interface AppData {
  flightBlocks: FlightBlock[];
  standaloneFixedTasks: StandaloneFixedTask[];
  timedTaskEntries: TimedTaskEntry[];
  disputedTasks: DisputedTaskEntry[];
  acts: ActEntry[];
  currentShiftStartedAt: string;
  currentWorkMode: 'shift' | 'sideJob';
  currentSideJobStartedAt?: string;
  currentSideJobEndedAt?: string;
  completedShifts: CompletedShift[]; // тип оставлен для совместимости, UI не использует
  workPeriods: WorkPeriod[];
  settings: Settings;
  lastSync?: string;
}

export function defaultSettings(): Settings {
  return {
    salaryRate: 0,
    fixedTasks: DEFAULT_FIXED_TASKS.map((t) => ({ ...t })),
    timedTasks: DEFAULT_TIMED_TASKS.map((t) => ({ ...t })),
    passengerCategories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    showPassengerName: true,
    shiftStartTime: '08:00',
    shiftEndTime: '08:00',
    airlabsKey: '',
  };
}

export function defaultData(): AppData {
  return {
    flightBlocks: [],
    standaloneFixedTasks: [],
    timedTaskEntries: [],
    disputedTasks: [],
    acts: [],
    currentShiftStartedAt: '',
    currentWorkMode: 'shift',
    completedShifts: [],
    workPeriods: [],
    settings: defaultSettings(),
  };
}

// ---------- generateId ----------

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ---------- localStorage ----------

export function dataKey(userId: string): string {
  return `prm_data_v7_${userId}`;
}

const ACT_TTL_MS = 92 * 24 * 60 * 60 * 1000; // акты хранятся 3 месяца

export function pruneExpiredActs(data: AppData, now = Date.now()): AppData {
  const acts = data.acts.filter((a) => {
    const t = Date.parse(a.createdAt);
    if (!Number.isFinite(t)) return true; // записи с невалидной датой не удалять
    return now - t <= ACT_TTL_MS;
  });
  return acts.length === data.acts.length ? data : { ...data, acts };
}

export function loadData(userId: string): AppData {
  const base = defaultData();
  let raw: Partial<AppData> | null = null;
  try {
    const s = localStorage.getItem(dataKey(userId));
    if (s) raw = JSON.parse(s) as Partial<AppData>;
  } catch {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return base;
  const data: AppData = {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings || {}) },
  };
  const arrays = [
    'flightBlocks',
    'standaloneFixedTasks',
    'timedTaskEntries',
    'disputedTasks',
    'acts',
    'completedShifts',
    'workPeriods',
  ] as const;
  for (const k of arrays) {
    if (!Array.isArray(data[k])) {
      (data as unknown as Record<string, unknown>)[k] = [];
    }
  }
  return pruneExpiredActs(data);
}

export function saveData(userId: string, data: AppData): void {
  try {
    localStorage.setItem(dataKey(userId), JSON.stringify(data));
  } catch {
    /* переполнение квоты — данные остаются только в памяти */
  }
}

// ---------- Даты и время (всё в локальном времени) ----------

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function fmtDDMM(d: Date): string {
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`;
}

export function fmtDMY(d: Date): string {
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function realDateStr(d: Date): string {
  return fmtDMY(d);
}

export function hmOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function toLocalInput(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}`;
}

export function todayStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function localDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return todayStr(d);
}

export function monthKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

// ---------- Подписи периода ----------

export function periodLabel(p: WorkPeriod): string {
  const start = new Date(p.startedAt);
  if (Number.isNaN(start.getTime())) return p.mode === 'shift' ? 'Смена' : 'Подработка';
  const kind = p.mode === 'shift' ? 'Смена' : 'Подработка';
  if (!p.endedAt) return `${kind} ${fmtDDMM(start)} ${hmOf(p.startedAt)} → …`;
  return `${kind} ${fmtDDMM(start)} ${hmOf(p.startedAt)} → ${hmOf(p.endedAt)}`;
}

export function periodShortLabel(p: WorkPeriod): string {
  return p.mode === 'shift' ? 'Смена' : 'Подработка';
}
