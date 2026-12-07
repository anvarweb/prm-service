// ===== Общие UI-примитивы =====
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useState } from 'react';
import type { ReactNode } from 'react';

export function cx(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('rounded-2xl border border-gray-800 bg-gray-900 p-3', className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, icon }: { children: ReactNode; icon?: string }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-[15px] font-bold text-gray-300">
      {icon && <span aria-hidden>{icon}</span>}
      <span>{children}</span>
    </div>
  );
}

export function Btn({
  children,
  onClick,
  variant = 'default',
  disabled,
  className,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'primary' | 'danger' | 'ghost' | 'amber';
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
}) {
  const variants: Record<string, string> = {
    default: 'bg-gray-800 text-gray-100 border border-gray-700',
    primary: 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30',
    danger: 'bg-rose-600 text-white shadow-lg shadow-rose-600/30',
    amber: 'bg-amber-500 text-gray-950 shadow-lg shadow-amber-500/25',
    ghost: 'bg-transparent text-gray-400',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'rounded-xl px-4 py-2 text-[14px] font-bold transition active:scale-[.975] disabled:opacity-50',
        variants[variant],
        className
      )}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label?: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      {label && <span className="mb-1 block text-[13px] font-semibold text-gray-400">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-[12px] text-gray-500">{hint}</span>}
    </label>
  );
}

export function Seg<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ value: T; label: string }>;
  value: T | null;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cx('flex gap-2', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-xl border px-3 py-2 text-[14px] font-bold transition active:scale-[.975]',
            value === o.value ? 'chip-active' : 'chip-idle'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Сегмент с повторным нажатием = снять выбор
export function SegNullable<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ value: T; label: string }>;
  value: T | null;
  onChange: (v: T | null) => void;
  className?: string;
}) {
  return (
    <div className={cx('flex gap-2', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(value === o.value ? null : o.value)}
          className={cx(
            'flex-1 rounded-xl border px-3 py-2 text-[14px] font-bold transition active:scale-[.975]',
            value === o.value ? 'chip-active' : 'chip-idle'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-[15px] font-semibold text-gray-200"
    >
      <span>{label}</span>
      <span
        className={cx(
          'relative h-6 w-11 rounded-full transition',
          checked ? 'bg-emerald-500' : 'bg-gray-700'
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all',
            checked ? 'left-[22px]' : 'left-0.5'
          )}
        />
      </span>
    </button>
  );
}

export function Modal({
  children,
  onClose,
  title,
}: {
  children: ReactNode;
  onClose?: () => void;
  title?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center">
      <div className="w-full max-w-lg rounded-2xl border border-gray-800 bg-gray-900 p-4 shadow-2xl">
        {(title || onClose) && (
          <div className="mb-3 flex items-center justify-between">
            <div className="text-[17px] font-bold text-gray-100">{title}</div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-2 py-1 text-gray-500 hover:text-gray-200"
                aria-label="Закрыть"
              >
                ✕
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/50 p-6 text-center text-[14px] text-gray-500">
      {text}
    </div>
  );
}

// Форма ввода месячной ставки (модалка «💵 Введите ставку в рублях»)
export function RateForm({ onSave }: { onSave: (rate: number) => void }) {
  const [value, setValue] = useState('');
  return (
    <div className="space-y-3">
      <input
        type="number"
        inputMode="numeric"
        className="field-input text-center text-[20px] font-bold"
        placeholder="69795"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button
        type="button"
        className="primary-btn"
        disabled={!(Number(value) > 0)}
        onClick={() => onSave(Math.round(Number(value)))}
      >
        Сохранить ставку
      </button>
    </div>
  );
}
