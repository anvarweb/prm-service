// ===== AirLabs + adsbdb: номер борта по номеру рейса =====
//
// AirLabs (https://airlabs.co/api/v9) — основной источник reg_number / hex / типа ВС.
// adsbdb (https://api.adsbdb.com/v0) — бесплатный, без ключа: маршрут и карточка ВС.
// Оба отдают CORS — запросы идут прямо из браузера, без прокси.
// Любой источник может молча не ответить — приложение продолжает работу.

const ADSBDB_BASE = 'https://api.adsbdb.com/v0';
const AIRLABS_BASE = 'https://airlabs.co/api/v9';
const REQUEST_TIMEOUT_MS = 9000;

export interface FlightLookupResult {
  registration?: string; // RA-73142
  icao24?: string;
  aircraftType?: string; // B738
  aircraftModel?: string;
  airlineIata?: string;
  airlineIcao?: string;
  airlineName?: string;
  originIata?: string;
  destinationIata?: string;
  status?: string;
  sources: string[]; // ['AirLabs','adsbdb']
}

export function normalizeFlightNumber(value: string): string {
  return (value || '').toUpperCase().replace(/[\s\-–—_]+/g, '');
}

// Безопасный GET: таймаут 9 с, любые ошибки → null (источник просто пропускается).
async function getJson(url: string): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const raw = await res.text();
    if (!raw || raw.trim() === 'null') return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null; // не-JSON
    }
  } catch {
    return null; // сеть, таймаут, CORS
  } finally {
    clearTimeout(timer);
  }
}

// Возвращает строку или undefined для не-строк, пустых строк и строки 'null'.
function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (!v || v === 'null') return undefined;
  return v;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// AirLabs: сначала flight_iata, затем flight_icao.
async function airlabsFlight(flight: string, apiKey: string): Promise<Record<string, unknown> | null> {
  const key = (apiKey || '').trim();
  if (!key) return null;

  for (const param of ['flight_iata', 'flight_icao']) {
    const data = await getJson(
      `${AIRLABS_BASE}/flight?${param}=${encodeURIComponent(flight)}&api_key=${encodeURIComponent(key)}`
    );
    if (!isRecord(data) || data.error) continue;
    const body = isRecord(data.response) ? data.response : data;
    if (body && (body.reg_number || body.hex || body.flight_iata || body.flight_icao)) return body;
  }
  return null;
}

// Лёгкая проверка ключа: один аэропорт. Валидный ключ → request.status === 'OK'.
export async function validateAirlabsKey(apiKey: string): Promise<boolean> {
  const key = (apiKey || '').trim();
  if (!key) return false;
  const data = await getJson(`${AIRLABS_BASE}/airports?api_key=${encodeURIComponent(key)}&limit=1`);
  if (!isRecord(data) || data.error) return false;
  const request = isRecord(data.request) ? data.request : null;
  const status = request ? request.status : undefined;
  if (status !== undefined && status !== null && String(status).toLowerCase() !== 'ok') return false;
  return true;
}

async function adsbdbRoute(callsign: string): Promise<Record<string, unknown> | null> {
  const data = await getJson(`${ADSBDB_BASE}/callsign/${encodeURIComponent(callsign)}`);
  if (!isRecord(data) || !isRecord(data.response)) return null;
  const route = data.response.flightroute;
  return isRecord(route) ? route : null;
}

async function adsbdbAircraft(hexOrReg: string): Promise<Record<string, unknown> | null> {
  const data = await getJson(`${ADSBDB_BASE}/aircraft/${encodeURIComponent(hexOrReg)}`);
  if (!isRecord(data) || !isRecord(data.response)) return null;
  const aircraft = data.response.aircraft;
  return isRecord(aircraft) ? aircraft : null;
}

// Главная функция. Порядок: AirLabs → adsbdb route → adsbdb aircraft.
export async function lookupFlight(
  flightNumber: string,
  airlabsKey?: string
): Promise<FlightLookupResult | null> {
  const flight = normalizeFlightNumber(flightNumber);
  if (!flight) return null;

  const result: FlightLookupResult = { sources: [] };

  // 1. AirLabs
  let flightIcao: string | undefined;
  if ((airlabsKey || '').trim()) {
    const body = await airlabsFlight(flight, airlabsKey as string);
    if (body) {
      result.sources.push('AirLabs');
      result.registration = text(body.reg_number);
      result.icao24 = text(body.hex);
      result.aircraftType = text(body.aircraft_icao);
      result.airlineIata = text(body.airline_iata);
      result.airlineIcao = text(body.airline_icao);
      result.originIata = text(body.dep_iata);
      result.destinationIata = text(body.arr_iata);
      result.status = text(body.status);
      flightIcao = text(body.flight_icao) ?? undefined;
    }
  }

  // 2. adsbdb route: по исходному номеру; если пусто — по ICAO-позывному от AirLabs
  let route = await adsbdbRoute(flight);
  if (!route && flightIcao) route = await adsbdbRoute(flightIcao);
  if (route) {
    result.sources.push('adsbdb');
    const airline = isRecord(route.airline) ? route.airline : null;
    if (airline) {
      result.airlineName = result.airlineName ?? text(airline.name);
      result.airlineIata = result.airlineIata ?? text(airline.iata);
      result.airlineIcao = result.airlineIcao ?? text(airline.icao);
    }
    const origin = isRecord(route.origin) ? route.origin : null;
    const destination = isRecord(route.destination) ? route.destination : null;
    if (origin) result.originIata = result.originIata ?? text(origin.iata_code);
    if (destination) result.destinationIata = result.destinationIata ?? text(destination.iata_code);
  }

  // 3. adsbdb aircraft: борт по ICAO24, если регистрации ещё нет
  if (!result.registration && result.icao24) {
    const aircraft = await adsbdbAircraft(result.icao24);
    if (aircraft) {
      result.registration = text(aircraft.registration);
      result.aircraftType = result.aircraftType ?? text(aircraft.icao_type);
      result.aircraftModel = result.aircraftModel ?? text(aircraft.type);
      result.airlineName = result.airlineName ?? text(aircraft.registered_owner);
    }
  }

  return result.sources.length > 0 ? result : null;
}

// Карточка ВС по регистрации (adsbdb).
export async function lookupAircraft(
  registration: string
): Promise<{ aircraftType?: string; aircraftModel?: string; owner?: string } | null> {
  const reg = (registration || '').trim();
  if (!reg) return null;
  const aircraft = await adsbdbAircraft(reg);
  if (!aircraft) return null;
  return {
    aircraftType: text(aircraft.icao_type),
    aircraftModel: text(aircraft.type),
    owner: text(aircraft.registered_owner),
  };
}
