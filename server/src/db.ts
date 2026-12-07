// ===== База данных (node:sqlite) =====
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
create table if not exists users (
  id text primary key,
  first_name text not null,
  last_name text not null,
  login text not null,
  password_hash text not null,
  role text not null check (role in ('admin','brigadier','agent','reception')),
  created_at text not null,
  birthday text
);
create unique index if not exists users_login_idx on users (login collate nocase);
create unique index if not exists users_single_brigadier_idx on users (role) where role = 'brigadier';

create table if not exists sessions (
  token text primary key,
  user_id text not null references users(id) on delete cascade,
  created_at text not null,
  expires_at text not null
);
create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists user_data (
  user_id text primary key references users(id) on delete cascade,
  payload text not null,
  revision integer not null default 0,
  updated_at text not null
);

create table if not exists post_log (
  id integer primary key autoincrement,
  user_id text not null references users(id) on delete cascade,
  user_name text not null,
  post text not null check (post in ('info','arrival','departure')),
  from_at text not null,
  to_at text
);
create index if not exists post_log_from_idx on post_log (from_at);
`;

export function openDb(file: string): DatabaseSync {
  if (file !== ':memory:') {
    try {
      mkdirSync(dirname(file), { recursive: true });
    } catch {
      /* каталог уже есть */
    }
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  try {
    db.exec('PRAGMA journal_mode = WAL;');
  } catch {
    /* WAL не поддерживается для этого файла */
  }
  db.exec(SCHEMA);
  return db;
}
