import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from '../db/testing.js';
import { createUser, findUserByEmail, getUserById } from './users.js';

let db;

beforeEach(() => {
  db = createTestDb();
});

afterEach(() => {
  db.close();
});

describe('репозиторий пользователей', () => {
  it('создаёт пользователя с ролью user и возвращает публичные поля без хеша', () => {
    const user = createUser(db, {
      email: 'tea@example.com',
      passwordHash: 'scrypt$test$hash',
      displayName: '🍵 Чайный критик',
    });

    assert.ok(Number.isInteger(user.id) && user.id > 0);
    assert.deepEqual(Object.keys(user), ['id', 'email', 'display_name', 'role', 'created_at']);
    assert.equal(user.email, 'tea@example.com');
    assert.equal(user.display_name, '🍵 Чайный критик');
    assert.equal(user.role, 'user');
    assert.ok(user.created_at);
    assert.equal('password_hash' in user, false);

    const row = db
      .prepare('SELECT password_hash, display_name, role FROM users WHERE id = ?')
      .get(user.id);
    assert.equal(row.password_hash, 'scrypt$test$hash');
    assert.equal(row.display_name, '🍵 Чайный критик');
    assert.equal(row.role, 'user');
  });

  it('находит публичные данные по id и возвращает undefined для несуществующего', () => {
    const created = createUser(db, {
      email: 'tea@example.com',
      passwordHash: 'hash',
      displayName: 'Тестовое имя',
    });

    const user = getUserById(db, created.id);
    assert.deepEqual({ ...user }, { ...created });
    assert.equal('password_hash' in user, false);
    assert.equal(getUserById(db, 99999), undefined);
  });

  it('находит пользователя по email без учёта регистра и отдаёт хеш только для входа', () => {
    const created = createUser(db, {
      email: 'tea@example.com',
      passwordHash: 'scrypt$test$hash',
      displayName: 'Тестовое имя',
    });

    const found = findUserByEmail(db, 'TEA@EXAMPLE.COM');
    assert.equal(found.id, created.id);
    assert.equal(found.password_hash, 'scrypt$test$hash');
    assert.equal(findUserByEmail(db, 'nobody@example.com'), undefined);
  });

  it('не допускает дубль email без учёта регистра', () => {
    createUser(db, {
      email: 'tea@example.com',
      passwordHash: 'hash-1',
      displayName: 'Первый',
    });

    assert.throws(
      () =>
        createUser(db, {
          email: 'Tea@Example.com',
          passwordHash: 'hash-2',
          displayName: 'Второй',
        }),
      (error) => error.errcode === 2067,
    );

    const { count } = db.prepare('SELECT count(*) AS count FROM users').get();
    assert.equal(count, 1);
  });

  it('не допускает дубль display_name, но различает регистр и Unicode-нормализацию', () => {
    createUser(db, {
      email: 'first@example.com',
      passwordHash: 'hash',
      displayName: 'Чайка',
    });

    assert.throws(
      () =>
        createUser(db, {
          email: 'second@example.com',
          passwordHash: 'hash',
          displayName: 'Чайка',
        }),
      (error) =>
        error.errcode === 2067 &&
        error.message.includes('UNIQUE constraint failed: users.display_name'),
    );

    assert.doesNotThrow(() =>
      createUser(db, {
        email: 'second@example.com',
        passwordHash: 'hash',
        displayName: 'чайка',
      }),
    );
    assert.doesNotThrow(() =>
      createUser(db, { email: 'nfc@example.com', passwordHash: 'hash', displayName: 'й' }),
    );
    assert.doesNotThrow(() =>
      createUser(db, {
        email: 'nfd@example.com',
        passwordHash: 'hash',
        displayName: 'и\u0306',
      }),
    );
  });

  it('позволяет явно создать администратора', () => {
    const admin = createUser(db, {
      email: 'admin@example.com',
      passwordHash: 'hash',
      displayName: 'Администратор',
      role: 'admin',
    });

    assert.equal(admin.role, 'admin');
  });
});
