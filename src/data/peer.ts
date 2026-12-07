// ===== Внутренний канал: WebRTC DataChannel, один на всё приложение =====
import { deflateToString, inflateFromString } from './pakoShim';
import { generateId } from './store';
import type { Post } from './posts';

export type PeerStatus = 'idle' | 'connecting' | 'open' | 'closed';

export interface PeerMessage {
  id?: string;
  kind: 'info' | 'act' | 'text';
  title?: string;
  text?: string;
  payload?: string;
  post?: Post | null;
  fromUserId?: string;
  fromName?: string;
  sentAt?: string;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];
const CHANNEL_LABEL = 'prm-service';
const ICE_TIMEOUT_MS = 4000;

// Код соединения: base64(encodeURIComponent(JSON({ t, s })))
export function encodeDesc(desc: RTCSessionDescription): string {
  return btoa(encodeURIComponent(JSON.stringify({ t: desc.type, s: desc.sdp })));
}

// Компактный код для QR: SDP сжимается deflate — обычный код слишком длинный
// и в QR-код не помещается (лимит ~2.9 КБ, сжатый SDP — 500–900 Б).
const QR_PREFIX = 'PRMZ1:';

export function encodeDescCompact(desc: RTCSessionDescription): string {
  return QR_PREFIX + deflateToString(JSON.stringify({ t: desc.type, s: desc.sdp }));
}

export function decodeDesc(code: string): RTCSessionDescriptionInit | null {
  try {
    const raw = code.trim();
    if (raw.startsWith(QR_PREFIX)) {
      const json = JSON.parse(inflateFromString(raw.slice(QR_PREFIX.length)));
      if (
        json &&
        typeof json === 'object' &&
        (json.t === 'offer' || json.t === 'answer') &&
        typeof json.s === 'string'
      ) {
        return { type: json.t, sdp: json.s };
      }
      return null;
    }
    const json = JSON.parse(decodeURIComponent(atob(raw)));
    if (
      json &&
      typeof json === 'object' &&
      (json.t === 'offer' || json.t === 'answer') &&
      typeof json.s === 'string'
    ) {
      return { type: json.t, sdp: json.s };
    }
    return null;
  } catch {
    return null;
  }
}

// Входящее сообщение: JSON с kind → типизированное; иначе — обычный текст.
export function decodePeerMessage(raw: string): PeerMessage {
  try {
    const o: unknown = JSON.parse(raw);
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      const obj = o as Record<string, unknown>;
      const kind =
        obj.kind === 'act' || obj.kind === 'info' || obj.kind === 'text'
          ? obj.kind
          : 'text';
      return {
        id: typeof obj.id === 'string' ? obj.id : undefined,
        kind,
        title: typeof obj.title === 'string' ? obj.title : undefined,
        text: typeof obj.text === 'string' ? obj.text : undefined,
        payload: typeof obj.payload === 'string' ? obj.payload : undefined,
        post: (obj.post === 'info' || obj.post === 'arrival' || obj.post === 'departure'
          ? obj.post
          : null) as Post | null,
        fromUserId: typeof obj.fromUserId === 'string' ? obj.fromUserId : undefined,
        fromName: typeof obj.fromName === 'string' ? obj.fromName : undefined,
        sentAt: typeof obj.sentAt === 'string' ? obj.sentAt : undefined,
      };
    }
  } catch {
    /* не JSON — обычный текст */
  }
  return { kind: 'text', text: raw };
}

function waitIce(pc: RTCPeerConnection, ms = ICE_TIMEOUT_MS): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      cleanup();
      resolve();
    };
    const timer = setTimeout(done, ms);
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    const cleanup = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onChange);
    };
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

type MessageCb = (m: PeerMessage) => void;
type StatusCb = (s: PeerStatus) => void;

export class PeerLink {
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private status: PeerStatus = 'idle';
  private userId = '';
  private userName = '';
  private msgSubs: MessageCb[] = [];
  private statusSubs: StatusCb[] = [];

  identify(userId: string, name: string): void {
    this.userId = userId;
    this.userName = name;
  }

  onMessage(cb: MessageCb): () => void {
    this.msgSubs.push(cb);
    return () => {
      this.msgSubs = this.msgSubs.filter((x) => x !== cb);
    };
  }

  onStatus(cb: StatusCb): () => void {
    this.statusSubs.push(cb);
    cb(this.status);
    return () => {
      this.statusSubs = this.statusSubs.filter((x) => x !== cb);
    };
  }

  private setStatus(s: PeerStatus): void {
    this.status = s;
    this.statusSubs.forEach((cb) => cb(s));
  }

  getStatus(): PeerStatus {
    return this.status;
  }

  private reset(): void {
    try {
      this.channel?.close();
    } catch {
      /* уже закрыт */
    }
    try {
      this.pc?.close();
    } catch {
      /* уже закрыт */
    }
    this.channel = null;
    this.pc = null;
    this.setStatus('idle');
  }

  private bindChannel(ch: RTCDataChannel): void {
    this.channel = ch;
    ch.onopen = () => this.setStatus('open');
    ch.onclose = () => this.setStatus('closed');
    ch.onerror = () => this.setStatus('closed');
    ch.onmessage = (ev) => {
      const raw = typeof ev.data === 'string' ? ev.data : '';
      if (!raw) return;
      const msg = decodePeerMessage(raw);
      this.msgSubs.forEach((cb) => cb(msg));
    };
  }

  private newPc(): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this.setStatus('open');
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        if (this.status !== 'idle') this.setStatus('closed');
      }
    };
    return pc;
  }

  // 1. Я передаю — создать код приглашения.
  async createInvite(): Promise<string> {
    this.reset();
    this.setStatus('connecting');
    const pc = this.newPc();
    this.pc = pc;
    const channel = pc.createDataChannel(CHANNEL_LABEL);
    this.bindChannel(channel);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc);
    if (!pc.localDescription) throw new Error('Не удалось создать код приглашения');
    return encodeDesc(pc.localDescription);
  }

  // 2. Я принимаю — получить код-ответ.
  async acceptInvite(code: string): Promise<string> {
    const desc = decodeDesc(code);
    if (!desc || desc.type !== 'offer') {
      throw new Error('Код приглашения не распознан — скопируйте его целиком');
    }
    this.reset();
    this.setStatus('connecting');
    const pc = this.newPc();
    this.pc = pc;
    pc.ondatachannel = (ev) => this.bindChannel(ev.channel);
    await pc.setRemoteDescription(desc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitIce(pc);
    if (!pc.localDescription) throw new Error('Не удалось создать код-ответ');
    return encodeDesc(pc.localDescription);
  }

  async acceptAnswer(code: string): Promise<void> {
    const desc = decodeDesc(code);
    if (!desc || desc.type !== 'answer') {
      throw new Error('Код-ответ не распознан — скопируйте его целиком');
    }
    if (!this.pc) {
      throw new Error('Сначала создайте код приглашения');
    }
    try {
      await this.pc.setRemoteDescription(desc);
    } catch {
      throw new Error('Код-ответ не подошёл');
    }
  }

  // Отправка: если канал open — добавить id/sentAt/отправителя и отправить JSON.
  send(message: PeerMessage): boolean {
    if (!this.channel || this.channel.readyState !== 'open') return false;
    const full: PeerMessage = {
      ...message,
      id: message.id || generateId(),
      sentAt: message.sentAt || new Date().toISOString(),
      fromUserId: message.fromUserId || this.userId,
      fromName: message.fromName || this.userName,
    };
    try {
      this.channel.send(JSON.stringify(full));
      return true;
    } catch {
      return false;
    }
  }

  close(): void {
    this.reset();
  }
}

// Канал один на всё приложение — singleton, живёт, пока открыто приложение.
export const peer = new PeerLink();
