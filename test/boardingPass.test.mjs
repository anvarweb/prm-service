// ===== Тесты BCBP-парсера (node --test) =====
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBoardingPass,
  formatPassengerName,
  extractFlightNumber,
  splitFlightNumber,
  julianToDateStr,
  normalizeSeq,
  parseSeqs,
  airportToCity,
  routeText,
} from '../src/data/boardingPass.ts';

// Полный посадочный талон: M1 + ФИО(20) + [e-ticket] + PNR(7) + от(3) + до(3) + АК(3) +
// рейс(5) + юлиан(3) + [size-байт] + место(4) + SEQ(5). Смещения — по таблице (0-based, slice).
const FULL = 'M1' + 'KAKAROV/IVAN        ' + 'E' + 'ABC1234' + 'TAS' + 'DME' + 'SU ' + '1234 ' + '334' + '4' + '023A' + '00118';

test('BCBP: полный талон разбирается по смещениям', () => {
  const p = parseBoardingPass(FULL);
  assert.ok(p);
  assert.equal(p.passengerName, 'Какаров Иван');
  assert.equal(p.pnr, 'ABC1234');
  assert.equal(p.fromAirport, 'TAS');
  assert.equal(p.toAirport, 'DME');
  assert.equal(p.carrier, 'SU');
  assert.equal(p.flightNumber, 'SU 1234');
  assert.equal(p.flightDate, julianToDateStr(334));
  assert.equal(p.seat, '023A');
  assert.equal(p.seq, '118');
});

test('Города аэропортов', () => {
  assert.equal(airportToCity('tas'), 'Ташкент');
  assert.equal(airportToCity('DME'), 'Москва (Домодедово)');
  assert.equal(airportToCity('LED'), 'Санкт-Петербург');
  assert.equal(airportToCity('XXX'), '');
  assert.equal(routeText('TAS', 'DME'), 'Ташкент → Москва (Домодедово)');
});

test('ФИО: кириллица и транслитерация', () => {
  assert.equal(formatPassengerName('КАКАРОВ/ИВАН'), 'Какаров Иван');
  assert.equal(formatPassengerName('IVANOV/IVAN'), 'Иванов Иван');
  assert.equal(formatPassengerName('SHCHUKIN/PYOTR'), 'Щукин Пётр');
  assert.equal(formatPassengerName('ILYA/ARKHIPOV'), 'Илья Архипов');
  assert.equal(formatPassengerName('OLGA/PETROVA'), 'Ольга Петрова');
  assert.equal(formatPassengerName('SEMEN/GUSEV'), 'Семён Гусев');
  assert.equal(formatPassengerName('yan/chebotarev'), 'Ян Чеботарев');
});

test('Не-талон возвращает null', () => {
  assert.equal(parseBoardingPass('hello world'), null);
  assert.equal(parseBoardingPass(''), null);
  assert.equal(parseBoardingPass('M1'), null);
});

test('Извлечение номера рейса из текста', () => {
  assert.equal(extractFlightNumber('Рейс SU1234 вылетает'), 'SU 1234');
  assert.equal(extractFlightNumber('SU-1234 в ДМЕ'), 'SU 1234');
  assert.equal(extractFlightNumber('8253'), '');
  assert.equal(extractFlightNumber('рейс 1234 отменён'), '');
});

test('splitFlightNumber', () => {
  assert.deepEqual(splitFlightNumber('SU 1234'), { carrier: 'SU', number: '1234' });
  assert.deepEqual(splitFlightNumber('su1234'), { carrier: 'SU', number: '1234' });
  assert.deepEqual(splitFlightNumber('8253'), { carrier: '', number: '' });
  assert.deepEqual(splitFlightNumber('YG 8253'), { carrier: 'YG', number: '8253' });
});

test('Короткий талон: только имя', () => {
  const p = parseBoardingPass('M1' + 'IVANOV/IVAN');
  assert.ok(p);
  assert.equal(p.passengerName, 'Иванов Иван');
  assert.equal(p.seq, '');
});

test('Юлианские дни: 0 / 366 / 1', () => {
  assert.equal(julianToDateStr(0), '');
  assert.equal(julianToDateStr(400), '');
  // 366-й день в невисокосный год — невалиден (перекат)
  assert.equal(julianToDateStr(366, new Date(2025, 5, 1)), '');
  // 366-й день в високосный год — 31 декабря
  assert.equal(julianToDateStr(366, new Date(2024, 5, 1)), '31.12.2024');
  // 1-й день: ближайшее к сегодня совпадение (этот год или следующий)
  assert.equal(julianToDateStr(1, new Date(2026, 11, 6)), '01.01.2027');
  assert.equal(julianToDateStr(334, new Date(2026, 11, 6)), '30.11.2026');
});

test('normalizeSeq и parseSeqs', () => {
  assert.equal(normalizeSeq('00118'), '118');
  assert.equal(normalizeSeq('0'), '');
  assert.equal(normalizeSeq('A12B3'), '123');
  assert.deepEqual(parseSeqs('0043, 0044 0045'), ['0043', '0044', '0045']);
  assert.deepEqual(parseSeqs(''), []);
});

test('ФИО: служебные титулы, двойная фамилия, лишние пробелы', () => {
  assert.equal(formatPassengerName('FEDOTOVA/ANNA VLADIM MR'), 'Федотова Анна Владим');
  assert.equal(formatPassengerName('PETROV/IVAN MRS'), 'Петров Иван');
  assert.equal(formatPassengerName('PETROVA-VODKINA/ELENA'), 'Петрова-Водкина Елена');
  assert.equal(formatPassengerName("О'КОННОР/ИВАН"), "О'Коннор Иван");
  assert.equal(formatPassengerName('  ИВАНОВ   ПЁТР  '), 'Иванов Пётр');
});

test('BCBP: ФИО, заполненное на все 20 символов, помечается как обрезанное', () => {
  const truncated = parseBoardingPass(
    'M1' + 'FEDOTOVA/ANNA VLADIM' + 'Q7X9K2L' + 'DME' + 'TAS' + 'S7 ' + '1073 ' + '341' + '4' + '012A' + '00042'
  );
  assert.ok(truncated);
  assert.equal(truncated.passengerName, 'Федотова Анна Владим');
  assert.equal(truncated.nameTruncated, true);

  // Полный талон: имя короче 20 символов — пометки нет
  assert.equal(parseBoardingPass(FULL).nameTruncated, false);
});
