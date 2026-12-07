// ===== Справка: ставка, ключ AirLabs (у всех), сообщение создателю, о расчёте =====
import { useState } from 'react';
import { formatMoney, HOURS_PER_MONTH } from '../data/prices';
import type { AppData } from '../data/store';
import { pushFeedback, loadFeedback } from '../data/feedback';
import { CREATOR_NAME } from '../data/auth';
import { validateAirlabsKey } from '../data/flightLookup';
import { Btn, Card, Toggle } from '../ui';

// ---------- Ключ AirLabs: у всех пользователей; принятый ключ скрывает ввод ----------

function ApiKeyBlock({
  data,
  onChangeKey,
  toast,
}: {
  data: AppData;
  onChangeKey: (key: string) => void;
  toast: (t: string) => void;
}) {
  const savedKey = (data.settings.airlabsKey || '').trim();
  const hasKey = savedKey.length > 0;
  const [mode, setMode] = useState<'hidden' | 'edit'>('hidden');
  const [input, setInput] = useState('');
  const [checking, setChecking] = useState(false);

  const checkAndSave = async () => {
    const key = input.trim();
    if (!key || checking) return;
    setChecking(true);
    const ok = await validateAirlabsKey(key);
    setChecking(false);
    if (ok) {
      onChangeKey(key);
      setInput('');
      setMode('hidden');
      toast('Ключ принят');
    } else {
      toast('Ключ не принят — проверьте ключ или соединение');
    }
  };

  return (
    <Card className="space-y-2">
      <div className="text-[14px] font-bold text-gray-100">🔑 Ключ AirLabs (номер борта по рейсу)</div>
      {hasKey && mode === 'hidden' ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-emerald-300">✅ Ключ принят</span>
          <Btn variant="default" className="!px-2.5 !py-1 text-[12px]" onClick={() => setMode('edit')}>
            Заменить
          </Btn>
        </div>
      ) : (
        <>
          <input
            className="field-input font-mono"
            placeholder="AirLabs API key"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={() => {
              setTimeout(() => {
                const el = document.activeElement as HTMLInputElement | null;
                const v = el?.value || input;
                if (v.trim().length > 10) void checkAndSavePasted(v);
              }, 50);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void checkAndSave();
            }}
          />
          <div className="flex gap-2">
            <Btn
              variant="primary"
              className="flex-1"
              disabled={!input.trim() || checking}
              onClick={() => void checkAndSave()}
            >
              {checking ? '⏳ Проверяем…' : hasKey ? 'Проверить и заменить' : 'Проверить и сохранить'}
            </Btn>
            {hasKey && (
              <Btn variant="ghost" onClick={() => setMode('hidden')}>
                Отмена
              </Btn>
            )}
          </div>
        </>
      )}
    </Card>
  );

  async function checkAndSavePasted(value: string) {
    setChecking(true);
    const ok = await validateAirlabsKey(value.trim());
    setChecking(false);
    if (ok) {
      onChangeKey(value.trim());
      setInput('');
      setMode('hidden');
      toast('Ключ принят');
    } else {
      setInput(value.trim());
      toast('Ключ не принят — проверьте ключ или соединение');
    }
  }
}

// ---------- Сообщение создателю ----------

function FeedbackBlock({ userId, userName, toast }: { userId: string; userName: string; toast: (t: string) => void }) {
  const [text, setText] = useState('');
  const send = () => {
    const t = text.trim();
    if (!t) return;
    pushFeedback(userId, userName, t);
    setText('');
    toast(`Сообщение отправлено: ${CREATOR_NAME}`);
  };
  const myCount = loadFeedback().filter((m) => m.userId === userId).length;
  return (
    <Card className="space-y-2">
      <div className="text-[14px] font-bold text-gray-100">✉️ Сообщение создателю</div>
      <p className="text-[11px] leading-snug text-gray-500">
        Письмо {CREATOR_NAME} — автору приложения. Идеи, ошибки, пожелания.
      </p>
      <textarea
        className="field-input min-h-16"
        placeholder="Ваше сообщение…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Btn variant="primary" className="w-full" disabled={!text.trim()} onClick={send}>
        Отправить{myCount > 0 ? ` · отправлено: ${myCount}` : ''}
      </Btn>
    </Card>
  );
}

export default function ReferenceScreen({
  data,
  onChangeRate,
  onChangeShowPassengerName,
  onChangeKey,
  userId,
  userName,
  toast,
}: {
  data: AppData;
  onChangeRate: (rate: number) => void;
  onChangeShowPassengerName: (v: boolean) => void;
  onChangeKey: (key: string) => void;
  userId: string;
  userName: string;
  toast: (t: string) => void;
}) {
  const rate = data.settings.salaryRate;
  return (
    <div className="space-y-2">
      {/* Ставка */}
      <Card>
        <div className="mb-1.5 text-[14px] font-bold text-gray-100">💵 Месячная ставка</div>
        <input
          type="number"
          className="field-input"
          value={rate > 0 ? rate : ''}
          placeholder="Например, 69795"
          onChange={(e) => onChangeRate(Math.max(0, Math.round(Number(e.target.value) || 0)))}
        />
        <div className="mt-1 text-[11px] text-gray-500">
          Часовая: {formatMoney(rate / HOURS_PER_MONTH)} ₽
        </div>
      </Card>

      {/* Ключ AirLabs — у всех */}
      <ApiKeyBlock data={data} onChangeKey={onChangeKey} toast={toast} />

      {/* Поле ФИО */}
      <Card>
        <div className="mb-1.5 text-[14px] font-bold text-gray-100">📎 Поле ФИО пассажира</div>
        <Toggle
          checked={data.settings.showPassengerName}
          onChange={onChangeShowPassengerName}
          label="Показывать поле ФИО в форме рейса"
        />
      </Card>

      {/* О расчёте */}
      <Card>
        <div className="mb-1 text-[14px] font-bold text-gray-100">📖 О расчёте</div>
        <p className="text-[12px] leading-relaxed text-gray-300">
          Стоимость рейса = <b>ставка / 165 × коэффициент</b> (таблица норм времени: ВВЛ/МВЛ,
          телетрап/амбулифт, категория 1–4). Временные: <b>минуты / 60 × цена часа</b>.
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-gray-300">
          Отказ = 100% тарифа. Пункт 2 акта (борт) заполняется сам по номеру рейса; 🔎 — ручной
          поиск.
        </p>
      </Card>

      {/* Сообщение создателю */}
      <FeedbackBlock userId={userId} userName={userName} toast={toast} />

      {/* Дисклеймеры */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] font-semibold leading-relaxed text-amber-300">
        ⚠️ Суммы примерные в связи с формулой расчёта. Приложение не является официальным
        документом.
      </div>
      <Card>
        <p className="text-[11px] leading-relaxed text-gray-400">
          Приложение для внутреннего использования. Расчёты предварительные, разработчик не несёт
          ответственности за расхождения с фактическими выплатами. Окончательные суммы — по
          официальным документам работодателя.
        </p>
      </Card>
    </div>
  );
}
