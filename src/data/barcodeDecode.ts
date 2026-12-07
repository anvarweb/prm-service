// ===== Прямое декодирование штрихкодов из пикселей (для фото) =====
// Используется сканером: пробегаем масштабы и повороты, каждый кадр отдаём
// в MultiFormatReader через RGBLuminanceSource + HybridBinarizer.
import type { MultiFormatReader } from '@zxing/library';

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA, 4 байта на пиксель
}

export type BarcodeDecoder = (img: RgbaImage) => string | null;

export async function createBarcodeDecoder(): Promise<BarcodeDecoder> {
  const zx = await import('@zxing/library');
  const reader: MultiFormatReader = new zx.MultiFormatReader();
  const hints = new Map();
  hints.set(zx.DecodeHintType.TRY_HARDER, true);
  hints.set(zx.DecodeHintType.POSSIBLE_FORMATS, [
    zx.BarcodeFormat.QR_CODE,
    zx.BarcodeFormat.PDF_417,
    zx.BarcodeFormat.DATA_MATRIX,
    zx.BarcodeFormat.AZTEC,
    zx.BarcodeFormat.CODE_128,
    zx.BarcodeFormat.CODE_39,
    zx.BarcodeFormat.CODE_93,
    zx.BarcodeFormat.EAN_13,
    zx.BarcodeFormat.ITF,
  ]);
  reader.setHints(hints);

  return (img: RgbaImage): string | null => {
    const { width, height, data } = img;
    // RGBLuminanceSource ждёт упакованные ARGB-пиксели (Int32Array)
    const argb = new Int32Array(width * height);
    for (let i = 0; i < argb.length; i++) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      argb[i] = (0xff << 24) | (r << 16) | (g << 8) | b;
    }
    const source = new zx.RGBLuminanceSource(argb, width, height);
    // Обычная и инвертированная бинаризация (белый код на чёрном тоже читается)
    for (const bitmap of [
      new zx.BinaryBitmap(new zx.HybridBinarizer(source)),
      new zx.BinaryBitmap(new zx.HybridBinarizer(source.invert())),
    ]) {
      try {
        const result = reader.decode(bitmap);
        const text = result.getText();
        reader.reset();
        return text || null;
      } catch {
        reader.reset();
      }
    }
    return null;
  };
}
