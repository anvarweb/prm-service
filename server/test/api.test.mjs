// ===== Тесты серверного API (запускать после `npm run build`) =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as tcpServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = fileURLToPath(new URL('../', import.meta.url));

function freePort() {
  return new Promise((resolve) => {
    const s = tcpServer();
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  const dbFile = join(mkdtempSync(join(tmpdir(), 'prm-test-')), 'prm.db');
  const child = spawn(process.execPath, ['dist/index.js'], {
    cwd: SERVER_DIR,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_FILE: dbFile },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return { child, base };
    } catch {
      /* ещё не поднялся */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error('сервер не поднялся — сначала выполните npm run build');
}

async function register(base, body) {
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function login(base, body) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function api(base, method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('Сервер: health, роли, сессии, данные, посты', async () => {
  const { child, base } = await startServer();
  try {
    // health
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    // первый пользователь на пустом сервере становится админом (даже если попросил agent)
    const first = await register(base, {
      firstName: 'Анна',
      lastName: 'Иванова',
      login: 'admin',
      password: 'secret1',
      role: 'agent',
    });
    assert.equal(first.status, 201);
    assert.equal(first.data.user.role, 'admin');
    const adminToken = first.data.token;

    // регистрация агента и бригадира
    const agent = await register(base, {
      firstName: 'Пётр',
      lastName: 'Петров',
      login: 'agent1',
      password: 'secret2',
      role: 'agent',
    });
    assert.equal(agent.status, 201);
    assert.equal(agent.data.user.role, 'agent');

    const brig = await register(base, {
      firstName: 'Ольга',
      lastName: 'Ольгина',
      login: 'brig1',
      password: 'secret3',
      role: 'brigadier',
    });
    assert.equal(brig.status, 201);

    // второй бригадир не регистрируется
    const brig2 = await register(base, {
      firstName: 'Игорь',
      lastName: 'Игорев',
      login: 'brig2',
      password: 'secret4',
      role: 'brigadier',
    });
    assert.equal(brig2.status, 400);

    // короткий пароль / логин
    assert.equal((await register(base, { firstName: 'A', lastName: 'B', login: 'x', password: 'secret5' })).status, 400);
    assert.equal(
      (await register(base, { firstName: 'A', lastName: 'B', login: 'oklogin', password: '123' })).status,
      400
    );

    // вход: неверный и верный
    assert.equal((await login(base, { login: 'agent1', password: 'nope123' })).status, 401);
    const agentLogin = await login(base, { login: 'AGENT1', password: 'secret2' }); // регистронезависимо
    assert.equal(agentLogin.status, 200);
    const agentToken = agentLogin.data.token;

    // /api/me
    const me = await api(base, 'GET', '/api/me', agentToken);
    assert.equal(me.status, 200);
    assert.equal(me.data.user.login, 'agent1');

    // без токена — 401
    assert.equal((await api(base, 'GET', '/api/me')).status, 401);

    // данные: пусто → запись → чтение → конфликт версий
    assert.equal((await api(base, 'GET', '/api/me/data', agentToken)).data.revision, 0);
    const put1 = await api(base, 'PUT', '/api/me/data', agentToken, { payload: '{"salaryRate":69795}' });
    assert.equal(put1.status, 200);
    assert.equal(put1.data.revision, 1);
    const got = await api(base, 'GET', '/api/me/data', agentToken);
    assert.equal(got.data.payload, '{"salaryRate":69795}');
    const conflict = await api(base, 'PUT', '/api/me/data', agentToken, { payload: '{}', baseRevision: 0 });
    assert.equal(conflict.status, 409);
    assert.match(conflict.data.error, /конфликт версий/);
    const ok = await api(base, 'PUT', '/api/me/data', agentToken, { payload: '{}', baseRevision: 1 });
    assert.equal(ok.status, 200);

    // посты
    const postRes = await api(base, 'POST', '/api/posts', agentToken, { post: 'info' });
    assert.equal(postRes.status, 200);
    assert.equal(postRes.data.entry.post, 'info');
    const today = await api(base, 'GET', '/api/posts/today', agentToken);
    assert.equal(today.data.entries.length >= 1, true);
    assert.equal(today.data.onDuty.some((e) => e.post === 'info'), true);
    await api(base, 'POST', '/api/me/post/close', agentToken);
    const today2 = await api(base, 'GET', '/api/posts/today', agentToken);
    assert.equal(today2.data.onDuty.some((e) => e.userId === agentLogin.data.user.id), false);

    // /api/users: агенту нельзя, админу можно
    assert.equal((await api(base, 'GET', '/api/users', agentToken)).status, 403);
    const users = await api(base, 'GET', '/api/users', adminToken);
    assert.equal(users.status, 200);
    assert.equal(users.data.users.length >= 3, true);

    // смена роли агенту — ок; понижение единственного админа — 400
    const agentId = agentLogin.data.user.id;
    const roleRes = await api(base, 'POST', `/api/users/${agentId}/role`, adminToken, { role: 'reception' });
    assert.equal(roleRes.status, 200);
    assert.equal(roleRes.data.user.role, 'reception');

    const adminId = first.data.user.id;
    const demote = await api(base, 'POST', `/api/users/${adminId}/role`, adminToken, { role: 'agent' });
    assert.equal(demote.status, 400);

    // logout
    assert.equal((await api(base, 'POST', '/api/auth/logout', agentToken)).status, 204);
    assert.equal((await api(base, 'GET', '/api/me', agentToken)).status, 401);

    // 404 на неизвестный маршрут
    assert.equal((await api(base, 'GET', '/api/nope', adminToken)).status, 404);
  } finally {
    child.kill();
  }
});
