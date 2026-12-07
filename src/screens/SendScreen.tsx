// ===== 📤 Передать на ресепшен =====
import { useState } from 'react';
import { companionSeqsOf } from '../data/store';
import type { AppData, ActPassenger } from '../data/store';
import { buildPassengerInfoText } from '../data/inbox';
import { peer } from '../data/peer';
import type { PeerStatus } from '../data/peer';
import { useEffect } from 'react';
import PostChannel from '../components/PostChannel';
import { Btn, Card, cx } from '../ui';

interface SendCard {
  key: string;
  fullName: string;
  seq: string;
  companions: string[];
  remark: string;
  flightNumber: string;
  routeInfo: string;
}

function cardsFromData(data: AppData): SendCard[] {
  const lastAct = data.acts[0];
  if (lastAct && lastAct.passengers.length > 0) {
    return lastAct.passengers.map((p: ActPassenger, i) => ({
      key: `act-${lastAct.id}-${i}`,
      fullName: p.fullName,
      seq: p.seq || '',
      companions: companionSeqsOf(p),
      remark: p.remark || '',
      flightNumber: lastAct.flightNumber,
      routeInfo: lastAct.direction,
    }));
  }
  return data.flightBlocks.slice(0, 10).map((f) => ({
    key: `flight-${f.id}`,
    fullName: f.passengerName || '',
    seq: f.boardingSeq || '',
    companions: [],
    remark: f.categoryCode,
    flightNumber: f.flightNumber,
    routeInfo: f.routeInfo || '',
  }));
}

export default function SendScreen({ data, userName, toast }: { data: AppData; userName: string; toast: (t: string) => void }) {
  const [status, setStatus] = useState<PeerStatus>(peer.getStatus());
  const [sentKey, setSentKey] = useState<string | null>(null);
  useEffect(() => peer.onStatus(setStatus), []);

  const cards = cardsFromData(data);

  const send = (c: SendCard) => {
    if (status !== 'open') {
      toast('Канал не открыт — сначала соединитесь');
      return;
    }
    const text = buildPassengerInfoText({
      fullName: c.fullName,
      flightNumber: c.flightNumber,
      routeInfo: c.routeInfo,
      boardingSeq: c.seq,
      companionSeqs: c.companions,
      remark: c.remark,
    });
    const ok = peer.send({
      kind: 'info',
      title: `Пассажир ${c.fullName || '(ФИО не указано)'}`,
      text,
    });
    if (ok) {
      setSentKey(c.key);
      toast('Инфо передано девушке на ресепшен');
    } else {
      toast('Канал не открыт — сначала соединитесь');
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <div className="text-[18px] font-extrabold text-gray-100">📤 Передать на ресепшен</div>
        <p className="mt-0.5 text-[12px] leading-relaxed text-gray-400">
          Уходит только информация: ФИО, рейс, направление, талон, ремарка. Акт остаётся у агента.
        </p>
      </div>

      <PostChannel role="sender" />

      <div className="space-y-2">
        <div className="text-[14px] font-bold text-gray-200">Пассажиры</div>
        {cards.length === 0 && (
          <Card className="text-[13px] text-gray-500">Пока нет пассажиров — добавьте рейс или сохраните акт</Card>
        )}
        {cards.map((c) => (
          <Card key={c.key} className={cx(sentKey === c.key && 'border-emerald-500/50')}>
            <div className="text-[15px] font-bold text-gray-100">{c.fullName || '(ФИО не указано)'}</div>
            <div className="mt-0.5 text-[13px] text-gray-300">
              Рейс: {c.flightNumber || '—'} · Направление: {c.routeInfo || '—'}
            </div>
            <div className="text-[13px] text-gray-300">
              Талон: {c.seq || '—'} · Ремарка: {c.remark || '—'}
            </div>
            {c.companions.length > 0 && (
              <div className="mt-0.5 text-[12px] font-semibold text-amber-300">
                СПР: {c.companions.join(', ')} · Вместе с пассажиром едет сопровождающих: {c.companions.length}
              </div>
            )}
            <Btn
              variant={sentKey === c.key ? 'default' : 'primary'}
              className="mt-2 w-full"
              disabled={status !== 'open'}
              onClick={() => send(c)}
            >
              {sentKey === c.key ? '✅ Передано — передать снова' : '📤 Передать инфо на ресепшен'}
            </Btn>
          </Card>
        ))}
      </div>

      <p className="pb-2 text-center text-[11px] text-gray-600">Подключаетесь как: {userName}</p>
    </div>
  );
}
