import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSessionToken, hashSessionToken } from './session-tokens.js';

describe('токены серверных сессий', () => {
  it('создаёт URL-безопасный токен и его SHA-256 хеш', () => {
    const { token, tokenHash } = createSessionToken();

    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.match(tokenHash, /^[0-9a-f]{64}$/);
    assert.notEqual(tokenHash, token);
    assert.equal(tokenHash, createHash('sha256').update(token).digest('hex'));
    assert.equal(hashSessionToken(token), tokenHash);
  });

  it('не повторяет токены при новых вызовах', () => {
    const tokens = new Set(Array.from({ length: 10 }, () => createSessionToken().token));

    assert.equal(tokens.size, 10);
  });

  it('отклоняет нестроковый токен', () => {
    assert.throws(() => hashSessionToken(null), TypeError);
    assert.throws(() => hashSessionToken(123), TypeError);
  });
});
