// ===== Окно входящего поверх всех экранов =====
import { POST_ICONS, POST_LABELS } from '../data/posts';
import type { InboundItem } from '../data/inbox';

export default function InboundOverlay({
  item,
  onLater,
  onFix,
}: {
  item: InboundItem;
  onLater: () => void;
  onFix: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 p-3">
      <div className="w-full max-w-lg rounded-2xl border border-indigo-500/60 bg-gray-900 p-4 shadow-2xl">
        <div className="mb-1 flex items-center gap-2">
          <span className="text-[20px]" aria-hidden>
            {item.kind === 'act' ? '📄' : '👤'}
          </span>
          <span className="text-[16px] font-bold text-gray-100">{item.title}</span>
        </div>
        <div className="mb-2 text-[11px] text-gray-500">
          {new Date(item.sentAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })} · от{' '}
          {item.fromName || 'агента'}
          {item.post ? ` · ${POST_ICONS[item.post]} ${POST_LABELS[item.post]}` : ''}
        </div>
        <pre className="whitespace-pre-wrap rounded-xl border border-gray-800 bg-gray-950 p-3 text-[13px] leading-relaxed text-gray-200">
          {item.text}
        </pre>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onLater}
            className="flex-1 rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-[15px] font-bold text-gray-200 active:scale-[.975]"
          >
            Позже
          </button>
          <button
            type="button"
            onClick={onFix}
            className="flex-1 rounded-xl bg-indigo-600 px-4 py-3 text-[15px] font-bold text-white active:scale-[.975]"
          >
            ✅ Зафиксировать
          </button>
        </div>
      </div>
    </div>
  );
}
