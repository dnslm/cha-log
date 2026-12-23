import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSessionToken, SESSION_COOKIE_NAME } from './session-cookie.js';

function makeRequest(cookieHeader) {
  return { headers: { cookie: cookieHeader } };
}

describe('чтение cookie сессии', () => {
  it('находит sid среди других cookie и не требует пробелов', () => {
    const token = 'a'.repeat(43);

    assert.equal(SESSION_COOKIE_NAME, 'sid');
    assert.equal(getSessionToken(makeRequest(`sid=${token}`)), token);
    assert.equal(getSessionToken(makeRequest(`foo=1; sid=${token}; bar=2`)), token);
    assert.equal(getSessionToken(makeRequest(`foo=1;sid=${token}`)), token);
  });

  it('возвращает undefined, если sid нет или заголовок не строка', () => {
    assert.equal(getSessionToken({ headers: {} }), undefined);
    assert.equal(getSessionToken({ headers: { cookie: undefined } }), undefined);
    assert.equal(getSessionToken(makeRequest('foo=1; bar=2')), undefined);
    assert.equal(getSessionToken(makeRequest('sid')), undefined);
    assert.equal(getSessionToken(makeRequest('other_sid=abc')), undefined);
  });

  it('отклоняет токен неверного формата и битое percent-кодирование', () => {
    assert.equal(getSessionToken(makeRequest('sid=short')), undefined);
    assert.equal(getSessionToken(makeRequest(`sid=${'a'.repeat(44)}`)), undefined);
    assert.equal(getSessionToken(makeRequest('sid=%E0%A4%A')), undefined);
    assert.equal(getSessionToken(makeRequest(`sid=${'a'.repeat(42)}%`)), undefined);
    assert.equal(
      getSessionToken(makeRequest(`sid=${encodeURIComponent('a'.repeat(43))}`)),
      'a'.repeat(43),
    );
  });
});
