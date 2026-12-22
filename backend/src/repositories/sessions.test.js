import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, addUser } from '../db/testing.js';
import {
  createSession,
  getActiveSessionByTokenHash,
  deleteSessionByTokenHash,
  deleteExpiredSessions,
} from './sessions.js';

let db;
let userId;

const NOW = new Date('2026-12-23T10:00:00.000Z');
const TOKEN_HASH = 'a'.repeat(64);
const FUTURE = new Date(NOW.getTime() + 60_000);
const PAST = new Date(NOW.getTime() - 60_000);

beforeEach(() => {
  db = createTestDb();
  userId = addUser(db);
});

afterEach(() => {
  db.close();
});

describe('репозиторий сессий', () => {
  it('создаёт сессию и возвращает её id', () => {
    const id = createSession(db, { userId, tokenHash: TOKEN_HASH, expiresAt: FUTURE });

    assert.ok(Number.isInteger(id) && id > 0);

    const row = db
      .prepare('SELECT user_id, token_hash, expires_at, created_at FROM sessions WHERE id = ?')
      .get(id);

    assert.equal(row.user_id, userId);
    assert.equal(row.token_hash, TOKEN_HASH);
    assert.equal(row.expires_at, FUTURE.toISOString());
    assert.ok(row.created_at);
  });

  it('находит действующую сессию по хешу токена', () => {
    createSession(db, { userId, tokenHash: TOKEN_HASH, expiresAt: FUTURE });

    const session = getActiveSessionByTokenHash(db, TOKEN_HASH, NOW);

    assert.ok(session);
    assert.equal(session.user_id, userId);
    assert.equal(session.expires_at, FUTURE.toISOString());
    assert.equal(getActiveSessionByTokenHash(db, 'b'.repeat(64), NOW), undefined);
  });

  it('не считает активной истёкшую сессию и сессию ровно в момент окончания срока', () => {
    createSession(db, { userId, tokenHash: 'c'.repeat(64), expiresAt: PAST });
    createSession(db, { userId, tokenHash: 'd'.repeat(64), expiresAt: NOW });

    assert.equal(getActiveSessionByTokenHash(db, 'c'.repeat(64), NOW), undefined);
    assert.equal(getActiveSessionByTokenHash(db, 'd'.repeat(64), NOW), undefined);
  });

  it('удаляет сессию по хешу токена', () => {
    createSession(db, { userId, tokenHash: TOKEN_HASH, expiresAt: FUTURE });

    assert.equal(deleteSessionByTokenHash(db, TOKEN_HASH), true);
    assert.equal(getActiveSessionByTokenHash(db, TOKEN_HASH, NOW), undefined);
    assert.equal(deleteSessionByTokenHash(db, TOKEN_HASH), false);
  });

  it('очищает только истёкшие сессии', () => {
    createSession(db, { userId, tokenHash: '1'.repeat(64), expiresAt: PAST });
    createSession(db, { userId, tokenHash: '2'.repeat(64), expiresAt: FUTURE });

    assert.equal(deleteExpiredSessions(db, NOW), 1);
    assert.equal(getActiveSessionByTokenHash(db, '1'.repeat(64), NOW), undefined);
    assert.ok(getActiveSessionByTokenHash(db, '2'.repeat(64), NOW));

    const { count } = db.prepare('SELECT count(*) AS count FROM sessions').get();
    assert.equal(count, 1);
  });

  it('принимает expiresAt как ISO-строку и отклоняет некорректную дату', () => {
    createSession(db, { userId, tokenHash: TOKEN_HASH, expiresAt: FUTURE.toISOString() });
    assert.ok(getActiveSessionByTokenHash(db, TOKEN_HASH, NOW));

    assert.throws(
      () => createSession(db, { userId, tokenHash: 'e'.repeat(64), expiresAt: 'not-a-date' }),
      TypeError,
    );
    assert.throws(() => getActiveSessionByTokenHash(db, TOKEN_HASH, 'not-a-date'), TypeError);
  });
});
