// ===== Аутентификация: PBKDF2, роли, сессии, дни рождения =====
import { generateId } from './store';
import { isLegacyHash, verifyLegacyPassword, legacyUsers } from './authLegacy';

export type Role = 'admin' | 'brigadier' | 'agent' | 'reception';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Администратор',
  brigadier: 'Бригадир',
  agent: 'Агент PRM',
  reception: 'Ресепшен',
};

export const SELF_REGISTER_ROLES: Role[] = ['agent', 'brigadier', 'reception'];

// Создатель программы — всегда администратор, роль и удаление заблокированы.
export const CREATOR_LOGIN = 'anvarweb';
export const CREATOR_NAME = 'Anvar Hudaybergenov (anvarweb)';

export function isCreatorLogin(login: string): boolean {
  return (login || '').trim().toLowerCase() === CREATOR_LOGIN;
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  login: string;
  passwordHash: string;
  role: Role;
  createdAt: string;
  birthday?: string; // YYYY-MM-DD
}

export interface Session {
  userId: string;
  login: string;
  role: Role;
  firstName: string;
  lastName: string;
  createdAt: string;
  expiresAt: string;
}

export const SESSION_TTL_DAYS = 30;
const USERS_KEY = 'airport_users_v2';
const SESSION_KEY = 'airport_session_v2';
export const PBKDF2_ITERATIONS = 210000;

// ---------- base64 helpers ----------

function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// ---------- PBKDF2-SHA256 ----------

export async function hashPassword(password: string, saltB64?: string): Promise<string> {
  const enc = new TextEncoder();
  const salt = saltB64 ? b64ToBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToB64(salt)}$${bytesToB64(new Uint8Array(bits))}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  const ba = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  let diff = a.length === b.length ? 0 : 1;
  const n = Math.max(ba.length, bb.length);
  for (let i = 0; i < n; i++) {
    diff |= (ba[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const parts = hash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const computed = await hashPassword(password, parts[2]);
  return constantTimeEqual(computed, hash);
}

// ---------- Пользователи ----------

export function loadUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const users = parsed.filter(
      (u): u is User =>
        !!u &&
        typeof (u as User).id === 'string' &&
        typeof (u as User).login === 'string' &&
        typeof (u as User).passwordHash === 'string'
    );
    // Создатель программы — всегда администратор
    let changed = false;
    for (const u of users) {
      if (isCreatorLogin(u.login) && u.role !== 'admin') {
        u.role = 'admin';
        changed = true;
      }
    }
    if (changed) saveUsers(users);
    return users;
  } catch {
    return [];
  }
}

export function saveUsers(users: User[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function findUserByLogin(users: User[], login: string): User | undefined {
  const norm = normalizeLogin(login);
  return users.find((u) => u.login.toLowerCase() === norm);
}

export function normalizeLogin(login: string): string {
  return (login || '').trim().toLowerCase();
}

export function validateLoginFormat(login: string): string | null {
  if ((login || '').trim().length < 3) return 'Логин — минимум 3 символа';
  return null;
}

export function validatePasswordFormat(password: string): string | null {
  if ((password || '').length < 6) return 'Пароль — минимум 6 символов';
  return null;
}

export function countBrigadiers(users: User[]): number {
  return users.filter((u) => u.role === 'brigadier').length;
}

export function countAdmins(users: User[]): number {
  return users.filter((u) => u.role === 'admin').length;
}

export function legacyUserCountOf(users: User[]): number {
  return legacyUsers(users);
}

export function fullName(u: { firstName: string; lastName: string }): string {
  return `${u.firstName} ${u.lastName}`.trim();
}

export function fullNameUpper(u: { firstName: string; lastName: string }): string {
  return fullName(u).toLocaleUpperCase('ru-RU');
}

export class AuthError extends Error {}

// Регистрация (самостоятельная): агент/бригадир/ресепшен, админом стать нельзя.
export async function registerUser(input: {
  firstName: string;
  lastName: string;
  login: string;
  password: string;
  role: Role;
  birthday?: string;
}): Promise<User> {
  const users = loadUsers();
  const firstName = (input.firstName || '').trim();
  const lastName = (input.lastName || '').trim();
  const login = normalizeLogin(input.login);
  if (!firstName) throw new AuthError('Введите имя');
  if (!lastName) throw new AuthError('Введите фамилию');
  const loginErr = validateLoginFormat(login);
  if (loginErr) throw new AuthError(loginErr);
  const passErr = validatePasswordFormat(input.password);
  if (passErr) throw new AuthError(passErr);
  // Создатель программы регистрируется сразу администратором
  const role: Role = isCreatorLogin(login) ? 'admin' : input.role;
  if (!isCreatorLogin(login) && !SELF_REGISTER_ROLES.includes(role)) {
    throw new AuthError('Эта роль недоступна для самостоятельной регистрации');
  }
  if (role === 'brigadier' && countBrigadiers(users) > 0) {
    throw new AuthError('Бригадир в смене один — второй не зарегистрируется.');
  }
  if (findUserByLogin(users, login)) {
    throw new AuthError('Такой логин уже занят');
  }
  const user: User = {
    id: generateId(),
    firstName,
    lastName,
    login,
    passwordHash: await hashPassword(input.password),
    role,
    createdAt: new Date().toISOString(),
    birthday: input.birthday || undefined,
  };
  saveUsers([...users, user]);
  return user;
}

// Вход. Старые (AES) пароли проверяются и сразу перезаписываются на PBKDF2.
export async function authenticate(login: string, password: string): Promise<User> {
  const users = loadUsers();
  const user = findUserByLogin(users, login);
  if (!user) throw new AuthError('Неверный логин или пароль');
  if (isLegacyHash(user.passwordHash)) {
    if (!verifyLegacyPassword(password, user.passwordHash)) {
      throw new AuthError('Неверный логин или пароль');
    }
    const migrated = await hashPassword(password);
    const next = users.map((u) => (u.id === user.id ? { ...u, passwordHash: migrated } : u));
    saveUsers(next);
    return { ...user, passwordHash: migrated };
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) throw new AuthError('Неверный логин или пароль');
  return user;
}

// Создание сотрудника администратором (роль любая, включая администратора).
export async function adminCreateUser(
  users: User[],
  input: {
    firstName: string;
    lastName: string;
    login: string;
    password: string;
    role: Role;
    birthday?: string;
  }
): Promise<User[]> {
  const firstName = (input.firstName || '').trim();
  const lastName = (input.lastName || '').trim();
  const login = normalizeLogin(input.login);
  if (!firstName || !lastName) throw new AuthError('Имя и фамилия обязательны');
  const loginErr = validateLoginFormat(login);
  if (loginErr) throw new AuthError(loginErr);
  const passErr = validatePasswordFormat(input.password);
  if (passErr) throw new AuthError(passErr);
  if (!['admin', 'brigadier', 'agent', 'reception'].includes(input.role)) {
    throw new AuthError('Неизвестная роль');
  }
  if (input.role === 'brigadier' && countBrigadiers(users) > 0) {
    throw new AuthError('Бригадир один — второй не создаётся');
  }
  if (findUserByLogin(users, login)) throw new AuthError('Такой логин уже занят');
  const user: User = {
    id: generateId(),
    firstName,
    lastName,
    login,
    passwordHash: await hashPassword(input.password),
    role: input.role,
    createdAt: new Date().toISOString(),
    birthday: input.birthday || undefined,
  };
  const next = [...users, user];
  saveUsers(next);
  return next;
}

// Смена пароля сотруднику по логину (без старого пароля).
export async function adminSetPassword(users: User[], userId: string, newPassword: string): Promise<User[]> {
  const passErr = validatePasswordFormat(newPassword);
  if (passErr) throw new AuthError(passErr);
  const hash = await hashPassword(newPassword);
  const next = users.map((u) => (u.id === userId ? { ...u, passwordHash: hash } : u));
  saveUsers(next);
  return next;
}

// Смена своего пароля (нужен текущий).
export async function changeOwnPassword(
  users: User[],
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<User[]> {
  const user = users.find((u) => u.id === userId);
  if (!user) throw new AuthError('Пользователь не найден');
  if (isLegacyHash(user.passwordHash)) {
    if (!verifyLegacyPassword(currentPassword, user.passwordHash)) {
      throw new AuthError('Текущий пароль неверен');
    }
  } else if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new AuthError('Текущий пароль неверен');
  }
  return adminSetPassword(users, userId, newPassword);
}

// Удаление: нельзя удалить единственного администратора, создателя и самого себя.
export function deleteUser(users: User[], actingUserId: string, targetId: string): User[] {
  if (actingUserId === targetId) throw new AuthError('Нельзя удалить самого себя');
  const target = users.find((u) => u.id === targetId);
  if (!target) throw new AuthError('Пользователь не найден');
  if (isCreatorLogin(target.login)) {
    throw new AuthError('Создателя программы удалить нельзя');
  }
  if (target.role === 'admin' && countAdmins(users) <= 1) {
    throw new AuthError('Нельзя удалить единственного администратора');
  }
  const next = users.filter((u) => u.id !== targetId);
  saveUsers(next);
  return next;
}

// Смена роли: нельзя понизить единственного администратора; бригадир один; создатель — всегда админ.
export function changeRole(users: User[], _actingUserId: string, targetId: string, role: Role): User[] {
  const target = users.find((u) => u.id === targetId);
  if (!target) throw new AuthError('Пользователь не найден');
  if (isCreatorLogin(target.login) && role !== 'admin') {
    throw new AuthError('Создатель программы — всегда администратор');
  }
  if (target.role === 'admin' && role !== 'admin' && countAdmins(users) <= 1) {
    throw new AuthError('Нельзя понизить единственного администратора');
  }
  if (role === 'brigadier' && target.role !== 'brigadier' && countBrigadiers(users) > 0) {
    throw new AuthError('Бригадир один — второй не создаётся');
  }
  const next = users.map((u) => (u.id === targetId ? { ...u, role } : u));
  saveUsers(next);
  return next;
}

// ---------- Сессии ----------

export function createSession(user: User): Session {
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const session: Session = {
    userId: user.id,
    login: user.login,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s || typeof s.userId !== 'string') return null;
    if (new Date(s.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

// Роль и ФИО подтягиваются из актуальной записи пользователя.
export function syncSessionUser(session: Session, user: User): Session {
  const next: Session = {
    ...session,
    login: user.login,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  return next;
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

// ---------- Дни рождения ----------

export interface BirthdayInfo {
  user: User;
  label: string; // «15.10 — сегодня!»
  inDays: number;
  isToday: boolean;
}

export function birthdaysSoon(users: User[], days = 3, now: Date = new Date()): BirthdayInfo[] {
  const out: BirthdayInfo[] = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const u of users) {
    if (!u.birthday) continue;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(u.birthday);
    if (!m) continue;
    const mm = parseInt(m[2], 10);
    const dd = parseInt(m[3], 10);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) continue;
    let next = new Date(now.getFullYear(), mm - 1, dd);
    // 29 февраля в невисокосный год — 1 марта
    if (next.getMonth() !== mm - 1 || next.getDate() !== dd) next = new Date(now.getFullYear(), mm, 0);
    if (next.getTime() < today.getTime()) {
      next = new Date(now.getFullYear() + 1, next.getMonth(), next.getDate());
    }
    const diffDays = Math.round((next.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays < 0 || diffDays > days) continue;
    const dLabel = `${String(dd).padStart(2, '0')}.${String(mm).padStart(2, '0')}`;
    const label =
      diffDays === 0
        ? `${dLabel} — сегодня!`
        : diffDays === 1
          ? `${dLabel} — завтра!`
          : `${dLabel} — через ${diffDays} дн.`;
    out.push({ user: u, label, inDays: diffDays, isToday: diffDays === 0 });
  }
  out.sort((a, b) => a.inDays - b.inDays);
  return out;
}
