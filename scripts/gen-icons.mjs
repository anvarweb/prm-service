// Генератор PNG-иконок PWA и логотипа (без внешних зависимостей).
// Запуск: node scripts/gen-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- PNG ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}

function png(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- Рисование ----------

function inPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function roundedMask(x, y, w, h, r) {
  const dx = Math.max(Math.min(x, w - r) - (r - Math.min(x, r)), 0);
  const nearLeft = x < r;
  const nearRight = x >= w - r;
  const nearTop = y < r;
  const nearBottom = y >= h - r;
  void dx;
  if (!(nearLeft || nearRight) || !(nearTop || nearBottom)) return true;
  const cx = nearLeft ? r : w - r;
  const cy = nearTop ? r : h - r;
  const ddx = x - cx;
  const ddy = y - cy;
  return ddx * ddx + ddy * ddy <= r * r;
}

// Самолётик («send»-иконка): белая фигура с вырезом.
const PLANE = (s) => [
  [0.9 * s, 0.08 * s],
  [0.1 * s, 0.46 * s],
  [0.36 * s, 0.54 * s],
  [0.3 * s, 0.9 * s],
  [0.52 * s, 0.62 * s],
  [0.9 * s, 0.08 * s],
];
const NOTCH = (s) => [
  [0.9 * s, 0.08 * s],
  [0.36 * s, 0.54 * s],
  [0.52 * s, 0.62 * s],
  [0.9 * s, 0.08 * s],
];

function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}

function draw({ size, radius, bg, fg, transparentBg = false, notchTransparent = false }) {
  const [br, bg_, bb] = hex(bg);
  const [fr, fg_, fb] = hex(fg);
  const rgba = Buffer.alloc(size * size * 4);
  const plane = PLANE(size);
  const notch = NOTCH(size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let use = transparentBg ? [0, 0, 0, 0] : [br, bg_, bb, 255];
      if (!transparentBg && radius > 0 && !roundedMask(x, y, size, size, radius)) {
        use = [0, 0, 0, 0];
      }
      if (inPoly(x + 0.5, y + 0.5, plane)) {
        use = [fr, fg_, fb, 255];
      }
      if (inPoly(x + 0.5, y + 0.5, notch)) {
        use = notchTransparent ? [0, 0, 0, 0] : [br, bg_, bb, 255];
      }
      rgba[i] = use[0];
      rgba[i + 1] = use[1];
      rgba[i + 2] = use[2];
      rgba[i + 3] = use[3];
    }
  }
  return png(size, size, rgba);
}

const INDIGO = '#4f5bd5';
const WHITE = '#ffffff';

mkdirSync(join(root, 'public', 'images'), { recursive: true });

// Иконки приложения: indigo фон, белый самолёт, скругление
writeFileSync(join(root, 'public', 'icon-192.png'), draw({ size: 192, radius: 42, bg: INDIGO, fg: WHITE }));
writeFileSync(join(root, 'public', 'icon-512.png'), draw({ size: 512, radius: 112, bg: INDIGO, fg: WHITE }));

// Логотип для шапки: прозрачный фон, indigo самолёт (ложится на белую подложку)
writeFileSync(
  join(root, 'public', 'images', 'prm-logo.png'),
  draw({ size: 128, radius: 0, bg: WHITE, fg: INDIGO, transparentBg: true, notchTransparent: false })
);

console.log('Иконки сгенерированы: public/icon-192.png, public/icon-512.png, public/images/prm-logo.png');
