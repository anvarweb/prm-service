// ===== Админ-панель: категории, задачи, сообщения, люди =====
import { useState } from 'react';
import { sortCategories } from '../data/prices';
import type { FixedTask, PassengerCategory, TimedTask } from '../data/prices';
import { generateId, todayStr } from '../data/store';
import type { AppData } from '../data/store';
import { AuthError, ROLE_LABELS, adminCreateUser, adminSetPassword, changeOwnPassword, changeRole, deleteUser, findUserByLogin, fullName, isCreatorLogin, legacyUserCountOf, loadUsers, validatePasswordFormat } from '../data/auth';
import type { Role, User } from '../data/auth';
import { POST_ICONS, POST_LABELS, postLogLine, todayPostLog } from '../data/posts';
import type { PostEntry } from '../data/posts';
import { clearFeedback, loadFeedback, markAllRead } from '../data/feedback';
import { Btn, Card, Field } from '../ui';

type AdminTab = 'cats' | 'fixed' | 'timed' | 'msgs' | 'people';

export default function AdminScreen({
  data,
  currentUserId,
  onDataChange,
  onUsersChanged,
  postLog,
}: {
  data: AppData;
  currentUserId: string;
  onDataChange: (data: AppData) => void;
  onUsersChanged: () => void;
  postLog: PostEntry[];
}) {
  const [tab, setTab] = useState<AdminTab>('cats');
  const users = loadUsers();
  const legacyCount = legacyUserCountOf(users);

  const tabs: Array<[AdminTab, string]> = [
    ['cats', '👤 Кат.'],
    ['fixed', '📋 Фикс.'],
    ['timed', '⏱ Врем.'],
    ['msgs', '✉️ Сообщ.'],
    ['people', '👥 Люди'],
  ];

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-center text-[13px] font-bold text-indigo-300">
        🔐 Панель администратора
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={'rounded-xl px-1 py-2.5 text-[12px] font-bold ' + (tab === id ? 'tab-active' : 'chip-idle')}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'cats' && <CategoriesTab data={data} onDataChange={onDataChange} />}
      {tab === 'fixed' && <FixedTasksTab data={data} onDataChange={onDataChange} />}
      {tab === 'timed' && <TimedTasksTab data={data} onDataChange={onDataChange} />}
      {tab === 'msgs' && <MessagesTab />}
      {tab === 'people' && (
        <PeopleTab
          users={users}
          currentUserId={currentUserId}
          legacyCount={legacyCount}
          postLog={postLog}
          onUsersChanged={onUsersChanged}
        />
      )}
    </div>
  );
}

// ---------- Категории ----------

function CategoriesTab({ data, onDataChange }: { data: AppData; onDataChange: (d: AppData) => void }) {
  const update = (id: number, patch: Partial<PassengerCategory>) =>
    onDataChange({
      ...data,
      settings: {
        ...data.settings,
        passengerCategories: data.settings.passengerCategories.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      },
    });

  return (
    <Card className="space-y-2">
      {sortCategories(data.settings.passengerCategories).map((c) => (
        <div key={c.id} className="flex items-center gap-2 rounded-xl border border-gray-800 bg-gray-950 p-2">
          <input
            className="field-input !w-24 uppercase"
            value={c.code}
            onChange={(e) => update(c.id, { code: e.target.value.toUpperCase() })}
          />
          <input className="field-input flex-1" value={c.name} onChange={(e) => update(c.id, { name: e.target.value })} />
          <select
            className="field-input !w-20 !py-1.5"
            value={c.category}
            onChange={(e) => update(c.id, { category: Number(e.target.value) })}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <Btn
            variant="default"
            className="!px-2.5 !py-1.5 text-[12px]"
            onClick={() => {
              if (!window.confirm(`Удалить категорию ${c.code}?`)) return;
              onDataChange({
                ...data,
                settings: {
                  ...data.settings,
                  passengerCategories: data.settings.passengerCategories.filter((x) => x.id !== c.id),
                },
              });
            }}
          >
            🗑
          </Btn>
        </div>
      ))}
      <Btn
        variant="primary"
        className="w-full"
        onClick={() => {
          const maxId = Math.max(0, ...data.settings.passengerCategories.map((c) => c.id));
          onDataChange({
            ...data,
            settings: {
              ...data.settings,
              passengerCategories: [
                ...data.settings.passengerCategories,
                { id: maxId + 1, code: 'NEW', name: 'Новая категория', category: 1 },
              ],
            },
          });
        }}
      >
        + Добавить категорию
      </Btn>
    </Card>
  );
}

// ---------- Фиксированные задачи ----------

function FixedTasksTab({ data, onDataChange }: { data: AppData; onDataChange: (d: AppData) => void }) {
  const update = (id: string, patch: Partial<FixedTask>) =>
    onDataChange({
      ...data,
      settings: { ...data.settings, fixedTasks: data.settings.fixedTasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) },
    });
  return (
    <Card className="space-y-2">
      {data.settings.fixedTasks.map((t) => (
        <div key={t.id} className="flex items-center gap-2 rounded-xl border border-gray-800 bg-gray-950 p-2">
          <input
            className="field-input !w-14 text-center"
            value={t.icon}
            onChange={(e) => update(t.id, { icon: e.target.value })}
          />
          <input className="field-input flex-1" value={t.name} onChange={(e) => update(t.id, { name: e.target.value })} />
          <input
            type="number"
            className="field-input !w-24 text-right"
            value={t.price}
            onChange={(e) => update(t.id, { price: Math.max(0, Number(e.target.value) || 0) })}
          />
          <Btn
            variant="default"
            className="!px-2.5 !py-1.5 text-[12px]"
            onClick={() => {
              if (!window.confirm(`Удалить «${t.name}»?`)) return;
              onDataChange({
                ...data,
                settings: { ...data.settings, fixedTasks: data.settings.fixedTasks.filter((x) => x.id !== t.id) },
              });
            }}
          >
            🗑
          </Btn>
        </div>
      ))}
      <div className="text-center text-[12px] text-gray-500">Цена в рублях</div>
      <Btn
        variant="primary"
        className="w-full"
        onClick={() => {
          onDataChange({
            ...data,
            settings: {
              ...data.settings,
              fixedTasks: [
                ...data.settings.fixedTasks,
                { id: `task_${generateId()}`, name: 'Новая задача', price: 0, icon: '📋' },
              ],
            },
          });
        }}
      >
        + Добавить задачу
      </Btn>
    </Card>
  );
}

// ---------- Временные задачи ----------

function TimedTasksTab({ data, onDataChange }: { data: AppData; onDataChange: (d: AppData) => void }) {
  const update = (id: string, patch: Partial<TimedTask>) =>
    onDataChange({
      ...data,
      settings: { ...data.settings, timedTasks: data.settings.timedTasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) },
    });
  return (
    <Card className="space-y-2">
      {data.settings.timedTasks.map((t) => (
        <div key={t.id} className="flex items-center gap-2 rounded-xl border border-gray-800 bg-gray-950 p-2">
          <input
            className="field-input !w-14 text-center"
            value={t.icon}
            onChange={(e) => update(t.id, { icon: e.target.value })}
          />
          <input className="field-input flex-1" value={t.name} onChange={(e) => update(t.id, { name: e.target.value })} />
          <input
            type="number"
            className="field-input !w-24 text-right"
            value={t.pricePerHour}
            onChange={(e) => update(t.id, { pricePerHour: Math.max(0, Number(e.target.value) || 0) })}
          />
          <Btn
            variant="default"
            className="!px-2.5 !py-1.5 text-[12px]"
            onClick={() => {
              if (!window.confirm(`Удалить «${t.name}»?`)) return;
              onDataChange({
                ...data,
                settings: { ...data.settings, timedTasks: data.settings.timedTasks.filter((x) => x.id !== t.id) },
              });
            }}
          >
            🗑
          </Btn>
        </div>
      ))}
      <div className="text-center text-[12px] text-gray-500">Цена за час, ₽/ч</div>
      <Btn
        variant="primary"
        className="w-full"
        onClick={() => {
          onDataChange({
            ...data,
            settings: {
              ...data.settings,
              timedTasks: [
                ...data.settings.timedTasks,
                { id: `timed_${generateId()}`, name: 'Новая задача', pricePerHour: 0, icon: '⏱' },
              ],
            },
          });
        }}
      >
        + Добавить задачу
      </Btn>
    </Card>
  );
}

// ---------- Сообщения от пользователей ----------

function MessagesTab() {
  const [items, setItems] = useState(() => loadFeedback());

  return (
    <Card className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-[14px] font-bold text-gray-100">✉️ Сообщения ({items.length})</div>
        <div className="flex gap-1">
          <Btn
            variant="default"
            className="!px-2.5 !py-1 text-[11px]"
            onClick={() => setItems(markAllRead())}
          >
            Прочитано
          </Btn>
          <Btn
            variant="default"
            className="!px-2.5 !py-1 text-[11px]"
            onClick={() => {
              if (items.length === 0) return;
              if (window.confirm('Очистить все сообщения?')) {
                clearFeedback();
                setItems([]);
              }
            }}
          >
            Очистить
          </Btn>
        </div>
      </div>
      {items.length === 0 ? null : (
        <div className="space-y-2">
          {items.map((m) => (
            <div
              key={m.id}
              className={
                'rounded-xl border p-2.5 text-[13px] ' +
                (m.read ? 'border-gray-800 bg-gray-950 opacity-75' : 'border-indigo-500/40 bg-indigo-950/30')
              }
            >
              <div className="mb-0.5 flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold text-indigo-300">{m.userName || 'Пользователь'}</span>
                <span className="text-[10px] text-gray-500">
                  {new Date(m.sentAt).toLocaleString('ru-RU')}
                </span>
              </div>
              <div className="whitespace-pre-wrap text-gray-200">{m.text}</div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ---------- Люди ----------

function PeopleTab({
  users,
  currentUserId,
  legacyCount,
  postLog,
  onUsersChanged,
}: {
  users: User[];
  currentUserId: string;
  legacyCount: number;
  postLog: PostEntry[];
  onUsersChanged: () => void;
}) {
  const [err, setErr] = useState('');
  const [newUser, setNewUser] = useState({ firstName: '', lastName: '', login: '', password: '', role: 'agent' as Role, birthday: '' });
  const [pwdLogin, setPwdLogin] = useState('');
  const [pwdValue, setPwdValue] = useState('');
  const [ownPwd, setOwnPwd] = useState({ current: '', next: '' });

  const run = (fn: () => void) => {
    setErr('');
    try {
      fn();
      onUsersChanged();
    } catch (e) {
      setErr(e instanceof AuthError ? e.message : 'Ошибка');
    }
  };

  const todayLog = todayPostLog(postLog);

  return (
    <div className="space-y-3">
      {legacyCount > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] font-semibold text-amber-300">
          ⚠️ Осталось сотрудников со старым паролем: {legacyCount}. После первого входа пароль
          автоматически станет современным.
        </div>
      )}

      <Card className="space-y-2">
        <div className="text-[15px] font-bold text-gray-100">👥 Сотрудники</div>
        {users.map((u) => {
          const creator = isCreatorLogin(u.login);
          return (
            <div key={u.id} className="rounded-xl border border-gray-800 bg-gray-950 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-bold text-gray-100">
                    {fullName(u)}{' '}
                    {creator && <span className="text-[12px] text-amber-300">👑 создатель</span>}
                    {!creator && u.id === currentUserId && (
                      <span className="text-[12px] text-indigo-300">— это вы</span>
                    )}
                  </div>
                  <div className="text-[12px] text-gray-500">@{u.login}</div>
                </div>
                {!creator && u.id !== currentUserId && (
                  <Btn
                    variant="default"
                    className="!px-2.5 !py-1.5 text-[12px]"
                    onClick={() => {
                      if (!window.confirm(`Удалить ${fullName(u)}?`)) return;
                      run(() => {
                        deleteUser(users, currentUserId, u.id);
                      });
                    }}
                  >
                    🗑
                  </Btn>
                )}
              </div>
              <select
                className="field-input mt-2 !py-1.5"
                value={u.role}
                disabled={creator || u.role === 'admin'}
                onChange={(e) =>
                  run(() => {
                    changeRole(users, currentUserId, u.id, e.target.value as Role);
                  })
                }
              >
                {(
                  u.role === 'admin'
                    ? (['admin', 'brigadier', 'agent', 'reception'] as Role[])
                    : (['brigadier', 'agent', 'reception'] as Role[])
                ).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
        {err && <div className="text-[13px] font-semibold text-rose-400">{err}</div>}
      </Card>

      <Card className="space-y-2">
        <div className="text-[15px] font-bold text-gray-100">➕ Создать сотрудника</div>
        <div className="flex gap-2">
          <Field label="Имя">
            <input className="field-input" value={newUser.firstName} onChange={(e) => setNewUser({ ...newUser, firstName: e.target.value })} />
          </Field>
          <Field label="Фамилия">
            <input className="field-input" value={newUser.lastName} onChange={(e) => setNewUser({ ...newUser, lastName: e.target.value })} />
          </Field>
        </div>
        <div className="flex gap-2">
          <Field label="Логин">
            <input className="field-input" value={newUser.login} onChange={(e) => setNewUser({ ...newUser, login: e.target.value })} />
          </Field>
          <Field label="Пароль">
            <input className="field-input" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
          </Field>
        </div>
        <div className="flex gap-2">
          <Field label="Роль">
            <select
              className="field-input"
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })}
            >
              {(['agent', 'brigadier', 'reception'] as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Дата рождения (необязательно)">
            <input type="date" className="field-input" value={newUser.birthday} onChange={(e) => setNewUser({ ...newUser, birthday: e.target.value })} />
          </Field>
        </div>
        <Btn
          variant="primary"
          className="w-full"
          onClick={() => {
            setErr('');
            void adminCreateUser(users, {
              firstName: newUser.firstName,
              lastName: newUser.lastName,
              login: newUser.login,
              password: newUser.password,
              role: newUser.role,
              birthday: newUser.birthday || undefined,
            })
              .then(() => {
                setNewUser({ firstName: '', lastName: '', login: '', password: '', role: 'agent', birthday: '' });
                onUsersChanged();
              })
              .catch((e: unknown) => setErr(e instanceof AuthError ? e.message : 'Не удалось создать'));
          }}
        >
          Создать
        </Btn>
      </Card>

      <Card className="space-y-2">
        <div className="text-[15px] font-bold text-gray-100">🔑 Сменить пароль сотруднику</div>
        <div className="flex gap-2">
          <Field label="Логин">
            <input className="field-input" value={pwdLogin} onChange={(e) => setPwdLogin(e.target.value)} />
          </Field>
          <Field label="Новый пароль">
            <input className="field-input" value={pwdValue} onChange={(e) => setPwdValue(e.target.value)} />
          </Field>
        </div>
        <Btn
          variant="default"
          className="w-full"
          onClick={() => {
            setErr('');
            const user = findUserByLogin(users, pwdLogin);
            if (!user) {
              setErr('Сотрудник с таким логином не найден');
              return;
            }
            const pwdErr = validatePasswordFormat(pwdValue);
            if (pwdErr) {
              setErr(pwdErr);
              return;
            }
            void adminSetPassword(users, user.id, pwdValue)
              .then(() => {
                setPwdLogin('');
                setPwdValue('');
                onUsersChanged();
              })
              .catch((e: unknown) => setErr(e instanceof AuthError ? e.message : 'Не удалось сменить пароль'));
          }}
        >
          Сменить пароль
        </Btn>
      </Card>

      <Card className="space-y-2">
        <div className="text-[15px] font-bold text-gray-100">🔐 Свой пароль</div>
        <Field label="Текущий пароль">
          <input
            type="password"
            className="field-input"
            value={ownPwd.current}
            onChange={(e) => setOwnPwd({ ...ownPwd, current: e.target.value })}
          />
        </Field>
        <Field label="Новый пароль">
          <input
            type="password"
            className="field-input"
            value={ownPwd.next}
            onChange={(e) => setOwnPwd({ ...ownPwd, next: e.target.value })}
          />
        </Field>
        <Btn
          variant="default"
          className="w-full"
          onClick={() => {
            setErr('');
            void changeOwnPassword(loadUsers(), currentUserId, ownPwd.current, ownPwd.next)
              .then(() => {
                setOwnPwd({ current: '', next: '' });
                onUsersChanged();
              })
              .catch((e: unknown) => setErr(e instanceof AuthError ? e.message : 'Не удалось сменить пароль'));
          }}
        >
          Изменить свой пароль
        </Btn>
      </Card>

      <Card>
        <div className="mb-2 text-[15px] font-bold text-gray-100">📍 Журнал постов за сегодня</div>
        {todayLog.length === 0 ? (
          <div className="text-[13px] text-gray-500">Сегодня переключений не было</div>
        ) : (
          <div className="space-y-1">
            {todayLog.map((e) => (
              <div key={e.id} className="flex items-center gap-2 text-[13px] text-gray-300">
                <span aria-hidden>{POST_ICONS[e.post]}</span>
                <span>{postLogLine(e)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-1 text-[11px] text-gray-600">
          {POST_LABELS.info} · {POST_LABELS.arrival} · {POST_LABELS.departure} · {todayStr()}
        </div>
      </Card>
    </div>
  );
}
