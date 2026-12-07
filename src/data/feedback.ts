// ===== Сообщения создателю от всех пользователей =====
// Хранятся в общем ключе localStorage; на одном устройстве создатель видит
// сообщения всех пользователей. Между устройствами доставка появится вместе
// с сервером (этап 2).

import { generateId } from './store';

export interface FeedbackMessage {
  id: string;
  userId: string;
  userName: string;
  text: string;
  sentAt: string;
  read?: boolean;
}

const KEY = 'prm_feedback_v1';

export function loadFeedback(): FeedbackMessage[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is FeedbackMessage => !!m && typeof (m as FeedbackMessage).id === 'string'
    );
  } catch {
    return [];
  }
}

export function saveFeedback(items: FeedbackMessage[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* квота */
  }
}

export function pushFeedback(userId: string, userName: string, text: string): FeedbackMessage[] {
  const msg: FeedbackMessage = {
    id: generateId(),
    userId,
    userName,
    text,
    sentAt: new Date().toISOString(),
  };
  const next = [msg, ...loadFeedback()];
  saveFeedback(next);
  return next;
}

export function markAllRead(): FeedbackMessage[] {
  const next = loadFeedback().map((m) => ({ ...m, read: true }));
  saveFeedback(next);
  return next;
}

export function clearFeedback(): void {
  saveFeedback([]);
}
