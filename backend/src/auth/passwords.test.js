import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from './passwords.js';

describe('хеширование паролей', () => {
  it('создаёт строку scrypt без открытого пароля и проверяет его', async () => {
    const password = 'Чайная-пиала-2026';
    const hash = await hashPassword(password);
    const parts = hash.split('$');

    assert.equal(parts.length, 6);
    assert.equal(parts[0], 'scrypt');
    assert.equal(parts[1], '16384');
    assert.equal(parts[2], '8');
    assert.equal(parts[3], '1');
    assert.ok(parts[4].length > 0);
    assert.ok(parts[5].length > 0);
    assert.ok(!hash.includes(password));
    assert.equal(await verifyPassword(password, hash), true);
  });

  it('использует случайную соль: одинаковые пароли дают разные хеши', async () => {
    const first = await hashPassword('same-password');
    const second = await hashPassword('same-password');

    assert.notEqual(first, second);
    assert.equal(await verifyPassword('same-password', first), true);
    assert.equal(await verifyPassword('same-password', second), true);
  });

  it('отклоняет неверный пароль', async () => {
    const hash = await hashPassword('правильный-пароль');

    assert.equal(await verifyPassword('неправильный-пароль', hash), false);
    assert.equal(await verifyPassword('Правильный-пароль', hash), false);
  });

  it('возвращает false для повреждённого или чужого формата хеша', async () => {
    const hash = await hashPassword('secret');
    const [prefix, n, r, p, salt, key] = hash.split('$');
    const tamperedKey = `${key[0] === 'A' ? 'B' : 'A'}${key.slice(1)}`;

    const broken = [
      '',
      'not-a-hash',
      `bcrypt$${n}$${r}$${p}$${salt}$${key}`,
      hash.slice(0, -10),
      `${prefix}$0$${r}$${p}$${salt}$${key}`,
      `${prefix}$3$${r}$${p}$${salt}$${key}`,
      `${prefix}$1048576$32$${p}$${salt}$${key}`,
      `${prefix}$${n}$${r}$${p}$short$${key}`,
      `${prefix}$${n}$${r}$${p}$${salt}$!!!`,
      `${prefix}$${n}$${r}$${p}$${salt}$${tamperedKey}`,
      null,
    ];

    for (const candidate of broken) {
      assert.equal(
        await verifyPassword('secret', candidate),
        false,
        `должен отклонить: ${String(candidate)}`,
      );
    }
  });

  it('отклоняет нестроковый пароль', async () => {
    await assert.rejects(() => hashPassword(12345), TypeError);
    assert.equal(await verifyPassword(12345, 'scrypt$16384$8$1$c2FsdA$a2V5'), false);
  });
});
