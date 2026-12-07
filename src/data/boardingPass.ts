// ===== Разбор BCBP (IATA Bar Coded Boarding Pass), транслитерация, аэропорты =====

export interface BoardingPassData {
  passengerName: string;
  pnr: string;
  fromAirport: string;
  toAirport: string;
  carrier: string;
  flightNumber: string; // «SU 1234»
  flightDate: string; // ДД.ММ.ГГГГ
  seat: string;
  seq: string;
  nameTruncated?: boolean; // поле имени в талоне заполнено на все 20 символов
}

// ---------- Утилиты ----------

// '00118' → '118' (только цифры, без ведущих нулей)
export function normalizeSeq(v: string): string {
  const digits = (v || '').replace(/\D/g, '');
  return digits.replace(/^0+/, '');
}

// '0043, 0044 0045' → ['0043','0044','0045'] — разбивать по не-буквам/цифрам
export function parseSeqs(v: string): string[] {
  return (v || '')
    .split(/[^A-Za-z0-9]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function splitFlightNumber(value: string): { carrier: string; number: string } {
  const m = /^([A-ZА-ЯЁ]{2})\s?([0-9]{1,4})$/.exec((value || '').trim().toUpperCase());
  if (!m) return { carrier: '', number: '' };
  return { carrier: m[1], number: m[2] };
}

export function formatFlightCode(carrier: string, number: string): string {
  const c = (carrier || '').trim().toUpperCase();
  const n = (number || '').trim();
  if (!c && !n) return '';
  if (c && n) return `${c} ${n}`;
  return c || n;
}

// 'Рейс SU1234 вылетает' → 'SU 1234'; требует 2 буквы + 1–4 цифры; '8253' не считается.
export function extractFlightNumber(text: string): string {
  const s = (text || '').toUpperCase().replace(/Ё/g, 'Е');
  const re = /(^|[^A-Z0-9А-Я])([A-ZА-Я]{2})[\s\-–—]?([0-9]{1,4})(?![0-9A-ZА-Я])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const carrier = m[2];
    const num = m[3];
    if (carrier || num) return formatFlightCode(carrier, num);
  }
  return '';
}

// ---------- Юлианский день → дата ----------

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function fmtDMY(d: Date): string {
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// Три цифры не содержат год: выбираем ближайшее к сегодня совпадение (этот год или следующий).
// 366-й день в невисокосный год «перекатывается» на 1 января следующего — считаем невалидным.
export function julianToDateStr(julian: number, today: Date = new Date()): string {
  if (!Number.isFinite(julian) || julian < 1 || julian > 366) return '';
  const y = today.getFullYear();
  const candidates: Date[] = [];
  for (const yy of [y, y + 1]) {
    const d = new Date(yy, 0, julian);
    if (d.getFullYear() !== yy) continue; // перекат → невалидно
    candidates.push(d);
  }
  if (candidates.length === 0) return '';
  candidates.sort(
    (a, b) => Math.abs(a.getTime() - today.getTime()) - Math.abs(b.getTime() - today.getTime())
  );
  return fmtDMY(candidates[0]);
}

// ---------- Транслитерация (ICAO Doc 9303, обратная) ----------

const NAME_EXCEPTIONS: Record<string, string> = {
  OLGA: 'ОЛЬГА',
  PETR: 'ПЁТР',
  ARTEM: 'АРТЁМ',
  ILYA: 'ИЛЬЯ',
  ILIA: 'ИЛЬЯ',
  DARIA: 'ДАРЬЯ',
  DARYA: 'ДАРЬЯ',
  TATIANA: 'ТАТЬЯНА',
  TATIAN: 'ТАТЬЯНА',
  LIUBOV: 'ЛЮБОВЬ',
  LUBOV: 'ЛЮБОВЬ',
  LYUBOV: 'ЛЮБОВЬ',
  FYODOR: 'ФЁДОР',
  FEDOR: 'ФЁДОР',
  ALYONA: 'АЛЁНА',
  SEMEN: 'СЕМЁН',
  SEMYON: 'СЕМЁН',
};

// Трёх- и четырёхбуквенные сочетания разбираются раньше коротких
const PAIRS: Array<[string, string]> = [
  ['SHCH', 'Щ'],
  ['ZH', 'Ж'],
  ['TS', 'Ц'],
  ['CH', 'Ч'],
  ['SH', 'Ш'],
  ['KH', 'Х'],
  ['IU', 'Ю'],
  ['IA', 'Я'],
  ['YU', 'Ю'],
  ['YA', 'Я'],
  ['YO', 'Ё'],
  ['IE', 'ЬЕ'],
  ['AI', 'АЙ'],
  ['EI', 'ЕЙ'],
  ['OI', 'ОЙ'],
];

const SINGLES: Record<string, string> = {
  A: 'А', B: 'Б', V: 'В', G: 'Г', D: 'Д', E: 'Е', Z: 'З', I: 'И',
  K: 'К', L: 'Л', M: 'М', N: 'Н', O: 'О', P: 'П', R: 'Р', S: 'С',
  T: 'Т', U: 'У', F: 'Ф', H: 'Х', C: 'К', J: 'Ж', W: 'В', X: 'КС', Q: 'К',
};

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

export function translitLatinToCyrillic(word: string): string {
  let w = (word || '').trim().toUpperCase();
  if (!w) return '';
  if (NAME_EXCEPTIONS[w]) return NAME_EXCEPTIONS[w];
  // Окончания IY/II → ИЙ
  w = w.replace(/(IY|II)$/, 'ИЙ');
  let out = '';
  let i = 0;
  while (i < w.length) {
    const rest = w.slice(i);
    let matched = false;
    for (const [from, to] of PAIRS) {
      if (rest.startsWith(from)) {
        out += to;
        i += from.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const ch = w[i];
    if (ch === 'Y') {
      const next = w[i + 1] || '';
      if (!next || VOWELS.has(next)) out += 'Й';
      else out += 'Ы';
      i += 1;
      continue;
    }
    if (SINGLES[ch]) {
      out += SINGLES[ch];
    } else {
      out += ch; // дефисы, апострофы и прочее — как есть
    }
    i += 1;
  }
  return out;
}

// Служебные добавки в поле имени BCBP: 'FEDOTOVA/ANNA VLADIM MR'.
const NAME_TITLES = new Set(['MR', 'MRS', 'MS', 'MISS', 'MSTR', 'DR', 'CHD', 'INF', 'STU', 'SR', 'JR']);

// «ПЕТРОВА-ВОДКИНА» → «Петрова-Водкина», «О'КОННОР» → «О'Коннор».
function capitalizeNamePart(word: string): string {
  return word
    .split(/([-'’])/)
    .map((part) => {
      if (!part) return part;
      if (part.length === 1 && /[-'’]/.test(part)) return part;
      return part.charAt(0).toLocaleUpperCase('ru-RU') + part.slice(1).toLocaleLowerCase('ru-RU');
    })
    .join('');
}

// 'КАКАРОВ/ИВАН' → 'Какаров Иван'; латиница → кириллица; каждая буква слова — как в паспорте.
// Титулы MR/MRS/CHD/INF из талона в ФИО не попадают.
export function formatPassengerName(raw: string): string {
  const cleaned = (raw || '').replace(/\//g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .filter((word) => word && !NAME_TITLES.has(word.replace(/[.,]+$/, '').toUpperCase()))
    .map((word) => {
      let w = word;
      if (/[A-Za-z]/.test(w)) w = translitLatinToCyrillic(w);
      return capitalizeNamePart(w);
    })
    .filter(Boolean)
    .join(' ');
}

// ---------- Аэропорты: код → город ----------

export const AIRPORTS: Record<string, string> = {
  MOW: 'Москва', SVO: 'Москва (Шереметьево)', VKO: 'Москва (Внуково)', DME: 'Москва (Домодедово)',
  ZIA: 'Москва (Жуковский)', LED: 'Санкт-Петербург', KUF: 'Самара', KZN: 'Казань',
  OVB: 'Новосибирск', SVX: 'Екатеринбург', AER: 'Сочи', KRR: 'Краснодар',
  ROV: 'Ростов-на-Дону', MRV: 'Минеральные Воды', UFA: 'Уфа', GRV: 'Грозный',
  MCX: 'Махачкала', CEK: 'Челябинск', TJM: 'Тюмень', HMA: 'Ханты-Мансийск',
  SLY: 'Салехард', NYM: 'Надым', NSK: 'Норильск', IKT: 'Иркутск',
  KJA: 'Красноярск', HTA: 'Чита', VVO: 'Владивосток', KHV: 'Хабаровск',
  YKS: 'Якутск', MJZ: 'Мирный', NER: 'Нерюнгри', UUS: 'Южно-Сахалинск',
  BTK: 'Братск', ARH: 'Архангельск', VOZ: 'Воронеж', KGD: 'Калининград',
  ULY: 'Ульяновск', PES: 'Псков', BZK: 'Брянск', SIP: 'Симферополь',
  SCW: 'Сыктывкар', UCT: 'Ухта', IJS: 'Ижевск', KRT: 'Курган',
  TOF: 'Томск', PEE: 'Пермь', ABA: 'Абакан', GDX: 'Магадан',
  DYR: 'Анадырь', KYZ: 'Кызыл', RGK: 'Горно-Алтайск', UUD: 'Улан-Удэ',
  BQS: 'Благовещенск', PKC: 'Петропавловск-Камчатский', OGZ: 'Владикавказ', VOG: 'Волгоград',
  LPK: 'Петрозаводск', KVX: 'Киров', REN: 'Оренбург', CSY: 'Чебоксары',
  SGC: 'Сургут', NJC: 'Нижневартовск', NUX: 'Новый Уренгой', KXK: 'Комсомольск-на-Амуре',
  OSW: 'Орск', BAX: 'Барнаул', OMS: 'Омск', EGO: 'Белгород',
  SYD: 'Сидней',
  NQZ: 'Астана', ALA: 'Алматы', SCO: 'Актау', GUW: 'Атырау',
  CIT: 'Шымкент', AKX: 'Актобе', KVD: 'Караганда', TAS: 'Ташкент',
  SKC: 'Самарканд', BUK: 'Бухара', UGC: 'Ургенч', AZN: 'Андижан',
  FEG: 'Фергана', LBD: 'Худжанд', DYU: 'Душанбе', ASB: 'Ашхабад',
  GYD: 'Баку', EVN: 'Ереван', TBS: 'Тбилиси', KUT: 'Кутаиси',
  MSQ: 'Минск', GME: 'Гомель', B2VB: 'Витебск', ODS: 'Одесса',
  KBP: 'Киев',
  IST: 'Стамбул', SAW: 'Стамбул (Сабиха Гёкчен)', AYT: 'Анталья', DXB: 'Дубай',
  SHJ: 'Шарджа', AUH: 'Абу-Даби', DOH: 'Доха', RUH: 'Эр-Рияд',
  JED: 'Джидда', KWI: 'Эль-Кувейт', CAI: 'Каир', HRG: 'Хургада',
  SSH: 'Шарм-эль-Шейх', AMM: 'Амман', TLV: 'Тель-Авив',
  DEL: 'Дели', BOM: 'Мумбаи', PEK: 'Пекин', PKX: 'Пекин (Дасин)',
  PVG: 'Шанхай', CAN: 'Гуанчжоу', SZX: 'Шэньчжэнь', HND: 'Токио (Ханэда)',
  NRT: 'Токио (Нарита)', KIX: 'Осака', ICN: 'Сеул', GMP: 'Сеул (Гимпо)',
  BKK: 'Бангкок', DMK: 'Бангкок (Дон Муэнг)', HKT: 'Пхукет', SIN: 'Сингапур',
  KUL: 'Куала-Лумпур', CGK: 'Джакарта', MNL: 'Манила', SGN: 'Хошимин',
  HAN: 'Ханой', TPE: 'Тайбэй', HKG: 'Гонконг',
  LHR: 'Лондон', LGW: 'Лондон (Гатвик)', STN: 'Лондон (Станстед)', CDG: 'Париж',
  ORY: 'Париж (Орли)', AMS: 'Амстердам', FRA: 'Франкфурт', MUC: 'Мюнхен',
  BER: 'Берлин', DUS: 'Дюссельдорф', VIE: 'Вена', ZRH: 'Цюрих',
  GVA: 'Женева', MAD: 'Мадрид', BCN: 'Барселона', FCO: 'Рим',
  MXP: 'Милан (Мальпенса)', LIS: 'Лиссабон', ATH: 'Афины', PRG: 'Прага',
  BUD: 'Будапешт', WAW: 'Варшава', KRK: 'Краков', OTP: 'Бухарест',
  SOF: 'София',
  JFK: 'Нью-Йорк', EWR: 'Ньюарк', LAX: 'Лос-Анджелес', SFO: 'Сан-Франциско',
  ORD: 'Чикаго', MIA: 'Майами', YYZ: 'Торонто', YVR: 'Ванкувер',
  GRU: 'Сан-Паулу', EZE: 'Буэнос-Айрес', JNB: 'Йоханнесбург', NBO: 'Найроби',
  LOS: 'Лагос', CMN: 'Касабланка', TUN: 'Тунис', ALG: 'Алжир',
  MEL: 'Мельбурн',
};

export function airportToCity(code: string): string {
  const c = (code || '').trim().toUpperCase();
  return AIRPORTS[c] || '';
}

// ---------- Разбор BCBP ----------

// Строка должна начинаться с M1 или M2 (регистронезависимо), иначе null.
export function parseBoardingPass(raw: string): BoardingPassData | null {
  const s = (raw || '').trim();
  if (!/^M[12]/i.test(s)) return null;
  const g = (a: number, b: number): string => (s.length > a ? s.slice(a, Math.min(b, s.length)).trim() : '');

  const nameRaw = g(2, 22);
  const pnr = g(23, 30);
  const fromAirport = g(30, 33);
  const toAirport = g(33, 36);
  const carrier = g(36, 39);
  const flightNum = g(39, 44);
  const julianRaw = g(44, 47);
  const seat = g(48, 52);
  const seq = g(52, 57);

  if (!nameRaw && !carrier && !flightNum) return null;

  const julian = parseInt(julianRaw, 10);
  const flightDate = Number.isFinite(julian) ? julianToDateStr(julian) : '';

  return {
    passengerName: formatPassengerName(nameRaw),
    pnr,
    fromAirport,
    toAirport,
    carrier: carrier.toUpperCase(),
    flightNumber: formatFlightCode(carrier, flightNum),
    flightDate,
    seat,
    seq: normalizeSeq(seq),
    // В BCBP под ФИО отведено ровно 20 символов: если поле заполнено целиком,
    // отчество почти наверняка обрезано («…VLADIM» вместо «…VLADIMIROVNA»).
    nameTruncated: nameRaw.length >= 20,
  };
}

// Направление для формы: «Город вылета → Город прилёта» (неизвестный код — сам код).
export function routeText(fromAirport: string, toAirport: string): string {
  const from = airportToCity(fromAirport) || (fromAirport || '').toUpperCase();
  const to = airportToCity(toAirport) || (toAirport || '').toUpperCase();
  if (!from && !to) return '';
  if (!to) return from;
  if (!from) return to;
  return `${from} → ${to}`;
}
