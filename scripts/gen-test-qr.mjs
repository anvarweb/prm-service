// Генератор тестового QR с BCBP-посадочным талоном → public/test-qr.png
// Запуск: node scripts/gen-test-qr.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath as fURL } from 'node:url';

const root = join(dirname(fURL(import.meta.url)), '..');

async function main() {
  const zx = await import('@zxing/library');
  const text = 'M1IVANOV/IVAN        EABC1234TASDMESU 1234 334 4023A00118';
  const matrix = new zx.MultiFormatWriter().encode(text, zx.BarcodeFormat.QR_CODE, 300, 300, new Map());
  const size = matrix.getWidth();

  // --- минимальный PNG-энкодер ---
  const CRC_TABLE = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })();
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  };
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const v = matrix.getX ? 0 : 0;
      void v;
      const dark = matrix.get(x, y);
      rgba[i] = dark ? 0 : 255;
      rgba[i + 1] = dark ? 0 : 255;
      rgba[i + 2] = dark ? 0 : 255;
      rgba[i + 3] = 255;
    }
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const png = Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(join(root, 'public', 'test-qr.png'), png);
  console.log(`test-qr.png создан (${size}×${size}), текст: ${text.slice(0, 30)}…`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
