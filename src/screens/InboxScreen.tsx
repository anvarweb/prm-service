// ===== 🔔 Приём на посту =====
import { useState } from 'react';
import { generateDemoInbound, inboxForDate, loadInbox, pushInbound, saveInbox } from '../data/inbox';
import type { InboundItem } from '../data/inbox';
import { POST_ICONS, POST_LABELS } from '../data/posts';
import type { Post } from '../data/posts';
import PostChannel from '../components/PostChannel';
import { Btn, Card, cx } from '../ui';

function ItemCard({
  item,
  onFix,
}: {
  item: InboundItem;
  onFix: (id: string) => void;
}) {
  return (
    <Card className={cx(item.fixedAt ? 'opacity-75' : '')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-bold text-gray-100">
          {item.kind === 'act' ? '📄 Акт' : '👤 Инфо по пассажиру'} · {item.title}
        </span>
        <span className="shrink-0 text-[11px] text-gray-500">
          {new Date(item.sentAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
      {item.text && (
        <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-gray-800 bg-gray-950 p-2.5 text-[12px] leading-relaxed text-gray-200">
          {item.text}
        </pre>
      )}
      <div className="mt-1.5 text-[11px] text-gray-500">
        от {item.fromName || 'агента'}
        {item.post ? ` · ${POST_ICONS[item.post]} ${POST_LABELS[item.post]}` : ''}
      </div>
      {item.fixedAt ? (
        <div className="mt-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold text-emerald-300">
          ✅ Зафиксировано: {item.fixedBy || '—'}
          {item.fixedPost ? ` · ${POST_LABELS[item.fixedPost]}` : ''} ·{' '}
          {new Date(item.fixedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
        </div>
      ) : (
        <Btn variant="primary" className="mt-2 w-full" onClick={() => onFix(item.id)}>
          ✅ Зафиксировать у себя
        </Btn>
      )}
    </Card>
  );
}

export default function InboxScreen({
  items,
  currentPost,
  onFix,
  userName,
  toast,
}: {
  items: InboundItem[];
  currentPost: Post | null;
  onFix: (id: string) => void;
  userName: string;
  toast: (t: string) => void;
}) {
  const [tab, setTab] = useState<'pending' | 'fixed'>('pending');
  const today = inboxForDate(items);
  const pending = today.filter((i) => !i.fixedAt);
  const fixed = today.filter((i) => i.fixedAt);
  const shown = tab === 'pending' ? pending : fixed;

  return (
    <div className="space-y-3">
      <div>
        <div className="text-[18px] font-extrabold text-gray-100">🔔 Приём на посту</div>
        <p className="mt-0.5 text-[12px] text-gray-400">
          Ваш пост: {currentPost ? `${POST_ICONS[currentPost]} ${POST_LABELS[currentPost]}` : 'не выбран'}
        </p>
      </div>

      <PostChannel role="receiver" />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={'flex-1 rounded-xl px-3 py-2.5 text-[13px] font-bold ' + (tab === 'pending' ? 'tab-active' : 'chip-idle')}
        >
          Не зафиксировано ({pending.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('fixed')}
          className={'flex-1 rounded-xl px-3 py-2.5 text-[13px] font-bold ' + (tab === 'fixed' ? 'tab-active' : 'chip-idle')}
        >
          Зафиксировано ({fixed.length})
        </button>
      </div>

      {shown.length === 0 ? (
        <Card className="text-center text-[13px] text-gray-500">
          {tab === 'pending' ? 'Входящих нет' : 'Зафиксированных нет'}
        </Card>
      ) : (
        <div className="space-y-2">
          {shown.map((i) => (
            <ItemCard key={i.id} item={i} onFix={onFix} />
          ))}
        </div>
      )}

      <Btn
        variant="default"
        className="w-full"
        onClick={() => {
          const demo = generateDemoInbound(userName);
          saveInbox(pushInbound(loadInbox(), demo));
          toast('Пробное инфо отправлено');
        }}
      >
        🔔 Прислать себе пробное инфо (проверить окно)
      </Btn>
      <div className="pb-2" />
    </div>
  );
}
