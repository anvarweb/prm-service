// ===== PRM Service — корневой компонент =====
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthScreen, FirstRunScreen, PostPickerScreen } from './screens/AuthScreens';
import AddScreen from './screens/AddScreen';
import HistoryScreen from './screens/HistoryScreen';
import type { HistoryItem } from './screens/HistoryScreen';
import StatsScreen from './screens/StatsScreen';
import ActScreen from './screens/ActScreen';
import ReferenceScreen from './screens/ReferenceScreen';
import AdminScreen from './screens/AdminScreen';
import SendScreen from './screens/SendScreen';
import InboxScreen from './screens/InboxScreen';
import CallsScreen from './screens/CallsScreen';
import ScannerModal from './components/ScannerModal';
import InboundOverlay from './components/InboundOverlay';
import {
  ROLE_LABELS,
  birthdaysSoon,
  clearSession,
  fullNameUpper,
  loadSession,
  loadUsers,
  syncSessionUser,
} from './data/auth';
import type { Role, Session } from './data/auth';
import {
  SHIFT_WINDOW_MS,
  activePeriod,
  generateId,
  loadData,
  openShiftOf,
  openSideJobOf,
  periodLabel,
  saveData,
  toLocalInput,
  todayStr,
} from './data/store';
import type { ActEntry, AppData, FlightBlock, WorkPeriod } from './data/store';
import { parseBoardingPass } from './data/boardingPass';
import type { BoardingPassData } from './data/boardingPass';
import { POST_ICONS, POST_LABELS, POST_ORDER, loadPostLog, savePostLog, setPost as setPostInLog } from './data/posts';
import type { Post } from './data/posts';
import {
  alertAttention,
  ensureNotifyPermission,
  fixInbound,
  inboundFromPeer,
  loadInbox,
  notifyInbound,
  pendingInbound,
  pushInbound,
  saveInbox,
} from './data/inbox';
import type { InboundItem } from './data/inbox';
import { peer } from './data/peer';
import { Btn, Modal, RateForm, cx } from './ui';

type Tab = 'add' | 'history' | 'stats' | 'act' | 'ref' | 'calls' | 'send' | 'inbox' | 'admin';

// ---------- Пост (выбор на день) ----------

interface PostChoice {
  userId: string;
  post: Post;
  date: string;
}

function postKey(userId: string): string {
  return `prm_post_${userId}`;
}

function readPostChoice(userId: string): Post | null {
  try {
    const raw = localStorage.getItem(postKey(userId));
    if (!raw) return null;
    const c = JSON.parse(raw) as PostChoice;
    if (c.userId !== userId || c.date !== todayStr()) return null;
    return c.post;
  } catch {
    return null;
  }
}

function savePostChoice(userId: string, post: Post): void {
  localStorage.setItem(postKey(userId), JSON.stringify({ userId, post, date: todayStr() } satisfies PostChoice));
}

// ---------- Корень ----------

export default function App() {
  const [usersVersion, setUsersVersion] = useState(0);
  const [session, setSession] = useState<Session | null>(() => {
    const s = loadSession();
    if (!s) return null;
    const u = loadUsers().find((x) => x.id === s.userId);
    return u ? syncSessionUser(s, u) : s;
  });

  const hasUsers = useMemo(() => loadUsers().length > 0, [usersVersion, session]);

  const logout = () => {
    clearSession();
    setSession(null);
  };

  if (!session) {
    return hasUsers ? (
      <AuthScreen
        onAuth={(s) => {
          setSession(s);
          setUsersVersion((v) => v + 1);
        }}
      />
    ) : (
      <FirstRunScreen
        onCreated={(s) => {
          setSession(s);
          setUsersVersion((v) => v + 1);
        }}
      />
    );
  }

  const needsPostChoice = session.role === 'reception' || session.role === 'brigadier';
  if (needsPostChoice && !readPostChoice(session.userId)) {
    return (
      <PostPickerScreen
        userName={`${session.firstName} ${session.lastName}`}
        onPick={(p) => {
          savePostChoice(session.userId, p);
          setSession({ ...session });
        }}
        onLogout={logout}
      />
    );
  }

  return (
    <MainApp
      key={session.userId}
      session={session}
      usersVersion={usersVersion}
      onLogout={logout}
      onUsersChanged={() => setUsersVersion((v) => v + 1)}
    />
  );
}

// ---------- Основное приложение ----------

function MainApp({
  session,
  usersVersion,
  onLogout,
  onUsersChanged,
}: {
  session: Session;
  usersVersion: number;
  onLogout: () => void;
  onUsersChanged: () => void;
}) {
  const role: Role = session.role;
  const userId = session.userId;
  const userName = `${session.firstName} ${session.lastName}`.trim();
  const canReceive = role === 'reception' || role === 'brigadier';
  const canSend = role === 'agent' || role === 'brigadier';
  const canServiceFlights = role === 'agent' || role === 'brigadier';

  const [data, setData] = useState<AppData>(() => loadData(userId));
  useEffect(() => {
    saveData(userId, data);
  }, [data, userId]);

  const [tab, setTab] = useState<Tab>('add');
  const [toastState, setToastState] = useState<{ id: number; text: string } | null>(null);
  const toast = useCallback((text: string) => setToastState({ id: Date.now(), text }), []);
  useEffect(() => {
    if (!toastState) return;
    const t = setTimeout(() => setToastState(null), 3000);
    return () => clearTimeout(t);
  }, [toastState]);

  // ---------- Автоподгон под любой телефон: всё помещается по ширине ----------
  // Меряем реальную ширину контента и при нехватке экрана пропорционально
  // уменьшаем масштаб страницы (CSS zoom). zoom не ломает position: sticky/fixed
  // и не попадает в печатный документ — бланк A4 печатается в своём масштабе.
  useEffect(() => {
    const root = document.documentElement;
    let raf = 0;
    let timer: number | undefined;
    const fit = () => {
      // Сначала zoom = 1, потом замер: clientWidth/scrollWidth при уменьшенном
      // zoom возвращают уже масштабированные значения и формулу клинит.
      // innerWidth не зависит от CSS zoom и не режет полосу прокрутки.
      root.style.setProperty('zoom', '1');
      const vw = window.innerWidth;
      if (!vw) return;
      const natural = root.scrollWidth;
      if (natural > vw + 0.5) {
        root.style.setProperty('zoom', String(Math.max(0.55, Math.min(1, vw / natural))));
      } else {
        root.style.removeProperty('zoom');
      }
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        window.clearTimeout(timer);
        timer = window.setTimeout(fit, 150);
      });
    };
    fit();
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    return () => {
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      mo.disconnect();
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      root.style.removeProperty('zoom');
    };
  }, []);

  // ---------- Периоды ----------
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftStart, setShiftStart] = useState('');
  const [sideModal, setSideModal] = useState<'none' | 'open' | 'close'>('none');
  const [sideTime, setSideTime] = useState('');
  const shiftPromptedRef = useRef(false);

  const openShift = openShiftOf(data);
  const openSideJob = openSideJobOf(data);
  const currentPeriod: WorkPeriod | null = activePeriod(data);

  const rateNeeded = canServiceFlights && data.settings.salaryRate <= 0;

  const defaultShiftStart = (): string => {
    const now = new Date();
    const d = new Date(now);
    d.setHours(8, 0, 0, 0);
    if (now.getTime() < d.getTime()) d.setDate(d.getDate() - 1);
    return toLocalInput(d);
  };

  useEffect(() => {
    if (rateNeeded || role === 'reception') return;
    if (currentPeriod || shiftPromptedRef.current) return;
    shiftPromptedRef.current = true;
    setShiftStart(defaultShiftStart());
    setShiftModalOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateNeeded, role, currentPeriod]);

  const confirmOpenShift = () => {
    const startedAt = new Date(shiftStart || defaultShiftStart());
    if (Number.isNaN(startedAt.getTime())) {
      toast('Некорректное время начала смены');
      return;
    }
    const period: WorkPeriod = {
      id: generateId(),
      mode: 'shift',
      startedAt: startedAt.toISOString(),
      endedAt: new Date(startedAt.getTime() + SHIFT_WINDOW_MS).toISOString(),
    };
    setData((prev) => ({ ...prev, workPeriods: [...prev.workPeriods, period] }));
    setShiftModalOpen(false);
    toast('Смена открыта — 08:00 → 08:00');
  };

  const confirmSideOpen = () => {
    const startedAt = new Date(sideTime || toLocalInput(new Date()));
    if (Number.isNaN(startedAt.getTime())) {
      toast('Некорректное время начала подработки');
      return;
    }
    const period: WorkPeriod = { id: generateId(), mode: 'sideJob', startedAt: startedAt.toISOString() };
    setData((prev) => ({ ...prev, workPeriods: [...prev.workPeriods, period] }));
    setSideModal('none');
    toast('Подработка началась — записи идут в неё');
  };

  const confirmSideClose = () => {
    if (!openSideJob) return;
    const endedAt = new Date(sideTime || toLocalInput(new Date()));
    const startedAt = new Date(openSideJob.startedAt);
    if (Number.isNaN(endedAt.getTime()) || endedAt.getTime() < startedAt.getTime()) {
      toast('«до» не может быть раньше «от»');
      return;
    }
    setData((prev) => ({
      ...prev,
      workPeriods: prev.workPeriods.map((p) => (p.id === openSideJob.id ? { ...p, endedAt: endedAt.toISOString() } : p)),
    }));
    setSideModal('none');
    toast('Подработка закрыта — записи снова идут в смену');
  };

  // ---------- Записи ----------
  const [freshFlight, setFreshFlight] = useState<FlightBlock | null>(null);
  const [scanData, setScanData] = useState<BoardingPassData | null>(null);
  const [pendingScans, setPendingScans] = useState<BoardingPassData[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  const addFlight = (f: FlightBlock) => {
    setData((prev) => ({ ...prev, flightBlocks: [f, ...prev.flightBlocks] }));
    setFreshFlight(f);
    toast('Рейс добавлен');
  };
  const addFixed = (t: AppData['standaloneFixedTasks'][number]) => {
    setData((prev) => ({ ...prev, standaloneFixedTasks: [t, ...prev.standaloneFixedTasks] }));
    toast('Задача добавлена');
  };
  const addTimed = (t: AppData['timedTaskEntries'][number]) => {
    setData((prev) => ({ ...prev, timedTaskEntries: [t, ...prev.timedTaskEntries] }));
    toast('Задача добавлена');
  };
  const addDispute = (d: AppData['disputedTasks'][number]) => {
    setData((prev) => ({ ...prev, disputedTasks: [d, ...prev.disputedTasks] }));
    toast('Спорная ситуация добавлена');
  };

  const deleteByKind = (kind: HistoryItem['kind'], id: string) => {
    setData((prev) => {
      if (kind === 'flight') return { ...prev, flightBlocks: prev.flightBlocks.filter((x) => x.id !== id) };
      if (kind === 'fixed') return { ...prev, standaloneFixedTasks: prev.standaloneFixedTasks.filter((x) => x.id !== id) };
      if (kind === 'timed') return { ...prev, timedTaskEntries: prev.timedTaskEntries.filter((x) => x.id !== id) };
      return { ...prev, disputedTasks: prev.disputedTasks.filter((x) => x.id !== id) };
    });
  };

  const clearItems = (items: HistoryItem[]) => {
    const ids = new Set(items.map((i) => `${i.kind}:${i.id}`));
    setData((prev) => ({
      ...prev,
      flightBlocks: prev.flightBlocks.filter((x) => !ids.has(`flight:${x.id}`)),
      standaloneFixedTasks: prev.standaloneFixedTasks.filter((x) => !ids.has(`fixed:${x.id}`)),
      timedTaskEntries: prev.timedTaskEntries.filter((x) => !ids.has(`timed:${x.id}`)),
      disputedTasks: prev.disputedTasks.filter((x) => !ids.has(`dispute:${x.id}`)),
    }));
    toast('Записи удалены');
  };

  const saveAct = (entry: ActEntry) => {
    setData((prev) => {
      const exists = prev.acts.some((a) => a.id === entry.id);
      const acts = exists ? prev.acts.map((a) => (a.id === entry.id ? entry : a)) : [entry, ...prev.acts];
      return { ...prev, acts };
    });
  };
  const deleteAct = (id: string) => {
    setData((prev) => ({ ...prev, acts: prev.acts.filter((a) => a.id !== id) }));
    toast('Акт удалён');
  };

  // ---------- Сканер ----------
  const handleScan = (raw: string) => {
    setScannerOpen(false);
    const parsed = parseBoardingPass(raw);
    if (!parsed) {
      toast('Код не похож на посадочный талон (M1/M2)');
      return;
    }
    setScanData(parsed);
    setPendingScans((prev) => {
      const dup =
        (parsed.seq !== '' && prev.some((s) => s.seq === parsed.seq)) ||
        (parsed.passengerName !== '' && prev.some((s) => s.passengerName === parsed.passengerName));
      return dup ? prev : [...prev, parsed];
    });
    toast(
      parsed.nameTruncated
        ? 'Талон считан. ФИО в талоне обрезано — допишите отчество в акте'
        : 'Талон считан — данные ушли в акт'
    );
  };

  // ---------- Пост ----------
  const [postLog, setPostLog] = useState(() => loadPostLog());
  const [post, setPostState] = useState<Post | null>(() => readPostChoice(userId));

  const changePost = (p: Post | null) => {
    const next = p ? setPostInLog(userId, userName, p, postLog) : postLog;
    setPostLog(next);
    savePostLog(next);
    if (p) savePostChoice(userId, p);
    setPostState(p);
    toast(p ? `Пост: ${POST_LABELS[p]}` : 'Пост не выбран');
  };

  // ---------- Входящее ----------
  const [inboxItems, setInboxItems] = useState<InboundItem[]>(() => loadInbox());
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    if (!canReceive) return;
    peer.identify(userId, userName);
    void ensureNotifyPermission();
    const unsub = peer.onMessage((msg) => {
      const item = inboundFromPeer(msg);
      if (!item) return;
      saveInbox(pushInbound(loadInbox(), item));
      setInboxItems(loadInbox());
      alertAttention();
      notifyInbound(item);
    });
    const timer = setInterval(() => setInboxItems(loadInbox()), 3000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [canReceive, userId, userName]);

  const pendingList = pendingInbound(inboxItems);
  const overlayItem = pendingList.find((i) => !dismissed.includes(i.id)) || null;

  const fixItem = (id: string) => {
    const next = fixInbound(id, userName, post);
    setInboxItems(next);
    toast('Зафиксировано');
  };

  // ---------- Дни рождения ----------
  const [bdayDismissed, setBdayDismissed] = useState<string[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('prm_bday_dismissed') || '[]') as string[];
    } catch {
      return [];
    }
  });
  const birthdays = useMemo(() => birthdaysSoon(loadUsers(), 3), [usersVersion]);
  const visibleBirthdays = birthdays.filter((b) => !bdayDismissed.includes(b.user.id));

  const dismissBirthday = (id: string) => {
    setBdayDismissed((prev) => {
      const next = [...prev, id];
      try {
        sessionStorage.setItem('prm_bday_dismissed', JSON.stringify(next));
      } catch {
        /* сессионное хранилище недоступно */
      }
      return next;
    });
  };

  // ---------- Навигация ----------
  const navItems: Array<{ id: Tab; icon: string; label: string; badge?: number }> = [
    { id: 'add', icon: '➕', label: 'Добавить' },
    { id: 'history', icon: '📋', label: 'История' },
    { id: 'stats', icon: '📊', label: 'Итоги' },
    { id: 'act', icon: '📄', label: 'Акт' },
    { id: 'ref', icon: '📖', label: 'Справка' },
    { id: 'calls', icon: '📞', label: 'Звонки' },
    ...(canSend ? [{ id: 'send' as Tab, icon: '📤', label: 'Передать' }] : []),
    ...(canReceive ? [{ id: 'inbox' as Tab, icon: '🔔', label: 'Приём', badge: pendingList.length }] : []),
    ...(role === 'admin' ? [{ id: 'admin' as Tab, icon: '⚙️', label: 'Админ' }] : []),
  ];

  return (
    <div className="min-h-screen bg-gray-950">
      {/* Шапка */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-indigo-700 to-indigo-600 px-3 py-2 shadow-lg">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <img src="images/prm-logo.png" alt="PRM ASSISTANCE" className="h-7 rounded-lg" />
          <div className="min-w-0 flex-1">
            <div className="text-[16px] font-extrabold leading-tight text-white">✈️ PRM Service</div>
            <div className="truncate text-[11px] text-indigo-100">
              {userName} · {ROLE_LABELS[role]}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-lg bg-indigo-800/70 px-2.5 py-1 text-[11px] font-bold text-indigo-100 active:scale-[.975]"
          >
            Выйти
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-lg px-3 pb-14 pt-2">
        {/* Баннер дня рождения */}
        {visibleBirthdays.length > 0 && (
          <div className="mb-3 rounded-2xl bg-gradient-to-r from-pink-600 to-rose-600 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="text-[13px] font-semibold leading-relaxed text-white">
                🎂 Скоро день рождения:
                {visibleBirthdays.map((b) => (
                  <div key={b.user.id}>
                    {b.user.firstName} {b.user.lastName} ({b.label})
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => dismissBirthday(visibleBirthdays[0].user.id)}
                className="rounded-lg px-2 text-white/80 hover:text-white"
                aria-label="Закрыть"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Полоса периода */}
        <div
          className={cx(
            'mb-2 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5',
            !currentPeriod && 'bg-gray-800 text-gray-400',
            currentPeriod && currentPeriod.mode === 'shift' && !openSideJob && 'bg-indigo-600 text-white',
            openSideJob && 'bg-amber-500 text-gray-950'
          )}
        >
          <div className="min-w-0 text-[13px] font-bold">
            {!currentPeriod && '⛔ Смена не открыта'}
            {currentPeriod && currentPeriod.mode === 'shift' && !openSideJob && `🕐 ${periodLabel(currentPeriod)}`}
            {openSideJob && `🛠 ${periodLabel(openSideJob)} · смена 08:00`}
          </div>
          <div className="flex shrink-0 gap-1.5">
            {!currentPeriod && (
              <button
                type="button"
                onClick={() => {
                  setShiftStart(defaultShiftStart());
                  setShiftModalOpen(true);
                }}
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                🕐 Открыть смену
              </button>
            )}
            {currentPeriod && currentPeriod.mode === 'shift' && !openSideJob && canServiceFlights && (
              <button
                type="button"
                onClick={() => {
                  setSideTime(toLocalInput(new Date()));
                  setSideModal('open');
                }}
                className="rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                🛠 Подработка
              </button>
            )}
            {openSideJob && (
              <button
                type="button"
                onClick={() => {
                  setSideTime(toLocalInput(new Date()));
                  setSideModal('close');
                }}
                className="rounded-lg bg-gray-950/30 px-2.5 py-1 text-[11px] font-bold"
              >
                ✅ Закрыть
              </button>
            )}
          </div>
        </div>

        {/* Плашка поста */}
        {canReceive && (
          <div className="mb-2 rounded-xl border border-gray-800 bg-gray-900 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12px] font-bold text-gray-200">
                🧍 {post ? `На посту: ${POST_ICONS[post]} ${POST_LABELS[post]}` : '🏷 Пост не выбран'}
              </div>
              <button
                type="button"
                onClick={() => changePost(null)}
                className="rounded-lg bg-gray-800 px-2.5 py-1 text-[11px] font-bold text-gray-300"
              >
                {post ? 'Сменить пост' : 'Отмена'}
              </button>
            </div>
            {POST_ORDER.filter((p) => p !== post).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => changePost(p)}
                className="mt-1.5 flex w-full items-center gap-2 rounded-lg border border-gray-800 bg-gray-950 px-2.5 py-1.5 text-[12px] font-bold text-gray-200 active:scale-[.975]"
              >
                <span aria-hidden>{POST_ICONS[p]}</span> {POST_LABELS[p]}
              </button>
            ))}
          </div>
        )}

        {/* Экраны. Акт всегда в DOM — черновик не теряется */}
        {tab === 'add' && (
          <AddScreen
            data={data}
            activePeriod={currentPeriod}
            lastFlight={freshFlight}
            scanData={scanData}
            onAddFlight={addFlight}
            onAddFixed={addFixed}
            onAddTimed={addTimed}
            onAddDispute={addDispute}
            onOpenPeriod={() => {
              setShiftStart(defaultShiftStart());
              setShiftModalOpen(true);
            }}
            onOpenScanner={() => setScannerOpen(true)}
            onChangeRate={(r) => setData((prev) => ({ ...prev, settings: { ...prev.settings, salaryRate: r } }))}
          />
        )}
        {tab === 'history' && (
          <HistoryScreen
            data={data}
            openShift={openShift}
            openSideJob={openSideJob}
            onDeleteFlight={(id) => deleteByKind('flight', id)}
            onDeleteFixed={(id) => deleteByKind('fixed', id)}
            onDeleteTimed={(id) => deleteByKind('timed', id)}
            onDeleteDispute={(id) => deleteByKind('dispute', id)}
            onClearAll={clearItems}
          />
        )}
        {tab === 'stats' && <StatsScreen data={data} openShift={openShift} openSideJob={openSideJob} />}
        <div style={tab === 'act' ? undefined : { display: 'none' }}>
          <ActScreen
            agentNameUpper={fullNameUpper(session)}
            data={data}
            activePeriodId={currentPeriod?.id}
            freshFlight={freshFlight}
            scanData={scanData}
            pendingScans={pendingScans}
            onConsumePendingScans={() => setPendingScans([])}
            onSaveAct={saveAct}
            onDeleteAct={deleteAct}
            toast={toast}
            airlabsKey={data.settings.airlabsKey}
          />
        </div>
        {tab === 'ref' && (
          <ReferenceScreen
            data={data}
            onChangeRate={(r) => setData((prev) => ({ ...prev, settings: { ...prev.settings, salaryRate: r } }))}
            onChangeShowPassengerName={(v) =>
              setData((prev) => ({ ...prev, settings: { ...prev.settings, showPassengerName: v } }))
            }
            onChangeKey={(k) => setData((prev) => ({ ...prev, settings: { ...prev.settings, airlabsKey: k } }))}
            userId={userId}
            userName={userName}
            toast={toast}
          />
        )}
        {tab === 'send' && canSend && <SendScreen data={data} userName={userName} toast={toast} />}
        {tab === 'inbox' && canReceive && (
          <InboxScreen items={inboxItems} currentPost={post} onFix={fixItem} userName={userName} toast={toast} />
        )}
        {tab === 'calls' && <CallsScreen currentUserId={userId} toast={toast} />}
        {tab === 'admin' && role === 'admin' && (
          <AdminScreen
            data={data}
            currentUserId={userId}
            onDataChange={setData}
            onUsersChanged={onUsersChanged}
            postLog={postLog}
          />
        )}
      </div>

      {/* Нижняя навигация */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-800 bg-gray-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-lg overflow-x-auto px-0.5 py-1">
          {navItems.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setTab(n.id)}
              className={cx(
                'relative flex min-w-[58px] flex-1 flex-col items-center gap-0 rounded-lg px-0.5 py-1 text-[9px] font-bold',
                tab === n.id ? 'bg-indigo-600/25 text-indigo-200' : 'text-gray-500'
              )}
            >
              <span className="text-[15px]" aria-hidden>
                {n.icon}
              </span>
              {n.label}
              {!!n.badge && n.badge > 0 && (
                <span className="absolute right-0.5 top-0 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[8px] text-white">
                  {n.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {/* Тост */}
      {toastState && (
        <div className="fixed bottom-20 left-1/2 z-[80] w-[92%] max-w-md -translate-x-1/2 rounded-xl border border-gray-700 bg-gray-800 px-4 py-2.5 text-center text-[13px] font-semibold text-gray-100 shadow-xl">
          {toastState.text}
        </div>
      )}

      {/* Окно входящего */}
      {overlayItem && (
        <InboundOverlay
          item={overlayItem}
          onLater={() => setDismissed((prev) => [...prev, overlayItem.id])}
          onFix={() => {
            fixItem(overlayItem.id);
            setDismissed((prev) => [...prev, overlayItem.id]);
          }}
        />
      )}

      {/* Модалка ставки */}
      {rateNeeded && (
        <Modal title="💵 Введите ставку в рублях">
          <p className="mb-3 text-[13px] leading-relaxed text-gray-400">
            Стоимость рейса считается по формуле: <b className="text-gray-200">ставка / 165 × коэффициент</b>.
            Пример ставки: 69795.
          </p>
          <RateForm
            onSave={(rate) => {
              setData((prev) => ({ ...prev, settings: { ...prev.settings, salaryRate: rate } }));
              toast('Ставка сохранена');
            }}
          />
        </Modal>
      )}

      {/* Модалка открытия смены */}
      {shiftModalOpen && (
        <Modal title="🕐 Открыть смену" onClose={() => setShiftModalOpen(false)}>
          <p className="mb-3 text-[13px] text-gray-400">
            Окно смены: 08:00 → 08:00 следующего дня. Все записи привязываются к смене или подработке.
          </p>
          <input
            type="datetime-local"
            className="field-input"
            value={shiftStart}
            onChange={(e) => setShiftStart(e.target.value)}
          />
          <div className="mt-3 flex gap-2">
            <Btn variant="ghost" className="flex-1" onClick={() => setShiftModalOpen(false)}>
              Позже
            </Btn>
            <Btn variant="primary" className="flex-1" onClick={confirmOpenShift}>
              Открыть смену
            </Btn>
          </div>
        </Modal>
      )}

      {/* Модалки подработки */}
      {sideModal === 'open' && (
        <Modal title="🛠 Подработка" onClose={() => setSideModal('none')}>
          <p className="mb-3 text-[13px] text-gray-400">
            Пока подработка открыта, все новые записи идут в неё. После закрытия — снова в смену.
          </p>
          <input type="datetime-local" className="field-input" value={sideTime} onChange={(e) => setSideTime(e.target.value)} />
          <div className="mt-3 flex gap-2">
            <Btn variant="ghost" className="flex-1" onClick={() => setSideModal('none')}>
              Отмена
            </Btn>
            <Btn variant="amber" className="flex-1" onClick={confirmSideOpen}>
              Начать подработку
            </Btn>
          </div>
        </Modal>
      )}
      {sideModal === 'close' && openSideJob && (
        <Modal title="✅ Закрыть подработку" onClose={() => setSideModal('none')}>
          <p className="mb-3 text-[13px] text-gray-400">
            Подработка: {periodLabel(openSideJob)}. Время окончания можно поправить.
          </p>
          <input type="datetime-local" className="field-input" value={sideTime} onChange={(e) => setSideTime(e.target.value)} />
          <div className="mt-3 flex gap-2">
            <Btn variant="ghost" className="flex-1" onClick={() => setSideModal('none')}>
              Отмена
            </Btn>
            <Btn variant="primary" className="flex-1" onClick={confirmSideClose}>
              Закрыть
            </Btn>
          </div>
        </Modal>
      )}

      {/* Сканер */}
      <ScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} onScan={handleScan} />
    </div>
  );
}
