// ===== 📞 Связь — звонок и чат (P2P WebRTC) =====
import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { deflateToString, inflateFromString } from '../data/pakoShim';
import { fullName, loadUsers } from '../data/auth';
import type { User } from '../data/auth';
import ScannerModal from '../components/ScannerModal';
import { Btn, Card, cx } from '../ui';

type Mode = 'none' | 'inviter' | 'acceptor' | 'p2p';
type CallStatus = 'setup' | 'local' | 'connecting' | 'connected' | 'failed';

const ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
  // Публичный TURN: без него звонок не соединяется между разными сетями
  // (домашний Wi-Fi ↔ мобильный интернет), когда STUN не пробивает NAT.
  {
    urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443'],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];
const ICE_TIMEOUT_MS = 8000;

// Компактный код: deflate + base64 с префиксом. Обычный SDP (1.5–3 КБ) в
// QR-код не помещается (лимит ~2.9 КБ), сжатый — 500–900 Б. Старые текстовые
// коды без префикса тоже читаются — совместимость сохранена.
const QR_PREFIX = 'PRMZ1:';

function encodeDesc(desc: RTCSessionDescription): string {
  return QR_PREFIX + deflateToString(JSON.stringify({ t: desc.type, s: desc.sdp }));
}

function decodeDesc(code: string): RTCSessionDescriptionInit | null {
  try {
    const raw = code.trim();
    let json: unknown;
    if (raw.startsWith(QR_PREFIX)) {
      json = JSON.parse(inflateFromString(raw.slice(QR_PREFIX.length)));
    } else {
      json = JSON.parse(decodeURIComponent(atob(raw)));
    }
    const obj = json as { t?: unknown; s?: unknown };
    if (
      obj &&
      typeof obj === 'object' &&
      (obj.t === 'offer' || obj.t === 'answer') &&
      typeof obj.s === 'string'
    ) {
      return { type: obj.t, sdp: obj.s };
    }
    return null;
  } catch {
    return null;
  }
}

// Ждём ICE-кандидаты: либо полный сбор (complete), либо «тишина» 1.2 с после
// последнего кандидата при наличии и локальных, и внешних (srflx/relay).
// Раньше ждали всего 4 с — на телефоне код уходил почти без кандидатов и
// соединение висело в «настройке» навсегда.
function waitIce(pc: RTCPeerConnection, ms = ICE_TIMEOUT_MS): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let lastCandidateAt = 0;
    let hasLocal = false;
    let hasReflexive = false;
    let quiet: number | null = null;
    const done = () => {
      cleanup();
      resolve();
    };
    const timer = setTimeout(done, ms);
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    const checkQuiet = () => {
      if (hasLocal && hasReflexive && Date.now() - lastCandidateAt >= 1200) done();
      else quiet = window.setTimeout(checkQuiet, 300);
    };
    const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
      const c = ev.candidate;
      if (!c) return;
      lastCandidateAt = Date.now();
      const typ = c.type || /typ (host|srflx|relay|prflx)/.exec(c.candidate || '')?.[1] || '';
      if (typ === 'srflx' || typ === 'relay') hasReflexive = true;
      else hasLocal = true;
      if (quiet === null) quiet = window.setTimeout(checkQuiet, 300);
    };
    const cleanup = () => {
      clearTimeout(timer);
      if (quiet !== null) clearTimeout(quiet);
      pc.removeEventListener('icegatheringstatechange', onChange);
      pc.removeEventListener('icecandidate', onCandidate);
    };
    pc.addEventListener('icegatheringstatechange', onChange);
    pc.addEventListener('icecandidate', onCandidate);
  });
}

interface ChatMsg {
  id: number;
  text: string;
  self: boolean;
  time: string;
}

let chatIdSeq = 1;

export default function CallsScreen({
  currentUserId,
  toast,
}: {
  currentUserId: string;
  toast: (t: string) => void;
}) {
  const [mode, setMode] = useState<Mode>('none');
  const [status, setStatus] = useState<CallStatus>('setup');
  const [contacts, setContacts] = useState<User[]>([]);
  const [partner, setPartner] = useState('');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const chatChannelRef = useRef<RTCDataChannel | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const [inviteCode, setInviteCode] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [incomingInvite, setIncomingInvite] = useState('');
  const [incomingAnswer, setIncomingAnswer] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [scanTarget, setScanTarget] = useState<'invite' | 'answer'>('invite');

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setContacts(loadUsers().filter((u) => u.id !== currentUserId));
  }, [currentUserId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMsgs]);

  // ---------- Медиа ----------

  const ensureMedia = useCallback(async (): Promise<MediaStream> => {
    if (localStreamRef.current) return localStreamRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Камера недоступна на этом устройстве. Откройте приложение по HTTPS.');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        audio: {
          sampleRate: { ideal: 48000 },
          channelCount: { ideal: 2 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      localStreamRef.current = stream;
      return stream;
    } catch {
      throw new Error('Нет доступа к камере или микрофону. Проверьте разрешения браузера.');
    }
  }, []);

  const stopMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, []);

  const applyCallQuality = (pc: RTCPeerConnection) => {
    try {
      const video = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (video) {
        const params = video.getParameters();
        if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
        params.encodings[0].maxBitrate = 3_500_000;
        void video.setParameters(params);
      }
      const audio = pc.getSenders().find((s) => s.track?.kind === 'audio');
      if (audio) {
        const params = audio.getParameters();
        if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
        params.encodings[0].maxBitrate = 128_000;
        void audio.setParameters(params);
      }
      // contentHint задаётся на дорожке при добавлении в соединение
    } catch {
      /* качество не применилось — не критично */
    }
  };

  const createPeer = useCallback(
    async (stream: MediaStream, initiator: boolean): Promise<RTCPeerConnection> => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      for (const track of stream.getTracks()) {
        if (track.kind === 'video') track.contentHint = 'motion';
        pc.addTrack(track, stream);
      }
      pc.ontrack = (ev) => {
        const [remote] = ev.streams;
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remote || null;
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setStatus('connected');
          applyCallQuality(pc);
          toast('Соединение установлено');
        }
        if (pc.connectionState === 'failed') {
          setStatus('failed');
          toast('Соединение не установлено — попробуйте свежие коды');
        }
        if (pc.connectionState === 'disconnected') setStatus('connecting');
      };
      // Канал чата создаёт ТОЛЬКО инициатор; принимающий привязывается через
      // ondatachannel. Раньше канал создавали оба — каналы не стыковались и
      // чат не открывался.
      if (initiator) {
        const channel = pc.createDataChannel('chat');
        bindChannel(channel);
      } else {
        pc.ondatachannel = (ev) => bindChannel(ev.channel);
      }
      return pc;
    },
    [toast]
  );

  const bindChannel = (channel: RTCDataChannel) => {
    chatChannelRef.current = channel;
    channel.onopen = () => setChatMsgs((m) => [...m, { id: chatIdSeq++, text: 'Соединение чата установлено', self: false, time: nowTime() }]);
    channel.onmessage = (ev) => {
      try {
        const o: unknown = JSON.parse(String(ev.data));
        const t = (o as { t?: unknown }).t;
        if (typeof t === 'string' && t) {
          setChatMsgs((m) => [...m, { id: chatIdSeq++, text: t, self: false, time: nowTime() }]);
        }
      } catch {
        /* мусор в канале — игнорируем */
      }
    };
  };

  const resetCall = useCallback(() => {
    try {
      chatChannelRef.current?.close();
    } catch {
      /* уже закрыт */
    }
    try {
      pcRef.current?.close();
    } catch {
      /* уже закрыт */
    }
    chatChannelRef.current = null;
    pcRef.current = null;
    stopMedia();
    setMode('none');
    setStatus('setup');
    setMicOn(true);
    setCamOn(true);
    setInviteCode('');
    setAnswerCode('');
    setIncomingInvite('');
    setIncomingAnswer('');
  }, [stopMedia]);

  useEffect(() => () => resetCall(), [resetCall]);

  // ---------- Действия ----------

  const startLocal = async () => {
    try {
      const stream = await ensureMedia();
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setStatus('local');
      toast('Камера включена');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Камера недоступна');
    }
  };

  const createInvite = async () => {
    try {
      const stream = await ensureMedia();
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setStatus('connecting');
      const pc = await createPeer(stream, true);
      pcRef.current = pc;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitIce(pc);
      if (!pc.localDescription) throw new Error('no local desc');
      setInviteCode(encodeDesc(pc.localDescription));
      setMode('inviter');
    } catch (e) {
      setStatus('setup');
      toast(e instanceof Error ? e.message : 'Не удалось создать звонок');
    }
  };

  const attachAnswer = async (codeArg?: string) => {
    try {
      const desc = decodeDesc(codeArg ?? incomingAnswer);
      if (!desc) {
        throw new Error('QR не распознан — это не код-ответ. Отсканируйте QR, который показывает партнёр после вашего приглашения.');
      }
      if (desc.type !== 'answer' || !pcRef.current) {
        throw new Error('Код-ответ не подошёл — он должен быть ответом именно на ваш код приглашения.');
      }
      await pcRef.current.setRemoteDescription(desc);
      setIncomingAnswer('');
      setStatus('connecting');
      setMode('p2p');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Код-ответ не подошёл');
    }
  };

  const acceptInvite = async (codeArg?: string) => {
    try {
      const desc = decodeDesc(codeArg ?? incomingInvite);
      if (!desc || desc.type !== 'offer') {
        throw new Error('QR не распознан — это не код приглашения. Отсканируйте QR из «📣 Создать звонок» партнёра.');
      }
      const stream = await ensureMedia();
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      const pc = await createPeer(stream, false);
      pcRef.current = pc;
      await pc.setRemoteDescription(desc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIce(pc);
      if (!pc.localDescription) throw new Error('no local desc');
      setAnswerCode(encodeDesc(pc.localDescription));
      setIncomingInvite('');
      setStatus('connecting');
      setMode('p2p');
    } catch (e) {
      setStatus('setup');
      toast(e instanceof Error ? e.message : 'Не удалось подключиться');
    }
  };

  const sendChat = () => {
    const t = chatInput.trim();
    if (!t) return;
    const ch = chatChannelRef.current;
    if (!ch || ch.readyState !== 'open') {
      toast('Чат подключится после установления связи');
      return;
    }
    ch.send(JSON.stringify({ t }));
    setChatMsgs((m) => [...m, { id: chatIdSeq++, text: t, self: true, time: nowTime() }]);
    setChatInput('');
  };

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micOn;
    stream.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
    toast(next ? 'Микрофон включен' : 'Микрофон выключен');
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !camOn;
    stream.getVideoTracks().forEach((t) => (t.enabled = next));
    setCamOn(next);
    toast(next ? 'Камера включена' : '🚫 Камера выключена');
  };

  const endCall = () => {
    resetCall();
    toast('Звонок завершён');
  };

  const copyCode = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} скопирован`);
    } catch {
      toast('Не удалось скопировать — выделите вручную');
    }
  };

  const statusLine =
    status === 'connected'
      ? '● прямая связь · HD'
      : status === 'local'
        ? '● локальная камера'
        : status === 'connecting'
          ? '… настройка…'
          : status === 'failed'
            ? '✕ соединение не удалось'
            : 'не подключён';

  const inCall = mode === 'inviter' || mode === 'acceptor' || mode === 'p2p';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-[18px] font-extrabold text-gray-100">📞 Связь — звонок и чат</div>
        <div
          className={cx(
            'text-[12px] font-bold',
            status === 'connected' ? 'text-emerald-400' : status === 'failed' ? 'text-rose-400' : 'text-gray-500'
          )}
        >
          {statusLine}
        </div>
      </div>

      {/* Видео */}
      <div className="relative aspect-video overflow-hidden rounded-2xl border border-gray-800 bg-black">
        <video ref={remoteVideoRef} autoPlay playsInline className="h-full w-full object-cover" />
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className={cx(
            'absolute object-cover transition-all',
            status === 'connected' ? 'bottom-2 right-2 h-28 w-20 rounded-xl border border-gray-700' : 'h-full w-full'
          )}
          style={{ transform: 'scaleX(-1)' }}
        />
        {status === 'setup' && !inCall && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-gray-500">
            <span className="text-[30px]" aria-hidden>
              📹
            </span>
            <span className="text-[13px]">Включите камеру или создайте звонок</span>
          </div>
        )}
        {inCall && !camOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-gray-500">
            <span className="text-[30px]" aria-hidden>
              🚫
            </span>
            <span className="text-[13px]">Камера выключена</span>
          </div>
        )}
        {partner && (
          <div className="absolute left-2 top-2 rounded-lg bg-black/60 px-2 py-1 text-[12px] font-bold text-gray-200">
            {partner}
          </div>
        )}
      </div>

      {/* Управление звонком */}
      {inCall && (
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={toggleMute}
            className={cx(
              'flex h-14 w-14 items-center justify-center rounded-full text-[22px]',
              micOn ? 'bg-gray-800 text-gray-100' : 'bg-amber-500 text-gray-950'
            )}
            aria-label="Микрофон"
          >
            {micOn ? '🎤' : '🔇'}
          </button>
          <button
            type="button"
            onClick={toggleCamera}
            className={cx(
              'flex h-14 w-14 items-center justify-center rounded-full text-[22px]',
              camOn ? 'bg-gray-800 text-gray-100' : 'bg-amber-500 text-gray-950'
            )}
            aria-label="Камера"
          >
            {camOn ? '📹' : '🚫'}
          </button>
          <button
            type="button"
            onClick={endCall}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-[22px] text-white"
            aria-label="Завершить"
          >
            📞
          </button>
        </div>
      )}

      {/* Режим none */}
      {mode === 'none' && (
        <Card className="space-y-2">
          <Btn variant="primary" className="w-full" onClick={() => void startLocal()}>
            🎥 Включить камеру
          </Btn>
          <Btn variant="default" className="w-full" onClick={() => void createInvite()}>
            📣 Создать звонок
          </Btn>
          <div className="pt-1 text-[12px] font-bold text-gray-400">📥 Присоединиться по коду приглашения</div>
          <textarea
            className="field-input h-20 font-mono text-[11px]"
            placeholder="Вставьте код приглашения — или отсканируйте QR камерой"
            value={incomingInvite}
            onChange={(e) => setIncomingInvite(e.target.value)}
          />
          <Btn
            variant="default"
            className="w-full"
            onClick={() => {
              setScanTarget('invite');
              setScanOpen(true);
            }}
          >
            📷 Отсканировать QR приглашения
          </Btn>
          <Btn
            variant="default"
            className="w-full"
            disabled={!incomingInvite.trim()}
            onClick={() => void acceptInvite()}
          >
            📥 Подключиться к коду
          </Btn>
        </Card>
      )}

      {/* Коды инициатора */}
      {mode === 'inviter' && (
        <Card className="space-y-2">
          <div className="text-[14px] font-bold text-gray-200">Код приглашения готов</div>
          <textarea
            readOnly
            className="field-input h-24 font-mono text-[11px]"
            value={inviteCode}
            onClick={(e) => (e.target as HTMLTextAreaElement).select()}
          />
          <Btn variant="default" className="w-full" onClick={() => void copyCode(inviteCode, 'Код приглашения')}>
            📋 Копировать код приглашения
          </Btn>
          <div className="flex flex-col items-center gap-1.5 rounded-xl bg-white p-3">
            <QRCodeSVG value={inviteCode} size={280} marginSize={2} level="L" bgColor="#ffffff" fgColor="#111827" />
            <div className="text-center text-[11px] font-semibold text-gray-700">
              QR приглашения — партнёр в «📞 Звонки» жмёт «📷 Отсканировать QR приглашения»
            </div>
          </div>
          <Btn
            variant="default"
            className="w-full"
            onClick={() => {
              setScanTarget('answer');
              setScanOpen(true);
            }}
          >
            📷 Сосканировать код-ответ партнёра
          </Btn>
          <textarea
            className="field-input h-16 font-mono text-[11px]"
            placeholder="Вставьте код-ответ партнёра"
            value={incomingAnswer}
            onChange={(e) => setIncomingAnswer(e.target.value)}
          />
          <Btn variant="primary" className="w-full" disabled={!incomingAnswer.trim()} onClick={() => void attachAnswer()}>
            🔗 Подключить
          </Btn>
        </Card>
      )}

      {/* Код-ответ для принимающего (показываем, пока соединение не установлено) */}
      {answerCode && status !== 'connected' && (
        <Card className="space-y-2">
          <div className="text-[14px] font-bold text-gray-200">Код-ответ готов</div>
          <textarea
            readOnly
            className="field-input h-24 font-mono text-[11px]"
            value={answerCode}
            onClick={(e) => (e.target as HTMLTextAreaElement).select()}
          />
          <Btn variant="default" className="w-full" onClick={() => void copyCode(answerCode, 'Код-ответ')}>
            📋 Копировать код-ответ
          </Btn>
          <div className="flex flex-col items-center gap-1.5 rounded-xl bg-white p-3">
            <QRCodeSVG value={answerCode} size={280} marginSize={2} level="L" bgColor="#ffffff" fgColor="#111827" />
            <div className="text-center text-[11px] font-semibold text-gray-700">
              QR код-ответа — инициатор жмёт «📷 Сосканировать код-ответ партнёра»
            </div>
          </div>
        </Card>
      )}

      {/* Контакты */}
      {mode === 'none' && contacts.length > 0 && (
        <Card>
          <div className="mb-2 text-[14px] font-bold text-gray-200">👥 Сотрудники</div>
          <div className="space-y-2">
            {contacts.map((u) => (
              <div key={u.id} className="flex items-center gap-2 rounded-xl border border-gray-800 bg-gray-950 p-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-[13px] font-bold text-white">
                  {initials(u)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-bold text-gray-100">{fullName(u)}</div>
                  <div className="truncate text-[11px] text-gray-500">
                    @{u.login} · {new Date(u.createdAt).toLocaleDateString('ru-RU')}
                  </div>
                </div>
                <Btn
                  variant="default"
                  className="!px-2.5 !py-1.5 text-[12px]"
                  onClick={() => {
                    setPartner(fullName(u));
                    void createInvite();
                  }}
                >
                  📞
                </Btn>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Чат */}
      {(inCall || status === 'connected') && (
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-[14px] font-bold text-gray-200">💬 Чат</div>
            <div className={cx('text-[11px] font-bold', chatChannelRef.current?.readyState === 'open' ? 'text-emerald-400' : 'text-gray-500')}>
              {chatChannelRef.current?.readyState === 'open' ? 'онлайн' : 'ожидание соединения'}
            </div>
          </div>
          <div className="h-40 space-y-1.5 overflow-y-auto rounded-xl border border-gray-800 bg-gray-950 p-2">
            {chatMsgs.length === 0 && <div className="text-center text-[12px] text-gray-600">Сообщений пока нет</div>}
            {chatMsgs.map((m) => (
              <div key={m.id} className={cx('flex', m.self ? 'justify-end' : 'justify-start')}>
                <div
                  className={cx(
                    'max-w-[80%] rounded-xl px-2.5 py-1.5 text-[13px]',
                    m.self ? 'bg-indigo-600 text-white' : 'bg-gray-800 text-gray-100'
                  )}
                >
                  {m.text}
                  <div className="mt-0.5 text-right text-[9px] opacity-60">{m.time}</div>
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <div className="flex gap-2">
            <input
              className="field-input flex-1"
              placeholder="Сообщение…"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') sendChat();
              }}
            />
            <Btn variant="primary" className="!px-4" onClick={sendChat}>
              ➤
            </Btn>
          </div>
        </Card>
      )}

      {/* Как это работает */}
      <Card>
        <div className="mb-1.5 text-[14px] font-bold text-gray-200">ℹ️ Как это работает</div>
        <ol className="list-decimal space-y-1 pl-4 text-[12px] leading-relaxed text-gray-400">
          <li>Один жмёт «📣 Создать звонок» и показывает QR приглашения.</li>
          <li>Второй в «📞 Звонки» жмёт «📷 Отсканировать QR приглашения», наводит камеру — и показывает QR код-ответа.</li>
          <li>Первый жмёт «📷 Сосканировать код-ответ партнёра» — связь установлена: видео, звук, чат.</li>
        </ol>
        <p className="mt-2 text-[12px] text-gray-500">
          В одной сети работает даже без интернета; между разными сетями помогает STUN/TURN.
          Видео до 1080p/30, звук 48 кГц с подавлением шума. Если соединение не прошло —
          создайте звонок заново: QR-коды одноразовые.
        </p>
      </Card>
      <div className="pb-2" />
      <ScannerModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onScan={(text) => {
          setScanOpen(false);
          if (scanTarget === 'invite') {
            setIncomingInvite(text);
            void acceptInvite(text);
          } else {
            setIncomingAnswer(text);
            void attachAnswer(text);
          }
        }}
      />
    </div>
  );
}

function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function initials(u: User): string {
  const a = (u.firstName || ' ').trim().charAt(0).toUpperCase();
  const b = (u.lastName || ' ').trim().charAt(0).toUpperCase();
  return `${a}${b}` || '?';
}
