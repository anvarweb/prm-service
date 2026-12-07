// ===== 📡 Внутренний канал: код приглашения / код-ответ =====
import { useEffect, useState } from 'react';
import { peer } from '../data/peer';
import type { PeerStatus } from '../data/peer';
import { Btn, Card, cx } from '../ui';

export default function PostChannel({ role }: { role: 'sender' | 'receiver' }) {
  const [status, setStatus] = useState<PeerStatus>('idle');
  const [inviteCode, setInviteCode] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [incomingInvite, setIncomingInvite] = useState('');
  const [incomingAnswer, setIncomingAnswer] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => peer.onStatus(setStatus), []);

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${label} скопирован`);
      setTimeout(() => setNotice(''), 2500);
    } catch {
      setError('Не удалось скопировать — выделите код вручную');
    }
  };

  const createInvite = async () => {
    setError('');
    setAnswerCode('');
    try {
      const code = await peer.createInvite();
      setInviteCode(code);
      setNotice('Код приглашения готов — передайте его второй стороне');
    } catch {
      setError('Код приглашения не распознан — скопируйте его целиком');
    }
  };

  const acceptInvite = async () => {
    setError('');
    setInviteCode('');
    try {
      const code = await peer.acceptInvite(incomingInvite);
      setAnswerCode(code);
      setIncomingInvite('');
      setNotice('Код-ответ готов — отправьте его тому, кто передаёт');
    } catch {
      setError('Код приглашения не распознан — скопируйте его целиком');
    }
  };

  const acceptAnswer = async () => {
    setError('');
    try {
      await peer.acceptAnswer(incomingAnswer);
      setIncomingAnswer('');
      setNotice('Код-ответ принят — ждём соединения');
    } catch {
      setError('Код-ответ не подошёл');
    }
  };

  const statusLine =
    status === 'open'
      ? '● соединение открыто'
      : status === 'connecting'
        ? '… соединяемся'
        : 'не подключён';

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-[15px] font-bold text-gray-100">📡 Внутренний канал</div>
        <div
          className={cx(
            'text-[12px] font-bold',
            status === 'open' ? 'text-emerald-400' : status === 'connecting' ? 'text-amber-300' : 'text-gray-500'
          )}
        >
          {statusLine}
        </div>
      </div>
      <p className="text-[12px] leading-relaxed text-gray-400">
        {role === 'sender'
          ? 'Вы агент: создайте код приглашения и передайте его на ресепшен, затем вставьте код-ответ.'
          : 'Вы на посту: вставьте код приглашения от агента и отправьте ему код-ответ.'}
      </p>

      {role === 'sender' && (
        <div className="space-y-2">
          <div className="text-[13px] font-bold text-gray-300">1. Я передаю — создать код приглашения</div>
          <Btn variant="primary" className="w-full" onClick={() => void createInvite()}>
            📡 Создать код приглашения
          </Btn>
          {inviteCode && (
            <>
              <textarea
                readOnly
                className="field-input h-24 font-mono text-[11px]"
                value={inviteCode}
                onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              />
              <Btn variant="default" className="w-full" onClick={() => void copy(inviteCode, 'Код приглашения')}>
                📋 Скопировать код приглашения
              </Btn>
              <textarea
                className="field-input h-16 font-mono text-[11px]"
                placeholder="Вставьте код-ответ от девушки"
                value={incomingAnswer}
                onChange={(e) => setIncomingAnswer(e.target.value)}
              />
              <Btn variant="primary" className="w-full" disabled={!incomingAnswer.trim()} onClick={() => void acceptAnswer()}>
                🔗 Подключить код-ответ
              </Btn>
            </>
          )}
        </div>
      )}

      {role === 'receiver' && (
        <div className="space-y-2">
          <div className="text-[13px] font-bold text-gray-300">2. Я принимаю — получить код-ответ</div>
          <textarea
            className="field-input h-24 font-mono text-[11px]"
            placeholder="Вставьте код приглашения от агента"
            value={incomingInvite}
            onChange={(e) => setIncomingInvite(e.target.value)}
          />
          <Btn
            variant="primary"
            className="w-full"
            disabled={!incomingInvite.trim()}
            onClick={() => void acceptInvite()}
          >
            📥 Получить код-ответ
          </Btn>
          {answerCode && (
            <>
              <textarea
                readOnly
                className="field-input h-24 font-mono text-[11px]"
                value={answerCode}
                onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              />
              <Btn variant="default" className="w-full" onClick={() => void copy(answerCode, 'Код-ответ')}>
                📋 Скопировать код-ответ
              </Btn>
            </>
          )}
        </div>
      )}

      {notice && <div className="text-[12px] font-semibold text-emerald-300">{notice}</div>}
      {error && <div className="text-[12px] font-semibold text-rose-400">{error}</div>}

      {status === 'open' && (
        <Btn
          variant="default"
          className="w-full"
          onClick={() => {
            peer.close();
            setInviteCode('');
            setAnswerCode('');
            setNotice('');
          }}
        >
          ✂️ Завершить соединение
        </Btn>
      )}

      <p className="text-[11px] text-gray-500">
        Устройства в одной сети работают даже без интернета.
      </p>
    </Card>
  );
}
