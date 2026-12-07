// ===== Тест прямого декодера штрихкодов: генерируем CODE-39 и читаем его =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBarcodeDecoder } from '../src/data/barcodeDecode.ts';

// Таблица CODE-39: 9 элементов (bar/space чередованием), n=узкий, w=широкий
const CODE39 = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw',
  E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnnwnw', H: 'wnnnnnwnn',
  I: 'nnwnnnwnn', J: 'nnnnwnwnn', K: 'wnnnnnnww', L: 'nnwnnnnww',
  M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn',
  Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnnwn', '*': 'nwnnwnwnn',
};

// Рисуем CODE-39 в RGBA-массив: module px на узкий элемент, wide = 3×module
function buildCode39Image(text, module = 3, height = 90, margin = 12) {
  const seq = `*${text.toUpperCase()}*`;
  const widths = [];
  for (const ch of seq) {
    const pat = CODE39[ch];
    if (!pat) throw new Error(`нет символа ${ch} в CODE-39`);
    for (let i = 0; i < 9; i++) widths.push({ dark: i % 2 === 0, w: pat[i] === 'w' ? module * 3 : module });
    widths.push({ dark: false, w: module }); // межсимвольный узкий пробел
  }
  const totalW = widths.reduce((s, x) => s + x.w, 0) + margin * 2;
  const data = new Uint8ClampedArray(totalW * height * 4).fill(255); // белый фон
  let x = margin;
  for (const el of widths) {
    if (el.dark) {
      for (let dx = 0; dx < el.w; dx++) {
        for (let y = margin; y < height - margin; y++) {
          const i = (y * totalW + (x + dx)) * 4;
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
        }
      }
    }
    x += el.w;
  }
  return { width: totalW, height, data };
}

test('Прямой декодер читает CODE-39 из пикселей', async () => {
  const decode = await createBarcodeDecoder();
  const img = buildCode39Image('PRM');
  const text = decode(img);
  assert.equal(text, 'PRM');
});

test('Декодер не падает на пустом изображении (возвращает null)', async () => {
  const decode = await createBarcodeDecoder();
  const img = { width: 100, height: 100, data: new Uint8ClampedArray(100 * 100 * 4).fill(255) };
  assert.equal(decode(img), null);
});
