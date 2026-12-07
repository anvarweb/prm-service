// ===== Хранилище: пользователи, сессии, данные, посты =====
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { hashPassword, verifyPassword } from './password.js';
import { HttpError } from './http.js';

export type Role = 'admin' | 'brigadier' | 'agent' | 'reception';
const ROLES: Role[] = ['admin', 'brigadier', 'agent', 'reception'];
const SELF_ROLES: Role[] = ['agent', 'brigadier', 'reception'];

export const SESSION_TTL_DAYS = 30;

export interface UserRow {
  id: string;
  firstName: string;
  lastName: string;
  login: string;
  role: Role;
  createdAt: string;
  birthday?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  return randomBytes(12).toString('hex');
}

interface RawUser {
  id: string;
  first_name: string;
  last_name: string;
  login: string;
  role: string;
  created_at: string;
  birthday: string | null;
}

function toUser(r: RawUser): UserRow {
  return {
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    login: r.login,
    role: r.role as Role,
    createdAt: r.created_at,
    birthday: r.birthday ?? undefined,
  };
}

// ---------- Регистрация / вход ----------

export async function register(
  db: DatabaseSync,
  input: { firstName: string; lastName: string; login: string; password: string; role?: string; birthday?: string }
): Promise<UserRow> {
  const firstName = (input.firstName || '').trim();
  const lastName = (input.lastName || '').trim();
  const login = (input.login || '').trim();
  const password = input.password || '';
  if (!firstName || !lastName) throw new HttpError(400, 'Имя и фамилия обязательны');
  if (login.length < 3) throw new HttpError(400, 'Логин — минимум 3 символа');
  if (password.length < 6) throw new HttpError(400, 'Пароль — минимум 6 символов');

  const count = db.prepare('select count(*) as c from users').get() as { c: number };
  const isFirst = count.c === 0;

  let role: Role;
  if (isFirst) {
    role = 'admin'; // первый на пустом сервере — администратор
  } else {
    const requested = (input.role || 'agent') as Role;
    if (!SELF_ROLES.includes(requested)) {
      throw new HttpError(400, 'Самостоятельно доступна роль: agent, brigadier или reception');
    }
    role = requested;
  }

  const existing = db.prepare('select id from users where login = ? collate nocase').get(login);
  if (existing) throw new HttpError(400, 'Такой логин уже занят');

  const id = newId();
  const hash = await hashPassword(password);
  try {
    db.prepare(
      'insert into users (id, first_name, last_name, login, password_hash, role, created_at, birthday) values (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, firstName, lastName, login, hash, role, nowIso(), input.birthday || null);
  } catch (e) {
    // частичный уникальный индекс бригадира
    if (role === 'brigadier') throw new HttpError(400, 'Бригадир один — второй не создаётся');
    throw new HttpError(400, e instanceof Error ? e.message : 'Не удалось создать пользователя');
  }
  return getUserOr404(db, id);
}

export async function login(
  db: DatabaseSync,
  loginName: string,
  password: string
): Promise<{ user: UserRow; token: string; expires: Date }> {
  const row = db
    .prepare('select * from users where login = ? collate nocase')
    .get((loginName || '').trim()) as (RawUser & { password_hash: string }) | undefined;
  if (!row) throw new HttpError(401, 'Неверный логин или пароль');
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) throw new HttpError(401, 'Неверный логин или пароль');
  return createSession(db, toUser(row));
}

// ---------- Сессии ----------

export function createSession(db: DatabaseSync, user: UserRow): { user: UserRow; token: string; expires: Date } {
  const token = randomBytes(32).toString('base64url');
  const created = new Date();
  const expires = new Date(created.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  db.prepare('insert into sessions (token, user_id, created_at, expires_at) values (?, ?, ?, ?)').run(
    token,
    user.id,
    created.toISOString(),
    expires.toISOString()
  );
  return { user, token, expires };
}

export function userByToken(db: DatabaseSync, token: string | null): UserRow | null {
  if (!token) return null;
  const row = db
    .prepare(
      `select u.* from sessions s join users u on u.id = s.user_id
       where s.token = ? and s.expires_at > ?`
    )
    .get(token, nowIso()) as RawUser | undefined;
  return row ? toUser(row) : null;
}

export function deleteSession(db: DatabaseSync, token: string | null): void {
  if (!token) return;
  db.prepare('delete from sessions where token = ?').run(token);
}

export function getUserOr404(db: DatabaseSync, id: string): UserRow {
  const row = db.prepare('select * from users where id = ?').get(id) as RawUser | undefined;
  if (!row) throw new HttpError(404, 'Пользователь не найден');
  return toUser(row);
}

// ---------- Пользователи (админ) ----------

export function listUsers(db: DatabaseSync): UserRow[] {
  const rows = db.prepare('select * from users order by created_at').all() as unknown as RawUser[];
  return rows.map(toUser);
}

export function setUserRole(db: DatabaseSync, userId: string, role: string): UserRow {
  if (!ROLES.includes(role as Role)) throw new HttpError(400, 'Неизвестная роль');
  const target = getUserOr404(db, userId);
  if (target.role === 'admin' && role !== 'admin') {
    const admins = db.prepare("select count(*) as c from users where role = 'admin'").get() as { c: number };
    if (admins.c <= 1) throw new HttpError(400, 'Нельзя понизить единственного администратора');
  }
  if (role === 'brigadier' && target.role !== 'brigadier') {
    const brigadiers = db.prepare("select count(*) as c from users where role = 'brigadier'").get() as { c: number };
    if (brigadiers.c > 0) throw new HttpError(400, 'Бригадир один — второй не создаётся');
  }
  db.prepare('update users set role = ? where id = ?').run(role, userId);
  return getUserOr404(db, userId);
}

// ---------- Данные пользователя ----------

export function getUserData(db: DatabaseSync, userId: string): { payload: string; revision: number; updatedAt: string } {
  const row = db.prepare('select payload, revision, updated_at from user_data where user_id = ?').get(userId) as
    | { payload: string; revision: number; updated_at: string }
    | undefined;
  if (!row) return { payload: '', revision: 0, updatedAt: '' };
  return { payload: row.payload, revision: row.revision, updatedAt: row.updated_at };
}

export function putUserData(
  db: DatabaseSync,
  userId: string,
  payload: string,
  baseRevision: number | null
): { revision: number; updatedAt: string } {
  if (payload.length > 8 * 1024 * 1024) throw new HttpError(413, 'Слишком большой объём данных');
  const current = db.prepare('select revision from user_data where user_id = ?').get(userId) as
    | { revision: number }
    | undefined;
  if (baseRevision !== null && current && current.revision !== baseRevision) {
    throw new HttpError(409, 'Данные на сервере новее — сначала загрузите их (конфликт версий)');
  }
  const updatedAt = nowIso();
  if (current) {
    db.prepare('update user_data set payload = ?, revision = revision + 1, updated_at = ? where user_id = ?').run(
      payload,
      updatedAt,
      userId
    );
  } else {
    db.prepare('insert into user_data (user_id, payload, revision, updated_at) values (?, ?, 1, ?)').run(
      userId,
      payload,
      updatedAt
    );
  }
  const row = db.prepare('select revision, updated_at from user_data where user_id = ?').get(userId) as {
    revision: number;
    updated_at: string;
  };
  return { revision: row.revision, updatedAt: row.updated_at };
}

// ---------- Посты ----------

export interface PostRow {
  id: number;
  userId: string;
  userName: string;
  post: 'info' | 'arrival' | 'departure';
  fromAt: string;
  toAt?: string;
}

function toPost(r: { id: number; user_id: string; user_name: string; post: string; from_at: string; to_at: string | null }): PostRow {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    post: r.post as PostRow['post'],
    fromAt: r.from_at,
    toAt: r.to_at ?? undefined,
  };
}

export function postsToday(db: DatabaseSync): { entries: PostRow[]; onDuty: PostRow[] } {
  const rows = db
    .prepare("select * from post_log where date(from_at) = date('now','localtime') order by from_at desc")
    .all() as Array<{ id: number; user_id: string; user_name: string; post: string; from_at: string; to_at: string | null }>;
  const entries = rows.map(toPost);
  return { entries, onDuty: entries.filter((e) => !e.toAt) };
}

interface RawPostRow {
  id: number;
  user_id: string;
  user_name: string;
  post: string;
  from_at: string;
  to_at: string | null;
}

export function setPost(db: DatabaseSync, user: UserRow, post: string): { entry: PostRow; onDuty: PostRow[] } {
  if (!['info', 'arrival', 'departure'].includes(post)) throw new HttpError(400, 'Неизвестный пост');
  const open = db
    .prepare('select * from post_log where user_id = ? and to_at is null order by from_at desc limit 1')
    .get(user.id) as RawPostRow | undefined;
  if (open && open.post === post) {
    const { onDuty } = postsToday(db);
    const entry = db.prepare('select * from post_log where id = ?').get(open.id) as unknown as RawPostRow;
    return { entry: toPost(entry), onDuty };
  }
  db.prepare('update post_log set to_at = ? where user_id = ? and to_at is null').run(nowIso(), user.id);
  db.prepare('insert into post_log (user_id, user_name, post, from_at) values (?, ?, ?, ?)').run(
    user.id,
    `${user.lastName} ${user.firstName}`.trim(),
    post,
    nowIso()
  );
  const entryRow = db
    .prepare('select * from post_log where user_id = ? and to_at is null')
    .get(user.id) as unknown as RawPostRow;
  const { onDuty } = postsToday(db);
  return { entry: toPost(entryRow), onDuty };
}

export function closePost(db: DatabaseSync, user: UserRow): PostRow | null {
  db.prepare('update post_log set to_at = ? where user_id = ? and to_at is null').run(nowIso(), user.id);
  return null;
}
