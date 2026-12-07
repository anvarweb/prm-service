// ===== Справочник авиакомпаний, поиск с учётом русской раскладки =====

export interface AirlineInfo {
  code: string;
  name: string;
  logo: string;
  aliases: string[];
}

function favicon(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

// Русская → английская раскладка клавиатуры
export const RU_TO_EN_KEYBOARD: Record<string, string> = {
  'й': 'q', 'ц': 'w', 'у': 'e', 'к': 'r', 'е': 't', 'н': 'y', 'г': 'u', 'ш': 'i', 'щ': 'o', 'з': 'p', 'х': '[', 'ъ': ']',
  'ф': 'a', 'ы': 's', 'в': 'd', 'а': 'f', 'п': 'g', 'р': 'h', 'о': 'j', 'л': 'k', 'д': 'l', 'ж': ';', 'э': "'",
  'я': 'z', 'ч': 'x', 'с': 'c', 'м': 'v', 'i': 'b', 'т': 'n', 'ь': 'm',
};

// Кириллические буквы-двойники латинских
export const CYRILLIC_LOOKALIKE_TO_LATIN: Record<string, string> = {
  'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 's', 'т': 't', 'у': 'y', 'х': 'x',
};

export function ruNameToEnLayout(s: string): string {
  return (s || '')
    .split('')
    .map((ch) => RU_TO_EN_KEYBOARD[ch] ?? ch)
    .join('');
}

export function lookalikeToLatin(s: string): string {
  return (s || '')
    .split('')
    .map((ch) => CYRILLIC_LOOKALIKE_TO_LATIN[ch] ?? ch)
    .join('');
}

export function normalizeQuery(q: string): string {
  return (q || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

// [код, название, домен, русские варианты через «/», доп. алиасы]
type RawAirline = [string, string, string, string, ...string[]];

const RAW: RawAirline[] = [
  ['SU', 'Aeroflot', 'aeroflot.ru', 'Аэрофлот', 'aeroflot', 'су', 'afl'],
  ['DP', 'Pobeda', 'pobeda.aero', 'Победа', 'pobeda', 'победа'],
  ['FV', 'Rossiya Airlines', 'rossiya-airlines.com', 'Россия', 'rossiya', 'российские авиалинии'],
  ['UT', 'Utair', 'utair.ru', 'ЮТэйр/Ю Тэйр/Ютейр', 'utair', 'ютэйр'],
  ['U6', 'Ural Airlines', 'uralairlines.ru', 'Уральские авиалинии', 'ural airlines', 'свг'],
  ['S7', 'S7 Airlines', 's7.ru', 'С7/Сибирь/С 7', 's7 airlines', 'sibir'],
  ['WZ', 'Red Wings', 'flyredwings.com', 'Ред Вингс/РедВингс', 'red wings', 'рв'],
  ['Y7', 'NordStar', 'nordstar.ru', 'НордСтар/Нордстар', 'nordstar', 'тaimyr'],
  ['N4', 'Nordwind Airlines', 'nordwindairlines.ru', 'Нордвинд/Норд Винд', 'nordwind', 'нв'],
  ['5N', 'Smartavia', 'flysmartavia.com', 'Смартавиа', 'smartavia', 'северный ветер'],
  ['A4', 'Azimuth Airlines', 'azimuth.ru', 'Азимут', 'azimuth', 'азимут эйрлайнс'],
  ['HZ', 'Aurora Airlines', 'flyaurora.ru', 'Аврора', 'aurora', 'авиалинии дальнего востока'],
  ['R3', 'Yakutia Airlines', 'yakutia.aero', 'Якутия', 'yakutia', 'якутские авиалинии'],
  ['IO', 'IrAero', 'iraero.ru', 'ИрАэро/Ир Аэро', 'iraero'],
  ['7R', 'RusLine', 'rusline.aero', 'РусЛайн/Рус Лайн', 'rusline'],
  ['YC', 'Yamal Airlines', 'yamal.aero', 'Ямал', 'yamal'],
  ['IK', 'Ikar / Pegas Fly', 'pegasfly.ru', 'Икар/Пегас Флай', 'pegas fly', 'икар'],
  ['ZF', 'Azur Air', 'azurair.ru', 'Азур Эйр/АзурЭйр/Азур эйр', 'azur air'],
  ['RL', 'Royal Flight', 'royalflight.ru', 'Роял Флайт/Роялфлайт', 'royal flight'],
  ['RT', 'UVT Aero', 'uvtaero.ru', 'ЮВТ Аэро', 'uvt aero'],
  ['2G', 'Angara Airlines', 'angara.aero', 'Ангара', 'angara'],
  ['KV', 'KrasAvia', 'krasavia.ru', 'КрасАвиа/Крас Эйвиа', 'krasavia'],
  ['PI', 'Polar Airlines', 'polarair.ru', 'Полярные авиалинии', 'polar airlines'],
  ['AD', 'Chukotavia', 'chukotavia.ru', 'Чукотавиа/ЧукотАвиа', 'chukotavia'],
  ['SI', 'SiLA Airlines', 'sila-avia.com', 'СиЛА/Сила', 'sila airlines'],
  ['KO', 'Komiaviatrans', 'komiaviatrans.ru', 'Комиавиатранс', 'komiaviatrans'],
  ['D2', 'Severstal Aircompany', 'severstal-avia.ru', 'Северсталь', 'severstal'],
  ['I8', 'Izhavia', 'izhavia.su', 'Ижавиа', 'izhavia'],
  ['6R', 'Alrosa', 'alrosa.aero', 'Алроса/Алроса', 'alrosa'],
  ['GH', 'Globus', 's7.ru', 'Глобус', 'globus'],
  ['HY', 'Uzbekistan Airways', 'uzairways.com', 'Узбекистон хаво йуллари/Узбекские авиалинии', 'uzbekistan airways'],
  ['HH', 'Qanot Sharq', 'qanotsharq.com', 'Канот Шарқ/Канот Шарк/Канотшарк', 'qanot sharq'],
  ['C6', 'Centrum Air', 'centrum-air.com', 'Центрум Эйр/ЦентрумЭйр', 'centrum air'],
  ['YK', 'Avia Traffic Company', 'aviatraffic.kg', 'Авиа Траффик/АвиаТраффик', 'avia traffic'],
  ['ZM', 'Air Manas', 'airmanas.com', 'Эйр Манас/Аир Манас', 'air manas'],
  ['K9', 'Tez Jet Airlines', 'tezjet.kg', 'Тез Джет', 'tez jet'],
  ['A1', 'Asman Airlines', 'asmanairlines.kg', 'Асман Эйрлайнс/Асман', 'asman airlines'],
  ['DV', 'SCAT Airlines', 'scat.kz', 'СКАТ/Скат', 'scat'],
  ['FS', 'FlyArystan', 'flyarystan.com', 'ФлайАрыстан/Флай Арыстан', 'flyarystan'],
  ['KC', 'Air Astana', 'airastana.com', 'Эйр Астана/ЭйрАстана', 'air astana'],
  ['IQ', 'Qazaq Air', 'flyqazaq.com', 'Казак Эйр/Қазақ Эйр', 'qazaq air'],
  ['SS', 'Southern Sky', 'southernsky.kz', 'Саузерн Скай/СаузернСкай', 'southern sky'],
  ['ZT', 'Zhetysu', 'zhetysuair.kz', 'Жетысу', 'zhetysu'],
  ['Z4', 'ZhezAir', 'zhezair.com', 'ЖезЭйр/Жез Эйр', 'zhezair'],
  ['J2', 'Azerbaijan Airlines (AZAL)', 'azal.az', 'Азал/Азербайджанские авиалинии/АзАл', 'azal'],
  ['B2', 'Belavia', 'belavia.by', 'Белавиа/БелАвиа', 'belavia'],
  ['SZ', 'Somon Air', 'somonair.com', 'Сомон Эйр', 'somon air'],
  ['7J', 'Tajik Air', 'tajikair.tj', 'Таджик Эйр/Таджикэйр', 'tajik air'],
  ['T5', 'Turkmenistan Airlines', 'turkmenistanairlines.tm', 'Туркменистан авиалинии', 'turkmenistan airlines'],
  ['9U', 'Air Moldova', 'airmoldova.md', 'Эйр Молдова/ЭйрМолдова', 'air moldova'],
  ['5F', 'Fly One', 'flyone.eu', 'Флай Уан/ФлайУан', 'fly one'],
  ['3F', 'FlyOne Armenia', 'flyone.eu', 'Флай Уан Армения', 'flyone armenia'],
  ['G6', 'Fly Arna', 'flyarna.com', 'Флай Арна', 'fly arna'],
  ['5G', 'Shirak Avia', 'shirakavia.am', 'Ширак Авиа', 'shirak avia'],
  ['6A', 'Armenia Airways', 'armeniaairways.am', 'Армения Эйруэйз', 'armenia airways'],
  ['A9', 'Georgian Airways', 'georgian-airways.com', 'Джорджиан Эйруэйз/Грузинские авиалинии', 'georgian airways'],
  ['MJ', 'Myway Airlines', 'mywayairlines.com', 'Майвэй Эйрлайнс/Май Вэй', 'myway airlines'],
  ['D4', 'GeoSky', 'geosky.ge', 'ГеоСкай/Гео Скай', 'geosky'],
  ['AE', 'Asian Express Airline', 'asianexpressairline.com', 'Азиат Экспресс', 'asian express'],
  ['CAU', 'Air Caucasus', 'aircaucasus.ge', 'Эйр Кавказ', 'air caucasus'],
  ['H4', 'HiSky', 'hisky.aero', 'ХайСкай/Хай Скай', 'hisky'],
  ['A3', 'Aegean Airlines', 'aegeanair.com', 'Эгейские авиалинии/Эгейан', 'aegean'],
  ['G9', 'Air Arabia', 'airarabia.com', 'Эйр Арабиа', 'air arabia'],
  ['KK', 'Atlasglobal', 'atlasglb.com', 'Атласглобал/Атласджет', 'atlasglobal'],
  ['OS', 'Austrian Airlines', 'austrian.com', 'Австрийские авиалинии/Остеррайхише', 'austrian'],
  ['MS', 'EgyptAir', 'egyptair.com', 'Египетские авиалинии/Иджипт Эйр', 'egyptair'],
  ['LY', 'EL AL', 'elal.com', 'Эль Аль', 'el al'],
  ['EK', 'Emirates', 'emirates.com', 'Эмирейтс/Эмираты', 'emirates'],
  ['EY', 'Etihad Airways', 'etihad.com', 'Этихад', 'etihad'],
  ['ET', 'Ethiopian Airlines', 'ethiopianairlines.com', 'Эфиопские авиалинии/Эфиопиан', 'ethiopian'],
  ['GF', 'Gulf Air', 'gulfair.com', 'Гольф Эйр/Гулф Эйр', 'gulf air'],
  ['IB', 'Iberia', 'iberia.com', 'Иберия', 'iberia'],
  ['JL', 'Japan Airlines', 'jal.com', 'Джапан Эйрлайнс/Японские авиалинии', 'japan airlines'],
  ['LH', 'Lufthansa', 'lufthansa.com', 'Люфтганза', 'lufthansa', 'дл'],
  ['IG', 'Meridiana', 'meridiana.it', 'Меридиана', 'meridiana'],
  ['YM', 'Montenegro Airlines', 'montenegroairlines.com', 'Черногорские авиалинии', 'montenegro'],
  ['WY', 'Oman Air', 'omanair.com', 'Оман Эйр', 'oman air'],
  ['PC', 'Pegasus Airlines', 'flypgs.com', 'Пегасус', 'pegasus'],
  ['RJ', 'Royal Jordanian', 'rj.com', 'Ройал Джорданиан', 'royal jordanian'],
  ['SQ', 'Singapore Airlines', 'singaporeair.com', 'Сингапур Эйрлайнс', 'singapore airlines'],
  ['LX', 'Swiss', 'swiss.com', 'Свисс/Свис Эйр', 'swiss'],
  ['TP', 'TAP Portugal', 'flytap.com', 'ТАП Португалия', 'tap portugal'],
  ['TG', 'Thai Airways', 'thaiairways.com', 'Тайские авиалинии/Тай Эйруэйз', 'thai'],
  ['VY', 'Vueling', 'vueling.com', 'Вуэлинг/Вьюэлинг', 'vueling'],
  ['QR', 'Qatar Airways', 'qatarairways.com', 'Катарские авиалинии/Катар Эйруэйз', 'qatar'],
  ['5W', 'Wizz Air Abu Dhabi', 'wizzair.com', 'Визз Эйр Абу-Даби/Визз Эйр', 'wizz air'],
];

function buildAliases(code: string, name: string, ru: string, extra: string[]): string[] {
  const set = new Set<string>();
  const add = (v: string) => {
    const t = (v || '').trim();
    if (t) set.add(t);
  };
  add(code);
  add(code.toLowerCase());
  add(name);
  add(name.toLowerCase());
  const ruVariants = ru.split('/').map((x) => x.trim()).filter(Boolean);
  for (const r of ruVariants) {
    const rl = r.toLowerCase();
    add(r);
    add(rl);
    add(ruNameToEnLayout(rl)); // вариант, набранный в английской раскладке
    add(lookalikeToLatin(rl)); // «СУ» → «su»
  }
  extra.forEach(add);
  return [...set];
}

export const AIRLINES: AirlineInfo[] = RAW.map(([code, name, domain, ru, ...extra]) => ({
  code,
  name,
  logo: favicon(domain),
  aliases: buildAliases(code, name, ru, extra),
}));

export function findAirlineByCode(code: string): AirlineInfo | undefined {
  const c = (code || '').trim().toLowerCase();
  return AIRLINES.find((a) => a.code.toLowerCase() === c);
}

// Определение авиакомпании по номеру рейса:
// 1. нормализация; 2. три варианта (латиница / русская раскладка / кириллические двойники);
// 3. первые 2–3 символа — точный код; 4. иначе по названию/алиасам (вхождение в обе стороны).
export function detectAirlineByFlightNumber(input: string): AirlineInfo | null {
  const norm = normalizeQuery(input);
  if (!norm) return null;
  for (const candidate of [norm, ruNameToEnLayout(norm), lookalikeToLatin(norm)]) {
    const flat = candidate.replace(/[^a-z0-9]/g, '');
    if (flat.length >= 2) {
      if (flat.length >= 3) {
        const by3 = AIRLINES.find((a) => a.code.toLowerCase() === flat.slice(0, 3));
        if (by3) return by3;
      }
      const by2 = AIRLINES.find((a) => a.code.toLowerCase() === flat.slice(0, 2));
      if (by2) return by2;
    }
    const byAlias = AIRLINES.find((a) =>
      a.aliases.some((al) => {
        const aln = normalizeQuery(al);
        if (!aln) return false;
        return (
          aln === candidate ||
          (candidate.length >= 3 && aln.includes(candidate)) ||
          (aln.length >= 3 && candidate.includes(aln))
        );
      })
    );
    if (byAlias) return byAlias;
  }
  return null;
}

// Ранжирование: 0 — точный код; 1 — код/название начинается с запроса;
// 2 — название содержит; 3 — алиас совпадает/начинается/содержит.
export function searchAirlines(query: string, limit = 8): AirlineInfo[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const scoreOne = (a: AirlineInfo, s: string): number => {
    const code = a.code.toLowerCase();
    const name = a.name.toLowerCase();
    if (code === s) return 0;
    if (code.startsWith(s) || name.startsWith(s)) return 1;
    if (name.includes(s)) return 2;
    for (const al of a.aliases) {
      const aln = normalizeQuery(al);
      if (!aln) continue;
      if (aln === s || aln.startsWith(s) || (s.length >= 3 && aln.includes(s))) return 3;
    }
    return 99;
  };
  const collect = (s: string): AirlineInfo[] =>
    AIRLINES.map((a) => ({ a, r: scoreOne(a, s) }))
      .filter((x) => x.r < 99)
      .sort((x, y) => x.r - y.r || x.a.code.localeCompare(y.a.code))
      .map((x) => x.a);

  let res = collect(q);
  if (res.length === 0) {
    // «SU1234» → «SU»: для кода отбрасываем хвостовые цифры
    const letters = q.replace(/[0-9]+$/, '');
    if (letters && letters !== q) res = collect(letters);
  }
  return res.slice(0, limit);
}
