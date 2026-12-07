// Обёртка над pako: в проекте конфликтуют типы самого pako и @types/pako
// (транзитивная зависимость fast-png), поэтому типы заданы здесь явно.
import * as pako from 'pako';

// Строка → deflate → base64 (для компактных QR-кодов WebRTC-сессий).
export function deflateToString(input: string): string {
  const bytes = (pako.deflate as unknown as (s: string) => Uint8Array)(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

// base64 → inflate → строка (обратно к JSON сессии).
export function inflateFromString(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const out = (pako.inflate as unknown as (d: Uint8Array) => Uint8Array)(bytes);
  return new TextDecoder().decode(out);
}
