import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { errorHandler, notFoundHandler } from '../errors.js';
import { addUser, createTestDb } from '../db/testing.js';
import { createSession } from '../repositories/sessions.js';
import { requireAdmin, requireAuth } from './guards.js';
import { createSessionToken } from './session-tokens.js';

let db;
let server;
let baseUrl;
const calls = { auth: 0, admin: 0 };

function listen(app) {
  return new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
}

async function closeServer(instance) {
  instance.closeAllConnections();
  await new Promise((resolve) => instance.close(resolve));
}

// защищённые тестовые маршруты
// в приложении бизнес-маршрутов под ролями пока нет!
function createGuardedApp() {
  const app = express();

  app.get('/test/auth', requireAuth(db), (req, res) => {
    calls.auth += 1;
    res.json({ user: req.user });
  });

  app.get('/test/admin', requireAdmin(db), (req, res) => {
    calls.admin += 1;
    res.json({ user: req.user });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

function addSession(userId, expiresAt = new Date(Date.now() + 60_000)) {
  const { token, tokenHash } = createSessionToken();
  createSession(db, { userId, tokenHash, expiresAt });
  return `sid=${token}`;
}

async function get(path, cookie) {
  const headers = cookie === undefined ? {} : { Cookie: cookie };
  const response = await fetch(baseUrl + path, { headers });

  return {
    status: response.status,
    body: await response.json(),
    setCookies: response.headers.getSetCookie(),
  };
}

beforeEach(async () => {
  db = createTestDb();
  calls.auth = 0;
  calls.admin = 0;
  server = await listen(createGuardedApp());
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  await closeServer(server);
  db.close();
});

describe('requireAuth', () => {
  it('пропускает пользователя с действующей сессией и кладёт в req.user публичные поля', async () => {
    const userId = addUser(db, { email: 'user@example.com' });
    const cookie = addSession(userId);

    const response = await get('/test/auth', cookie);

    assert.equal(response.status, 200);
    assert.equal(calls.auth, 1);
    assert.deepEqual(Object.keys(response.body.user), [
      'id',
      'email',
      'display_name',
      'role',
      'created_at',
    ]);
    assert.equal(response.body.user.id, userId);
    assert.equal(response.body.user.email, 'user@example.com');
    assert.equal(response.body.user.role, 'user');
    assert.equal('password_hash' in response.body.user, false);
    assert.equal(response.setCookies.length, 0);
  });

  it('отвечает 401 без cookie, с неизвестной или некорректной cookie и не пускает дальше', async () => {
    const cookies = [
      undefined,
      `sid=${'a'.repeat(43)}`,
      'sid=short',
      'sid=%E0%A4%A',
      'foo=bar; other=1',
    ];

    for (const cookie of cookies) {
      const response = await get('/test/auth', cookie);
      assert.equal(response.status, 401, String(cookie));
      assert.deepEqual(response.body, { error: 'Требуется вход' });
      assert.equal(response.setCookies.length, 0);
    }

    assert.equal(calls.auth, 0);
  });

  it('отвечает 401 для истёкшей сессии и не вызывает защищённый обработчик', async () => {
    const userId = addUser(db);
    const cookie = addSession(userId, new Date(Date.now() - 1000));

    const response = await get('/test/auth', cookie);

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { error: 'Требуется вход' });
    assert.equal(calls.auth, 0);
  });
});

describe('requireAdmin', () => {
  it('пропускает администратора и кладёт в req.user публичные поля', async () => {
    const userId = addUser(db, { email: 'admin@example.com', role: 'admin' });
    const cookie = addSession(userId);

    const response = await get('/test/admin', cookie);

    assert.equal(response.status, 200);
    assert.equal(calls.admin, 1);
    assert.deepEqual(Object.keys(response.body.user), [
      'id',
      'email',
      'display_name',
      'role',
      'created_at',
    ]);
    assert.equal(response.body.user.id, userId);
    assert.equal(response.body.user.role, 'admin');
    assert.equal('password_hash' in response.body.user, false);
  });

  it('отвечает 403 обычному пользователю в едином JSON и не вызывает защищённый обработчик', async () => {
    const userId = addUser(db, { email: 'user@example.com', role: 'user' });
    const cookie = addSession(userId);

    const response = await get('/test/admin', cookie);

    assert.equal(response.status, 403);
    assert.deepEqual(response.body, { error: 'Недостаточно прав' });
    assert.equal(response.setCookies.length, 0);
    assert.equal(calls.admin, 0);
  });

  it('отвечает 401 без cookie, с неизвестной cookie или истёкшей сессией администратора', async () => {
    const adminId = addUser(db, { email: 'admin@example.com', role: 'admin' });
    const expiredAdminCookie = addSession(adminId, new Date(Date.now() - 1000));
    const cookies = [undefined, `sid=${'b'.repeat(43)}`, 'sid=bad', expiredAdminCookie];

    for (const cookie of cookies) {
      const response = await get('/test/admin', cookie);
      assert.equal(response.status, 401, String(cookie));
      assert.deepEqual(response.body, { error: 'Требуется вход' });
      assert.equal(response.setCookies.length, 0);
    }

    assert.equal(calls.admin, 0);
  });

  it('читает роль из БД при каждом запросе, а не запоминает её в сессии', async () => {
    const userId = addUser(db, { email: 'user@example.com', role: 'user' });
    const cookie = addSession(userId);

    const denied = await get('/test/admin', cookie);
    assert.equal(denied.status, 403);

    db.prepare('UPDATE users SET role = ? WHERE id = ?').run('admin', userId);
    const allowed = await get('/test/admin', cookie);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.user.role, 'admin');

    db.prepare('UPDATE users SET role = ? WHERE id = ?').run('user', userId);
    const deniedAgain = await get('/test/admin', cookie);
    assert.equal(deniedAgain.status, 403);
    assert.equal(calls.admin, 1);
  });
});
