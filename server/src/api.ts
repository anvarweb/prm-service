// ===== API-маршруты =====
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import {
  HttpError,
  clearSessionCookie,
  readJsonBody,
  requestToken,
  sendJson,
  sendNoContent,
  sessionCookie,
} from './http.js';
import {
  closePost,
  createSession,
  deleteSession,
  getUserData,
  listUsers,
  login,
  postsToday,
  putUserData,
  register,
  setPost,
  setUserRole,
  userByToken,
} from './store.js';
import type { UserRow } from './store.js';

type Access = 'public' | 'user' | 'staff' | 'admin';

interface Ctx {
  db: DatabaseSync;
  cookieSecure: boolean;
}

function publicUser(u: UserRow): Record<string, unknown> {
  return { id: u.id, firstName: u.firstName, lastName: u.lastName, login: u.login, role: u.role, createdAt: u.createdAt, birthday: u.birthday ?? null };
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

async function route(
  method: string,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
  ctx: Ctx
): Promise<void> {
  const { db, cookieSecure } = ctx;
  const token = requestToken(req);
  const user = userByToken(db, token);

  const need = (access: Access): UserRow => {
    if (access === 'public') return user as UserRow;
    if (!user) throw new HttpError(401, 'Требуется вход');
    if (access === 'staff' && user.role !== 'admin' && user.role !== 'brigadier') {
      throw new HttpError(403, 'Доступно только администратору или бригадиру');
    }
    if (access === 'admin' && user.role !== 'admin') {
      throw new HttpError(403, 'Доступно только администратору');
    }
    return user;
  };

  // GET /api/health
  if (method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true });
    return;
  }

  // POST /api/auth/register
  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(req);
    const created = await register(db, {
      firstName: str(body.firstName),
      lastName: str(body.lastName),
      login: str(body.login),
      password: str(body.password),
      role: body.role ? str(body.role) : undefined,
      birthday: body.birthday ? str(body.birthday) : undefined,
    });
    const { token: newToken, expires } = createSession(db, created);
    res.setHeader('Set-Cookie', sessionCookie(newToken, expires, cookieSecure));
    sendJson(res, 201, { user: publicUser(created), token: newToken });
    return;
  }

  // POST /api/auth/login
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const { user: u, token: newToken, expires } = await login(db, str(body.login), str(body.password));
    res.setHeader('Set-Cookie', sessionCookie(newToken, expires, cookieSecure));
    sendJson(res, 200, { user: publicUser(u), token: newToken });
    return;
  }

  // POST /api/auth/logout
  if (method === 'POST' && pathname === '/api/auth/logout') {
    need('user');
    deleteSession(db, token);
    res.setHeader('Set-Cookie', clearSessionCookie(cookieSecure));
    sendNoContent(res);
    return;
  }

  // GET /api/me
  if (method === 'GET' && pathname === '/api/me') {
    const u = need('user');
    sendJson(res, 200, { user: publicUser(u) });
    return;
  }

  // GET /api/me/data
  if (method === 'GET' && pathname === '/api/me/data') {
    const u = need('user');
    sendJson(res, 200, getUserData(db, u.id));
    return;
  }

  // PUT /api/me/data
  if (method === 'PUT' && pathname === '/api/me/data') {
    const u = need('user');
    const body = await readJsonBody(req);
    if (typeof body.payload !== 'string') throw new HttpError(400, 'Поле payload обязательно (строка JSON)');
    let baseRevision: number | null = null;
    if (body.baseRevision !== undefined && body.baseRevision !== null) {
      if (typeof body.baseRevision !== 'number' || !Number.isFinite(body.baseRevision)) {
        throw new HttpError(400, 'baseRevision должен быть числом или null');
      }
      baseRevision = body.baseRevision;
    }
    const result = putUserData(db, u.id, body.payload, baseRevision);
    sendJson(res, 200, result);
    return;
  }

  // POST /api/me/post/close
  if (method === 'POST' && pathname === '/api/me/post/close') {
    const u = need('user');
    closePost(db, u);
    sendJson(res, 200, { ok: true });
    return;
  }

  // GET /api/posts/today
  if (method === 'GET' && pathname === '/api/posts/today') {
    need('user');
    sendJson(res, 200, postsToday(db));
    return;
  }

  // POST /api/posts
  if (method === 'POST' && pathname === '/api/posts') {
    const u = need('user');
    const body = await readJsonBody(req);
    const result = setPost(db, u, str(body.post));
    sendJson(res, 200, result);
    return;
  }

  // GET /api/users
  if (method === 'GET' && pathname === '/api/users') {
    need('staff');
    sendJson(res, 200, { users: listUsers(db).map(publicUser) });
    return;
  }

  // POST /api/users/:id/role
  const roleMatch = /^\/api\/users\/([^/]+)\/role$/.exec(pathname);
  if (method === 'POST' && roleMatch) {
    need('admin');
    const body = await readJsonBody(req);
    const updated = setUserRole(db, decodeURIComponent(roleMatch[1]), str(body.role));
    sendJson(res, 200, { user: publicUser(updated) });
    return;
  }

  throw new HttpError(404, 'Маршрут не найден');
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, db: DatabaseSync, cookieSecure: boolean): Promise<void> {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;
  try {
    await route(req.method || 'GET', pathname, req, res, { db, cookieSecure });
  } catch (e) {
    if (e instanceof HttpError) {
      sendJson(res, e.status, { error: e.message });
      return;
    }
    sendJson(res, 500, { error: 'Внутренняя ошибка сервера' });
  }
}
