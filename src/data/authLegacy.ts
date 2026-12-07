// ===== Миграция старых паролей (AES). Когда legacyUserCount() === 0,
// этот файл можно удалить вместе с вызовами из auth.ts. =====
import CryptoJS from 'crypto-js';

const LEGACY_KEY = 'AirportAgent2024!SecureKey#256bit';

// Старый формат — base64 AES от CryptoJS, начинается с «Salted__» → U2FsdGVkX1
export function isLegacyHash(hash: string): boolean {
  return typeof hash === 'string' && hash.startsWith('U2FsdGVkX1');
}

export function verifyLegacyPassword(password: string, hash: string): boolean {
  try {
    const decrypted = CryptoJS.AES.decrypt(hash, LEGACY_KEY).toString(CryptoJS.enc.Utf8);
    return decrypted.length > 0 && decrypted === password;
  } catch {
    return false;
  }
}

export interface LegacyUserLike {
  passwordHash: string;
}

export function legacyUsers(users: LegacyUserLike[]): number {
  return users.filter((u) => isLegacyHash(u.passwordHash)).length;
}

export function legacyUserCount(): number {
  try {
    const raw = localStorage.getItem('airport_users_v2');
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return 0;
    return legacyUsers(parsed as LegacyUserLike[]);
  } catch {
    return 0;
  }
}
