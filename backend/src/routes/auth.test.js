import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createApp } from '../app.js';
import { verifyPassword } from '../auth/passwords.js';
import { SESSION_TTL_MS } from '../auth/session-cookie.js';
import { hashSessionToken } from '../auth/session-tokens.js';
import { createTestDb } from '../db/testing.js';

const VALID_REGISTRATION = Object.freeze({
  email: 'tea@example.com',
  password: 'Chai#2026',
  display_name: '🍵 Чайный критик',
});

let db;
let server;
let baseUrl;

function listen(app) {
  return new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
}

async function closeServer(instance) {
  instance.closeAllConnections();
  await new Promise((resolve) => instance.close(resolve));
}

beforeEach(async () => {
  db = createTestDb();
  server = await listen(createApp({ db, secureCookies: false }));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  await closeServer(server);
  db.close();
});

async function request(path, { method = 'GET', json, rawBody, cookie } = {}) {
  const headers = {};

  if (cookie) {
    headers.Cookie = cookie;
  }

  let body;

  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = rawBody;
  }

  const response = await fetch(baseUrl + path, { method, headers, body });
  const text = await response.text();
  let parsedBody = null;

  if (text !== '') {
    try {
      parsedBody = JSON.parse(text);
    } catch {
      parsedBody = text;
    }
  }

  return {
    status: response.status,
    setCookies: response.headers.getSetCookie(),
    body: parsedBody,
    text,
  };
}

async function register(overrides = {}) {
  return request('/api/auth/register', {
    method: 'POST',
    json: { ...VALID_REGISTRATION, ...overrides },
  });
}

function readSessionCookie(response) {
  const header = response.setCookies.find((value) => value.startsWith('sid='));
  assert.ok(header, 'ожидался Set-Cookie с cookie sid');

  const pair = header.split(';')[0];
  return { header, pair, token: pair.slice('sid='.length) };
}

function assertCookieAttributes(header, { secure = false, cleared = false } = {}) {
  assert.match(header, /^sid=/);
  assert.match(header, /;\s*Path=\/(?:;|$)/);
  assert.match(header, /;\s*HttpOnly(?:;|$)/);
  assert.match(header, /;\s*SameSite=Lax(?:;|$)/);
  assert.match(header, cleared ? /;\s*Max-Age=0(?:;|$)/ : /;\s*Max-Age=2592000(?:;|$)/);
  assert.doesNotMatch(header, /;\s*Domain=/i);

  if (secure) {
    assert.match(header, /;\s*Secure(?:;|$)/);
  } else {
    assert.doesNotMatch(header, /;\s*Secure(?:;|$)/);
  }
}

describe('POST /api/auth/register', () => {
  it('создаёт пользователя, хеширует пароль, открывает сессию и сразу пускает в /api/me', async () => {
    const before = Date.now();
    const response = await register({
      email: '  Tea@Example.COM  ',
      display_name: '  🍵 Чайный критик  ',
    });
    const after = Date.now();
    const { body } = response;

    assert.equal(response.status, 201);
    assert.deepEqual(Object.keys(body), ['id', 'email', 'display_name', 'role', 'created_at']);
    assert.ok(Number.isInteger(body.id) && body.id > 0);
    assert.equal(body.email, 'tea@example.com');
    assert.equal(body.display_name, '🍵 Чайный критик');
    assert.equal(body.role, 'user');
    assert.match(body.created_at, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.equal('password_hash' in body, false);
    assert.equal(response.text.includes(VALID_REGISTRATION.password), false);
    assert.equal(response.text.includes('password_hash'), false);

    const { header, pair, token } = readSessionCookie(response);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assertCookieAttributes(header);

    const user = db
      .prepare('SELECT email, password_hash, display_name, role FROM users WHERE id = ?')
      .get(body.id);
    assert.equal(user.email, 'tea@example.com');
    assert.equal(user.display_name, '🍵 Чайный критик');
    assert.equal(user.role, 'user');
    assert.match(user.password_hash, /^scrypt\$16384\$8\$1\$/);
    assert.equal(user.password_hash.includes(VALID_REGISTRATION.password), false);
    assert.equal(await verifyPassword(VALID_REGISTRATION.password, user.password_hash), true);

    const sessions = db.prepare('SELECT * FROM sessions WHERE user_id = ?').all(body.id);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].token_hash, hashSessionToken(token));
    assert.equal(sessions[0].token_hash, createHash('sha256').update(token).digest('hex'));
    assert.notEqual(sessions[0].token_hash, token);
    assert.equal(sessions[0].token_hash.includes(token), false);

    const expiresAt = Date.parse(sessions[0].expires_at);
    assert.ok(expiresAt >= before + SESSION_TTL_MS);
    assert.ok(expiresAt <= after + SESSION_TTL_MS);
    assert.equal(sessions[0].expires_at, new Date(expiresAt).toISOString());

    const me = await request('/api/me', { cookie: pair });
    assert.equal(me.status, 200);
    assert.deepEqual(me.body, body);
  });

  it('не позволяет назначить роль через тело регистрации', async () => {
    const response = await register({ role: 'admin', is_admin: true });

    assert.equal(response.status, 201);
    assert.equal(response.body.role, 'user');

    const row = db.prepare('SELECT role FROM users WHERE id = ?').get(response.body.id);
    assert.equal(row.role, 'user');
  });

  it('отклоняет дубль нормализованного email с 409 и не создаёт вторую сессию', async () => {
    const first = await register();
    assert.equal(first.status, 201);

    const second = await register({
      email: '  TEA@Example.COM  ',
      display_name: 'Другой пользователь',
    });

    assert.equal(second.status, 409);
    assert.deepEqual(second.body, { error: 'Email уже зарегистрирован' });
    assert.equal(second.setCookies.length, 0);
    assert.equal(db.prepare('SELECT count(*) AS count FROM users').get().count, 1);
    assert.equal(db.prepare('SELECT count(*) AS count FROM sessions').get().count, 1);
  });

  it('отклоняет дубль display_name после trim с 409 и не создаёт вторую сессию', async () => {
    const first = await register({
      email: 'first@example.com',
      display_name: '  Чайка  ',
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.display_name, 'Чайка');

    const second = await register({
      email: 'second@example.com',
      display_name: 'Чайка',
    });

    assert.equal(second.status, 409);
    assert.deepEqual(second.body, { error: 'Отображаемое имя уже занято' });
    assert.equal(second.setCookies.length, 0);
    assert.equal(db.prepare('SELECT count(*) AS count FROM users').get().count, 1);
    assert.equal(db.prepare('SELECT count(*) AS count FROM sessions').get().count, 1);
  });

  it('разрешает ники, различающиеся регистром, Unicode-нормализацией и эмодзи', async () => {
    const names = [
      ['case-lower@example.com', 'чайка'],
      ['case-upper@example.com', 'ЧАЙКА'],
      ['nfc@example.com', 'й'],
      ['nfd@example.com', 'и\u0306'],
      ['emoji@example.com', '🍵'],
      ['kaomoji@example.com', '(￣▽￣)ノ'],
    ];

    for (const [email, displayName] of names) {
      const response = await register({ email, display_name: displayName });
      assert.equal(response.status, 201, displayName);
      assert.equal(response.body.display_name, displayName);
    }

    assert.equal(db.prepare('SELECT count(*) AS count FROM users').get().count, names.length);
  });

  it('возвращает 400 для невалидных полей и ничего не пишет в БД', async () => {
    const cases = [
      [{ email: 'not-an-email' }, 'Некорректный email'],
      [{ email: `${'a'.repeat(243)}@example.com` }, 'Некорректный email'],
      [{ email: undefined }, 'Некорректный email'],
      [{ password: 'Chai2026' }, 'Некорректный пароль'],
      [{ password: `${'Aa1!' + 'a'.repeat(61)}` }, 'Некорректный пароль'],
      [{ password: ' Chai#2026' }, 'Некорректный пароль'],
      [{ display_name: '   ' }, 'Некорректное отображаемое имя'],
      [{ display_name: '🍵'.repeat(51) }, 'Некорректное отображаемое имя'],
    ];

    for (const [overrides, message] of cases) {
      const response = await register(overrides);
      assert.equal(response.status, 400, JSON.stringify(overrides));
      assert.deepEqual(response.body, { error: message });
      assert.equal(response.setCookies.length, 0);
    }

    assert.equal(db.prepare('SELECT count(*) AS count FROM users').get().count, 0);
    assert.equal(db.prepare('SELECT count(*) AS count FROM sessions').get().count, 0);
  });

  it('отвечает 400 на битый JSON', async () => {
    const response = await request('/api/auth/register', {
      method: 'POST',
      rawBody: '{"email":',
    });

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: 'Некорректный запрос' });
    assert.equal(db.prepare('SELECT count(*) AS count FROM users').get().count, 0);
  });
});

describe('POST /api/auth/login', () => {
  it('нормализует email, создаёт новую независимую сессию и не удаляет старую', async () => {
    const registered = await register();
    const first = readSessionCookie(registered);

    const response = await request('/api/auth/login', {
      method: 'POST',
      json: { email: '  TEA@Example.COM  ', password: VALID_REGISTRATION.password },
    });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, registered.body);
    assert.equal(response.text.includes('password_hash'), false);

    const second = readSessionCookie(response);
    assertCookieAttributes(second.header);
    assert.notEqual(second.token, first.token);

    const sessions = db
      .prepare('SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY id')
      .all(registered.body.id);
    assert.equal(sessions.length, 2);
    assert.deepEqual(
      sessions.map((row) => row.token_hash),
      [hashSessionToken(first.token), hashSessionToken(second.token)],
    );

    for (const cookie of [first.pair, second.pair]) {
      const me = await request('/api/me', { cookie });
      assert.equal(me.status, 200);
      assert.deepEqual(me.body, registered.body);
    }
  });

  it('отклоняет неверный пароль единым 401 и не ставит cookie', async () => {
    await register();
    const sessionsBefore = db.prepare('SELECT count(*) AS count FROM sessions').get().count;

    for (const password of ['wrong', ' Chai#2026', 'chai#2026', 'Chai#2026 ']) {
      const response = await request('/api/auth/login', {
        method: 'POST',
        json: { email: VALID_REGISTRATION.email, password },
      });

      assert.equal(response.status, 401, password);
      assert.deepEqual(response.body, { error: 'Неверный email или пароль' });
      assert.equal(response.setCookies.length, 0);
    }

    assert.equal(db.prepare('SELECT count(*) AS count FROM sessions').get().count, sessionsBefore);
  });

  it('отвечает тем же 401 для несуществующего или некорректного email', async () => {
    for (const email of ['nobody@example.com', 'not-an-email']) {
      const response = await request('/api/auth/login', {
        method: 'POST',
        json: { email, password: 'Chai#2026' },
      });

      assert.equal(response.status, 401);
      assert.deepEqual(response.body, { error: 'Неверный email или пароль' });
      assert.equal(response.setCookies.length, 0);
    }

    assert.equal(db.prepare('SELECT count(*) AS count FROM sessions').get().count, 0);
  });

  it('требует непустые строки email и пароля', async () => {
    const bodies = [
      undefined,
      {},
      { email: VALID_REGISTRATION.email },
      { password: VALID_REGISTRATION.password },
      { email: '   ', password: VALID_REGISTRATION.password },
      { email: VALID_REGISTRATION.email, password: '' },
      { email: 42, password: VALID_REGISTRATION.password },
      { email: VALID_REGISTRATION.email, password: 42 },
    ];

    for (const body of bodies) {
      const response = await request('/api/auth/login', {
        method: 'POST',
        ...(body === undefined ? {} : { json: body }),
      });

      assert.equal(response.status, 400, JSON.stringify(body));
      assert.deepEqual(response.body, { error: 'Некорректные данные для входа' });
      assert.equal(response.setCookies.length, 0);
    }
  });
});

describe('GET /api/me', () => {
  it('отвечает 401 без cookie, с неизвестной или некорректной cookie', async () => {
    const cases = [
      undefined,
      `sid=${'a'.repeat(43)}`,
      'sid=short',
      'sid=%E0%A4%A',
      'foo=bar; other=1',
    ];

    for (const cookie of cases) {
      const response = await request('/api/me', { cookie });
      assert.equal(response.status, 401, String(cookie));
      assert.deepEqual(response.body, { error: 'Требуется вход' });
      assert.equal(response.setCookies.length, 0);
    }
  });

  it('находит sid среди других cookie и не продлевает сессию', async () => {
    const registered = await register();
    const { pair } = readSessionCookie(registered);
    const before = db.prepare('SELECT expires_at, created_at FROM sessions').get();

    const response = await request('/api/me', {
      cookie: `foo=bar; ${pair}; baz=qux`,
    });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, registered.body);
    assert.equal(response.setCookies.length, 0);

    const after = db.prepare('SELECT expires_at, created_at FROM sessions').get();
    assert.deepEqual(after, before);
  });

  it('отвечает 401 для истёкшей сессии', async () => {
    const registered = await register();
    const { pair } = readSessionCookie(registered);
    db.prepare('UPDATE sessions SET expires_at = ?').run(new Date(Date.now() - 1000).toISOString());

    const response = await request('/api/me', { cookie: pair });

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { error: 'Требуется вход' });
    assert.equal(response.setCookies.length, 0);
  });
});

describe('POST /api/auth/logout', () => {
  it('удаляет только текущую сессию, очищает cookie и оставляет вход с другого устройства', async () => {
    const registered = await register();
    const first = readSessionCookie(registered);

    const loggedIn = await request('/api/auth/login', {
      method: 'POST',
      json: { email: VALID_REGISTRATION.email, password: VALID_REGISTRATION.password },
    });
    const second = readSessionCookie(loggedIn);

    const logout = await request('/api/auth/logout', {
      method: 'POST',
      cookie: first.pair,
    });

    assert.equal(logout.status, 204);
    assert.equal(logout.text, '');
    assert.equal(logout.setCookies.length, 1);
    const cleared = logout.setCookies[0];
    assert.equal(cleared.startsWith('sid=;'), true);
    assertCookieAttributes(cleared, { cleared: true });

    const remaining = db.prepare('SELECT token_hash FROM sessions').all();
    assert.deepEqual(
      remaining.map((row) => row.token_hash),
      [hashSessionToken(second.token)],
    );

    const oldSession = await request('/api/me', { cookie: first.pair });
    assert.equal(oldSession.status, 401);

    const otherSession = await request('/api/me', { cookie: second.pair });
    assert.equal(otherSession.status, 200);
    assert.deepEqual(otherSession.body, registered.body);
  });

  it('идемпотентно отвечает 204 без cookie и с неизвестным токеном', async () => {
    for (const cookie of [undefined, `sid=${'b'.repeat(43)}`, 'sid=bad', 'foo=bar']) {
      const response = await request('/api/auth/logout', { method: 'POST', cookie });

      assert.equal(response.status, 204, String(cookie));
      assert.equal(response.text, '');
      assert.equal(response.setCookies.length, 1);
      assert.equal(response.setCookies[0].startsWith('sid=;'), true);
      assertCookieAttributes(response.setCookies[0], { cleared: true });
    }
  });

  it('очищает cookie и удаляет запись даже у истёкшей сессии', async () => {
    const registered = await register();
    const { pair } = readSessionCookie(registered);
    db.prepare('UPDATE sessions SET expires_at = ?').run(new Date(Date.now() - 1000).toISOString());

    const response = await request('/api/auth/logout', { method: 'POST', cookie: pair });

    assert.equal(response.status, 204);
    assert.equal(response.text, '');
    assertCookieAttributes(response.setCookies[0], { cleared: true });
    assert.equal(db.prepare('SELECT count(*) AS count FROM sessions').get().count, 0);
  });
});

describe('атрибут Secure в production', () => {
  it('ставит и очищает cookie с Secure, когда secureCookies включён', async () => {
    const secureServer = await listen(createApp({ db, secureCookies: true }));
    const secureUrl = `http://127.0.0.1:${secureServer.address().port}`;

    try {
      const registered = await fetch(`${secureUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_REGISTRATION),
      });
      assert.equal(registered.status, 201);

      const cookie = registered.headers.getSetCookie().find((value) => value.startsWith('sid='));
      assert.ok(cookie);
      assertCookieAttributes(cookie, { secure: true });

      const loggedOut = await fetch(`${secureUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookie.split(';')[0] },
      });
      assert.equal(loggedOut.status, 204);

      const cleared = loggedOut.headers.getSetCookie().find((value) => value.startsWith('sid='));
      assert.ok(cleared);
      assertCookieAttributes(cleared, { secure: true, cleared: true });
    } finally {
      await closeServer(secureServer);
    }
  });
});
