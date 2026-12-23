import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../errors.js';
import {
  normalizeDisplayName,
  normalizeEmail,
  parseLoginBody,
  parseRegistrationBody,
  validatePassword,
} from './credentials.js';

function assertBadRequest(callback, message) {
  assert.throws(callback, (error) => {
    assert.ok(error instanceof HttpError);
    assert.equal(error.status, 400);
    assert.equal(error.message, message);
    return true;
  });
}

describe('нормализация email', () => {
  it('обрезает пробелы по краям и приводит к нижнему регистру', () => {
    assert.equal(normalizeEmail('  Tea@Example.COM  '), 'tea@example.com');
  });

  it('принимает email длиной 254 символа и отклоняет длиннее', () => {
    const longest = `${'a'.repeat(242)}@example.com`;
    const tooLong = `${'a'.repeat(243)}@example.com`;

    assert.equal(longest.length, 254);
    assert.equal(normalizeEmail(longest), longest);
    assertBadRequest(() => normalizeEmail(tooLong), 'Некорректный email');
  });

  it('отклоняет нестроку и строки без базового формата', () => {
    for (const value of [
      undefined,
      null,
      123,
      {},
      '',
      '   ',
      'tea',
      'tea@',
      '@example.com',
      'tea@example',
      'tea @example.com',
      'tea@@example.com',
      'tea@example .com',
    ]) {
      assertBadRequest(() => normalizeEmail(value), 'Некорректный email');
    }
  });
});

describe('проверка пароля', () => {
  it('принимает пароль с обязательными классами и граничными длинами 8 и 64', () => {
    assert.equal(validatePassword('Chai#2026'), 'Chai#2026');
    assert.equal(validatePassword('Aa1!aaaa'), 'Aa1!aaaa');

    const longest = `Aa1!${'a'.repeat(60)}`;
    assert.equal(longest.length, 64);
    assert.equal(validatePassword(longest), longest);
  });

  it('принимает каждый спецсимвол из печатной ASCII-пунктуации', () => {
    const specials = `!"#$%&'()*+,-./:;<=>?@[\\]^_\`{|}~`;

    assert.equal(specials.length, 32);

    for (const special of specials) {
      const password = `Aa1${special}aaaa`;
      assert.equal(validatePassword(password), password, `должен принять символ ${special}`);
    }
  });

  it('отклоняет длину вне 8–64, отсутствие класса и недопустимые символы', () => {
    const invalidPasswords = [
      'Aa1!aaa',
      `Aa1!${'a'.repeat(61)}`,
      'chai#2026',
      'CHAI#2026',
      'Chai#tea',
      'Chai2026',
      'Chai #2026',
      ' Chai#2026',
      'Chai#2026 ',
      'Чай#2026',
      'Chai№2026',
      'Chai#2026\t',
      '',
      12345678,
      null,
      {},
    ];

    for (const password of invalidPasswords) {
      assertBadRequest(() => validatePassword(password), 'Некорректный пароль');
    }
  });
});

describe('нормализация display_name', () => {
  it('обрезает пробелы только по краям и сохраняет символы внутри', () => {
    assert.equal(normalizeDisplayName('  🍵 Чайный критик  '), '🍵 Чайный критик');
    assert.equal(normalizeDisplayName('  (￣▽￣)ノ  '), '(￣▽￣)ノ');
    assert.equal(normalizeDisplayName('Аня    и    чай'), 'Аня    и    чай');
  });

  it('считает длину в графемах: семейный эмодзи и combining-знак — по одному', () => {
    const family = '👨‍👩‍👧‍👦';
    const combining = 'e\u0301';

    assert.ok(family.length > 1);
    assert.equal(normalizeDisplayName(family.repeat(50)), family.repeat(50));
    assert.equal(normalizeDisplayName(combining.repeat(50)), combining.repeat(50));

    assertBadRequest(
      () => normalizeDisplayName(family.repeat(51)),
      'Некорректное отображаемое имя',
    );
    assertBadRequest(() => normalizeDisplayName('🍵'.repeat(51)), 'Некорректное отображаемое имя');
  });

  it('отклоняет пустое имя, одни пробелы и нестроку', () => {
    for (const value of ['', '   ', ' \t\n ', undefined, null, 42, {}, ['имя']]) {
      assertBadRequest(() => normalizeDisplayName(value), 'Некорректное отображаемое имя');
    }
  });
});

describe('разбор тел регистрации и входа', () => {
  it('регистрация берёт только три поля и нормализует их', () => {
    const parsed = parseRegistrationBody({
      email: '  Tea@Example.COM  ',
      password: 'Chai#2026',
      display_name: '  🍵 Чайный критик  ',
      role: 'admin',
    });

    assert.deepEqual(parsed, {
      email: 'tea@example.com',
      password: 'Chai#2026',
      displayName: '🍵 Чайный критик',
    });
  });

  it('регистрация отклоняет не объект и поля не того типа или формата', () => {
    for (const body of [undefined, null, [], 'строка', 42]) {
      assertBadRequest(() => parseRegistrationBody(body), 'Некорректные данные регистрации');
    }

    assertBadRequest(
      () =>
        parseRegistrationBody({
          email: 'tea@example.com',
          password: 'без-спецсимволов',
          display_name: 'Имя',
        }),
      'Некорректный пароль',
    );
    assertBadRequest(
      () =>
        parseRegistrationBody({
          email: 'tea@example.com',
          password: 'Chai#2026',
          display_name: '   ',
        }),
      'Некорректное отображаемое имя',
    );
  });

  it('вход нормализует email, но не проверяет формат email и состав пароля', () => {
    assert.deepEqual(parseLoginBody({ email: '  USER@Example.COM ', password: 'x' }), {
      email: 'user@example.com',
      password: 'x',
    });
    assert.deepEqual(parseLoginBody({ email: 'not-an-email', password: ' ' }), {
      email: 'not-an-email',
      password: ' ',
    });
  });

  it('вход требует email и пароль непустыми строками', () => {
    for (const body of [
      undefined,
      null,
      [],
      {},
      { email: 'tea@example.com' },
      { password: 'Chai#2026' },
      { email: '   ', password: 'Chai#2026' },
      { email: 'tea@example.com', password: '' },
      { email: 123, password: 'Chai#2026' },
      { email: 'tea@example.com', password: 123 },
    ]) {
      assertBadRequest(() => parseLoginBody(body), 'Некорректные данные для входа');
    }
  });
});
