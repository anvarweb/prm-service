// ===== Категории, задачи, коэффициенты и формулы расчёта =====

export interface PassengerCategory {
  id: number;
  code: string;
  name: string;
  category: number; // 1..4
}

export interface FixedTask {
  id: string;
  name: string;
  price: number;
  icon: string;
}

export interface TimedTask {
  id: string;
  name: string;
  pricePerHour: number;
  icon: string;
}

export type FlightType = 'МВЛ' | 'ВВЛ';
export type ParkingType = 'field' | 'jetbridge';

export const CAT_ORDER = ['WCHR', 'WCHS', 'WCHC', 'DEAF', 'BLND', 'DPNA', 'WCMP', 'WCBD', 'STCR'];

export const DEFAULT_CATEGORIES: PassengerCategory[] = [
  { id: 1, code: 'WCHR', name: 'Ромео', category: 2 },
  { id: 2, code: 'WCHS', name: 'Сиера', category: 2 },
  { id: 3, code: 'WCHC', name: 'Чарли', category: 3 },
  { id: 4, code: 'DEAF', name: 'Глухонемой', category: 1 },
  { id: 5, code: 'BLND', name: 'Слабовидящий', category: 1 },
  { id: 6, code: 'DPNA', name: 'С расстройствами интеллекта', category: 1 },
  { id: 7, code: 'WCMP', name: 'МП', category: 3 },
  { id: 8, code: 'WCBD', name: 'БД', category: 3 },
  { id: 9, code: 'STCR', name: 'Носилки', category: 4 },
];

export const DEFAULT_FIXED_TASKS: FixedTask[] = [
  { id: 'registration', name: 'Стойка регистрации', price: 211, icon: '🛂' },
  { id: 'first_aid', name: 'Бортаптечки', price: 211, icon: '💊' },
  { id: 'cargo200', name: 'Груз 200', price: 6556, icon: '📦' },
  { id: 'parking', name: 'Парковка, Привокзалка', price: 423, icon: '🅿️' },
];

export const DEFAULT_TIMED_TASKS: TimedTask[] = [
  { id: 'strollers', name: 'Сбор колясок', pricePerHour: 423, icon: '🛒' },
  { id: 'passenger_help', name: 'Помощь пассажирам', pricePerHour: 423, icon: '🤝' },
  { id: 'refusal', name: 'Отказ', pricePerHour: 423, icon: '⛔' },
  { id: 'brigadier', name: 'Бригадирские задачи', pricePerHour: 424, icon: '👥' },
];

// Коэффициенты строго по таблице норм времени.
export const COEFFICIENTS: Record<FlightType, Record<ParkingType, Record<number, number>>> = {
  'ВВЛ': {
    field: { 1: 1.5, 2: 1.6, 3: 1.7, 4: 1.8 },
    jetbridge: { 1: 1.4, 2: 1.5, 3: 1.6, 4: 1.7 },
  },
  'МВЛ': {
    field: { 1: 1.7, 2: 1.8, 3: 1.9, 4: 2.0 },
    jetbridge: { 1: 1.6, 2: 1.7, 3: 1.8, 4: 1.9 },
  },
};

export const HOURS_PER_MONTH = 165;

export function getFlightPrice(
  salary: number,
  flightType: FlightType,
  parkingType: ParkingType,
  category: number
): number {
  const coeff = COEFFICIENTS[flightType][parkingType][category] || 1;
  return Math.round((salary / HOURS_PER_MONTH) * coeff);
}

export function getTimedTaskPrice(minutes: number, pricePerHour: number): number {
  return Math.round((minutes / 60) * pricePerHour * 100) / 100;
}

export function netOf(gross: number): number {
  return gross * 0.87;
}

export function formatMoney(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? n.toLocaleString('ru-RU') : n.toFixed(2);
}

export function sortCategories(cats: PassengerCategory[]): PassengerCategory[] {
  return [...cats].sort((a, b) => {
    const ia = CAT_ORDER.indexOf(a.code);
    const ib = CAT_ORDER.indexOf(b.code);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}
