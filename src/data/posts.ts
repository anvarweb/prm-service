// ===== Посты ресепшена и журнал =====
import { generateId, todayStr } from './store';

export type Post = 'info' | 'arrival' | 'departure';
export const POST_ORDER: Post[] = ['info', 'arrival', 'departure'];
export const POST_LABELS: Record<Post, string> = {
  info: 'Инфо / регистрация',
  arrival: 'Приёмка (прилёт)',
  departure: 'Вылет',
};
export const POST_ICONS: Record<Post, string> = { info: 'ℹ️', arrival: '🛬', departure: '🛫' };

export interface PostEntry {
  id: string;
  userId: string;
  userName: string;
  post: Post;
  from: string; // ISO
  to?: string; // ISO
}

const LOG_KEY = 'prm_posts_log_v1';

export function loadPostLog(): PostEntry[] {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is PostEntry =>
        !!e &&
        typeof (e as PostEntry).id === 'string' &&
        typeof (e as PostEntry).userId === 'string'
    );
  } catch {
    return [];
  }
}

export function savePostLog(log: PostEntry[]): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(log));
  } catch {
    /* квота */
  }
}

function hm(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Повторный выбор того же поста ничего не меняет; иначе — закрыть открытую запись и открыть новую.
export function setPost(userId: string, userName: string, post: Post, log: PostEntry[]): PostEntry[] {
  const open = log.find((e) => e.userId === userId && !e.to);
  if (open && open.post === post) return log;
  const now = new Date().toISOString();
  const closed = log.map((e) =>
    e.id === (open?.id ?? '') ? { ...e, to: now } : e
  );
  const entry: PostEntry = { id: generateId(), userId, userName, post, from: now };
  return [entry, ...closed];
}

export function closePost(userId: string, log: PostEntry[]): PostEntry[] {
  const now = new Date().toISOString();
  return log.map((e) => (e.userId === userId && !e.to ? { ...e, to: now } : e));
}

// Журнал за сегодня, свежие сверху. Открытая запись — «09:15–…».
export function todayPostLog(log: PostEntry[], now: Date = new Date()): PostEntry[] {
  const today = todayStr(now);
  return log
    .filter((e) => todayStr(new Date(e.from)) === today)
    .sort((a, b) => new Date(b.from).getTime() - new Date(a.from).getTime());
}

export function postLogLine(e: PostEntry): string {
  const from = hm(e.from);
  const to = e.to ? hm(e.to) : '…';
  return `${from}–${to} · ${POST_LABELS[e.post]} · ${e.userName}`;
}

// Кто сейчас на постах: userId → entry
export function currentPostsByUser(log: PostEntry[]): Record<string, PostEntry> {
  const map: Record<string, PostEntry> = {};
  for (const e of log) {
    if (!e.to) map[e.userId] = e;
  }
  return map;
}

// Текущий пост пользователя (если открыт).
export function currentPostOf(userId: string, log: PostEntry[]): Post | null {
  const open = log.find((e) => e.userId === userId && !e.to);
  return open ? open.post : null;
}
