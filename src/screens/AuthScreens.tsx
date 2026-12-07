// ===== Экраны входа: первый запуск, вход/регистрация, выбор поста =====
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AuthError, ROLE_LABELS, SELF_REGISTER_ROLES, adminCreateUser, authenticate, createSession, registerUser } from '../data/auth';
import type { Role, Session } from '../data/auth';
import { POST_ICONS, POST_LABELS, POST_ORDER } from '../data/posts';
import type { Post } from '../data/posts';
import { Btn, Field } from '../ui';

function AuthFooter() {
  return (
    <div className="pt-2 text-center text-[12px] text-gray-500">
      Разработчик: Anvar Hudaybergenov © 2026
    </div>
  );
}

function Shell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle: string }) {
  return (
    <div className="auth-shell flex min-h-screen items-center justify-center p-4 pb-10">
      <div className="w-full min-w-0 max-w-md">
        <div className="mb-4 text-center">
          <img src="images/prm-logo.png" alt="PRM ASSISTANCE" className="mx-auto mb-3 h-14 rounded-xl" />
          <h1 className="text-[22px] font-extrabold text-gray-100">{title}</h1>
          <p className="mt-1 text-[13px] text-gray-400">{subtitle}</p>
        </div>
        <div className="auth-card p-5">{children}</div>
        <AuthFooter />
      </div>
    </div>
  );
}

// ---------- Первый запуск: создание администратора ----------

export function FirstRunScreen({ onCreated }: { onCreated: (session: Session) => void }) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    if (password !== password2) {
      setError('Пароли не совпадают');
      return;
    }
    setBusy(true);
    try {
      const users = await adminCreateUser([], {
        firstName,
        lastName,
        login,
        password,
        role: 'admin',
      });
      const admin = users[users.length - 1];
      onCreated(createSession(admin));
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Не удалось создать администратора');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="PRM Service" subtitle="Центр обеспечения мобильности пассажиров">
      <div className="mb-4">
        <div className="text-[17px] font-bold text-gray-100">Первый запуск</div>
        <p className="mt-1 text-[13px] text-gray-400">
          Создайте администратора — он заведёт сотрудников, роли и тарифы.
        </p>
      </div>
      <div className="space-y-3">
        <Field label="Имя">
          <input className="field-input" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
        </Field>
        <Field label="Фамилия">
          <input className="field-input" value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </Field>
        <Field label="Логин" hint="Минимум 3 символа">
          <input
            className="field-input"
            value={login}
            autoCapitalize="none"
            onChange={(e) => setLogin(e.target.value)}
          />
        </Field>
        <Field label="Пароль" hint="Минимум 6 символов">
          <input
            type="password"
            className="field-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label="Пароль ещё раз">
          <input
            type="password"
            className="field-input"
            value={password2}
            onChange={(e) => setPassword2(e.target.value)}
          />
        </Field>
        <div className="notice-box p-3">
          <div className="text-[13px] font-bold text-emerald-300">🔒 Защита доступа</div>
          <p className="mt-1 text-[12px] leading-snug text-emerald-100/80">
            Пароль известен только вам — в приложении он не хранится.
          </p>
        </div>
        {error && <div className="text-[13px] font-semibold text-rose-400">{error}</div>}
        <button className="primary-btn" onClick={() => void submit()} disabled={busy}>
          {busy ? 'Создаём…' : 'Создать администратора'}
        </button>
      </div>
    </Shell>
  );
}

// ---------- Вход / регистрация ----------

export function AuthScreen({ onAuth }: { onAuth: (session: Session) => void }) {
  const [tab, setTab] = useState<'login' | 'register'>('login');

  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [rFirst, setRFirst] = useState('');
  const [rLast, setRLast] = useState('');
  const [rRole, setRRole] = useState<Role>('agent');
  const [rBirthday, setRBirthday] = useState('');
  const [rLogin, setRLogin] = useState('');
  const [rPassword, setRPassword] = useState('');

  const doLogin = async () => {
    setError('');
    setBusy(true);
    try {
      const user = await authenticate(login, password);
      onAuth(createSession(user));
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  };

  const doRegister = async () => {
    setError('');
    setBusy(true);
    try {
      const user = await registerUser({
        firstName: rFirst,
        lastName: rLast,
        login: rLogin,
        password: rPassword,
        role: rRole,
        birthday: rBirthday || undefined,
      });
      onAuth(createSession(user));
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Не удалось зарегистрироваться');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="PRM Service" subtitle="Калькулятор рейсов · Центр обеспечения мобильности пассажиров">
      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => {
            setTab('login');
            setError('');
          }}
          className={'flex-1 rounded-xl px-3 py-2.5 text-[15px] font-bold ' + (tab === 'login' ? 'tab-active' : 'chip-idle')}
        >
          Вход
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('register');
            setError('');
          }}
          className={'flex-1 rounded-xl px-3 py-2.5 text-[15px] font-bold ' + (tab === 'register' ? 'tab-active' : 'chip-idle')}
        >
          Регистрация
        </button>
      </div>

      {tab === 'login' ? (
        <div className="space-y-3">
          <Field label="Логин">
            <input
              className="field-input"
              value={login}
              autoCapitalize="none"
              onChange={(e) => setLogin(e.target.value)}
            />
          </Field>
          <Field label="Пароль">
            <input
              type="password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void doLogin();
              }}
            />
          </Field>
          {error && <div className="text-[13px] font-semibold text-rose-400">{error}</div>}
          <button className="primary-btn" onClick={() => void doLogin()} disabled={busy}>
            {busy ? 'Входим…' : 'Войти'}
          </button>
          <p className="text-center text-[12px] text-gray-500">
            Забыли пароль? Обратитесь к администратору — он сменит его в разделе «Люди».
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <Field label="Имя">
              <input className="field-input" value={rFirst} onChange={(e) => setRFirst(e.target.value)} />
            </Field>
            <Field label="Фамилия">
              <input className="field-input" value={rLast} onChange={(e) => setRLast(e.target.value)} />
            </Field>
          </div>
          <Field label="Роль">
            <div className="grid grid-cols-3 gap-2">
              {SELF_REGISTER_ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRRole(r)}
                  className={'rounded-xl px-2 py-2.5 text-[13px] font-bold ' + (rRole === r ? 'chip-active' : 'chip-idle')}
                >
                  {ROLE_LABELS[r]}
                </button>
              ))}
            </div>
          </Field>
          {rRole === 'brigadier' && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] font-semibold text-amber-300">
              ⚠️ Бригадир в смене один — второй не зарегистрируется.
            </div>
          )}
          <Field label="Дата рождения" hint="Нужна для поздравлений в смене">
            <input type="date" className="field-input" value={rBirthday} onChange={(e) => setRBirthday(e.target.value)} />
          </Field>
          <Field label="Логин">
            <input
              className="field-input"
              value={rLogin}
              autoCapitalize="none"
              onChange={(e) => setRLogin(e.target.value)}
            />
          </Field>
          <Field label="Пароль" hint="Минимум 6 символов">
            <input
              type="password"
              className="field-input"
              value={rPassword}
              onChange={(e) => setRPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void doRegister();
              }}
            />
          </Field>
          {error && <div className="text-[13px] font-semibold text-rose-400">{error}</div>}
          <button className="primary-btn" onClick={() => void doRegister()} disabled={busy}>
            {busy ? 'Создаём…' : 'Создать'}
          </button>
        </div>
      )}
    </Shell>
  );
}

// ---------- Выбор поста (ресепшен и бригадир) ----------

export function PostPickerScreen({
  userName,
  onPick,
  onLogout,
}: {
  userName: string;
  onPick: (post: Post) => void;
  onLogout: () => void;
}) {
  return (
    <Shell title="Где вы сегодня?" subtitle={`${userName} · выберите свой пост на эту смену`}>
      <div className="space-y-3">
        {POST_ORDER.map((p) => (
          <button key={p} type="button" onClick={() => onPick(p)} className="post-choice flex w-full items-center gap-3 rounded-2xl p-4 text-left">
            <span className="text-[26px]" aria-hidden>
              {POST_ICONS[p]}
            </span>
            <span className="text-[16px] font-bold text-gray-100">{POST_LABELS[p]}</span>
          </button>
        ))}
        <p className="pt-1 text-center text-[12px] text-gray-500">
          Пост можно сменить в течение дня — плашка сверху. Все переключения записываются в журнал.
        </p>
        <Btn variant="ghost" className="w-full" onClick={onLogout}>
          Выйти из аккаунта
        </Btn>
      </div>
    </Shell>
  );
}
