// ===== Входящее на пост (от агентов через внутренний канал) =====
import { generateId, todayStr } from './store';
import type { Post } from './posts';
import type { PeerMessage } from './peer';

export type InboundKind = 'info' | 'act';

export interface InboundItem {
  id: string;
  kind: InboundKind;
  title: string;
  text: string;
  payload?: string;
  fromUserId: string;
  fromName: string;
  post?: Post | null;
  sentAt: string;
  fixedAt?: string;
  fixedBy?: string;
  fixedPost?: Post | null;
}

const INBOX_KEY = 'prm_inbox_v1';

export function loadInbox(): InboundItem[] {
  try {
    const raw = localStorage.getItem(INBOX_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i): i is InboundItem => !!i && typeof (i as InboundItem).id === 'string'
    );
  } catch {
    return [];
  }
}

export function saveInbox(items: InboundItem[]): void {
  try {
    localStorage.setItem(INBOX_KEY, JSON.stringify(items));
  } catch {
    /* квота */
  }
}

// Не дублировать по id.
export function pushInbound(items: InboundItem[], item: InboundItem): InboundItem[] {
  if (items.some((i) => i.id === item.id)) return items;
  return [item, ...items];
}

export function pendingInbound(items: InboundItem[]): InboundItem[] {
  return items.filter((i) => !i.fixedAt);
}

// Если уже зафиксировано — не перезаписывать.
export function fixInbound(id: string, fixedBy: string, fixedPost: Post | null): InboundItem[] {
  const items = loadInbox();
  const next = items.map((i) =>
    i.id === id && !i.fixedAt
      ? { ...i, fixedAt: new Date().toISOString(), fixedBy, fixedPost }
      : i
  );
  saveInbox(next);
  return next;
}

// За сутки, свежие сверху.
export function inboxForDate(items: InboundItem[], now: Date = new Date()): InboundItem[] {
  const today = todayStr(now);
  return items
    .filter((i) => todayStr(new Date(i.sentAt)) === today)
    .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
}

// Выжимка по пассажиру — ровно этот формат уходит на ресепшен.
export interface PassengerInfoInput {
  fullName?: string;
  flightNumber?: string;
  routeInfo?: string;
  boardingSeq?: string;
  companionSeqs?: string[];
  remark?: string;
}

export function buildPassengerInfoText(p: PassengerInfoInput): string {
  const lines: string[] = [];
  lines.push(`ФИО: ${p.fullName || '—'}`);
  lines.push(`Рейс: ${p.flightNumber || '—'}`);
  lines.push(`Направление: ${p.routeInfo || '—'}`);
  lines.push(`Посадочный талон: ${p.boardingSeq || '—'}`);
  const companions = (p.companionSeqs || []).filter(Boolean);
  if (companions.length === 1) {
    lines.push(`Талон сопровождающего (СПР): ${companions[0]}`);
  } else if (companions.length > 1) {
    lines.push(`Талонов сопровождающих (СПР): ${companions.join(', ')}`);
  }
  lines.push(`Ремарка: ${p.remark || '—'}`);
  return lines.join('\n');
}

// PeerMessage → InboundItem; для 'text' — null.
export function inboundFromPeer(m: PeerMessage): InboundItem | null {
  if (m.kind === 'text') return null;
  const kind: InboundKind = m.kind === 'act' ? 'act' : 'info';
  return {
    id: m.id || generateId(),
    kind,
    title: m.title || (kind === 'act' ? 'Акт обслуживания' : 'Инфо по пассажиру'),
    text: m.text || '',
    payload: m.payload,
    fromUserId: m.fromUserId || '',
    fromName: m.fromName || '',
    post: m.post ?? null,
    sentAt: m.sentAt || new Date().toISOString(),
  };
}

// Пробное входящее для проверки окна/звука.
export function generateDemoInbound(currentUserName: string): InboundItem {
  return {
    id: `demo-${generateId()}`,
    kind: 'info',
    title: 'Пассажир Тестовый Пассажир',
    text: buildPassengerInfoText({
      fullName: 'Тестовый Пассажир',
      flightNumber: 'SU 1234',
      routeInfo: 'Ташкент → Москва',
      boardingSeq: '118',
      companionSeqs: [],
      remark: 'WCHR',
    }),
    fromUserId: 'demo',
    fromName: currentUserName,
    post: null,
    sentAt: new Date().toISOString(),
  };
}

// ---------- Уведомления и внимание ----------

export async function ensureNotifyPermission(): Promise<void> {
  try {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  } catch {
    /* без уведомлений */
  }
}

// Системное уведомление — только когда вкладка не видна и разрешение выдано.
export function notifyInbound(item: InboundItem): void {
  try {
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible') return;
    const body = (item.text || '').slice(0, 160);
    new Notification(item.title || 'PRM Service', { body });
  } catch {
    /* без уведомлений */
  }
}

// Три пика 880 Гц + вибрация.
export function alertAttention(): void {
  try {
    if (navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 250]);
  } catch {
    /* без вибрации */
  }
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const beep = (delay: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.18;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const t0 = ctx.currentTime + delay;
      osc.start(t0);
      osc.stop(t0 + 0.22);
    };
    beep(0);
    beep(0.3);
    beep(0.6);
    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 1200);
  } catch {
    /* без звука */
  }
}
