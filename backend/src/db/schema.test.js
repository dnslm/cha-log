import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, addUser, addTea, addTasting } from './testing.js';

let db;

// перед каждым тестом создаём новую базу, после каждого закрываем
beforeEach(() => {
  db = createTestDb();
});

afterEach(() => {
  db.close();
});

function count(table) {
  return db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
}

function getCategoryId(name = 'Улун') {
  return db.prepare('SELECT id FROM categories WHERE name = ?').get(name).id;
}

describe('схема: таблицы и справочники', () => {
  it('создаёт все таблицы', () => {
    const tables = db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name`,
      )
      .all()
      .map((row) => row.name);

    assert.deepEqual(tables, [
      'brew_methods',
      'categories',
      'producers',
      'regions',
      'schema_migrations',
      'sessions',
      'tastings',
      'tea_suggestions',
      'teas',
      'users',
    ]);
  });

  it('заполняет справочники начальными значениями', () => {
    const categories = db
      .prepare('SELECT name FROM categories')
      .all()
      .map((row) => row.name);

    assert.ok(categories.includes('Улун'));
    assert.ok(categories.includes('Пуэр'));
    assert.ok(count('brew_methods') > 0);
  });
});

describe('схема: поля датасета', () => {
  it('добавляет в teas поля slug, name_en, oxidation_level, body и caffeine_level', () => {
    const columns = db
      .prepare('PRAGMA table_info(teas)')
      .all()
      .map((column) => column.name);

    assert.ok(columns.includes('slug'));
    assert.ok(columns.includes('name_en'));
    assert.ok(columns.includes('oxidation_level'));
    assert.ok(columns.includes('body'));
    assert.ok(columns.includes('caffeine_level'));
  });

  it('требует уникальный slug, но разрешает несколько NULL', () => {
    const categoryId = getCategoryId();

    db.prepare('INSERT INTO teas (name, category_id, slug) VALUES (?, ?, ?)').run(
      'Чай 1',
      categoryId,
      'same-slug',
    );

    assert.throws(
      () =>
        db
          .prepare('INSERT INTO teas (name, category_id, slug) VALUES (?, ?, ?)')
          .run('Чай 2', categoryId, 'same-slug'),
      /UNIQUE constraint failed/,
    );

    assert.doesNotThrow(() => {
      db.prepare('INSERT INTO teas (name, category_id) VALUES (?, ?)').run('Чай 3', categoryId);
      db.prepare('INSERT INTO teas (name, category_id) VALUES (?, ?)').run('Чай 4', categoryId);
    });
  });

  it('принимает допустимые значения полей датасета', () => {
    const categoryId = getCategoryId();

    assert.doesNotThrow(() => {
      db.prepare(
        `INSERT INTO teas
           (name, category_id, slug, name_en, oxidation_level, body, caffeine_level)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run('Тестовый чай', categoryId, 'test-tea', 'Test Tea', 0.5, 'medium', 'moderate');
    });
  });

  it('отклоняет oxidation_level вне диапазона 0–1', () => {
    const categoryId = getCategoryId();
    const insert = db.prepare(
      'INSERT INTO teas (name, category_id, oxidation_level) VALUES (?, ?, ?)',
    );

    assert.throws(() => insert.run('Чай 1', categoryId, -0.1), /CHECK constraint failed/);
    assert.throws(() => insert.run('Чай 2', categoryId, 1.1), /CHECK constraint failed/);
  });

  it('отклоняет неверный body', () => {
    const categoryId = getCategoryId();

    assert.throws(
      () =>
        db
          .prepare('INSERT INTO teas (name, category_id, body) VALUES (?, ?, ?)')
          .run('Чай', categoryId, 'strong'),
      /CHECK constraint failed/,
    );
  });

  it('отклоняет неверный caffeine_level', () => {
    const categoryId = getCategoryId();

    assert.throws(
      () =>
        db
          .prepare('INSERT INTO teas (name, category_id, caffeine_level) VALUES (?, ?, ?)')
          .run('Чай', categoryId, 'extreme'),
      /CHECK constraint failed/,
    );
  });
});

describe('схема: внешние ключи', () => {
  it('не даёт создать чай с несуществующей категорией', () => {
    assert.throws(
      () => db.exec(`INSERT INTO teas (name, category_id) VALUES ('Чай', 99999)`),
      /FOREIGN KEY constraint failed/,
    );
  });

  it('не даёт удалить чай, у которого есть дегустации (RESTRICT)', () => {
    const userId = addUser(db);
    const teaId = addTea(db);
    addTasting(db, userId, teaId);

    assert.throws(
      () => db.prepare('DELETE FROM teas WHERE id = ?').run(teaId),
      /FOREIGN KEY constraint failed/,
    );
  });

  it('не даёт удалить категорию, на которую есть ссылки (RESTRICT)', () => {
    addTea(db, { category: 'Улун' });

    assert.throws(
      () => db.exec(`DELETE FROM categories WHERE name = 'Улун'`),
      /FOREIGN KEY constraint failed/,
    );
  });

  it('удаляет дегустации и предложения вместе с пользователем (CASCADE)', () => {
    const userId = addUser(db);
    const teaId = addTea(db);
    addTasting(db, userId, teaId);
    db.prepare('INSERT INTO tea_suggestions (user_id, name) VALUES (?, ?)').run(
      userId,
      'Новый чай',
    );

    db.prepare('DELETE FROM users WHERE id = ?').run(userId);

    assert.equal(count('tastings'), 0);
    assert.equal(count('tea_suggestions'), 0);
  });

  it('обнуляет ссылку в предложении, если созданный чай удалён (SET NULL)', () => {
    const userId = addUser(db);
    const teaId = addTea(db);
    db.prepare('INSERT INTO tea_suggestions (user_id, name, created_tea_id) VALUES (?, ?, ?)').run(
      userId,
      'Новый чай',
      teaId,
    );

    db.prepare('DELETE FROM teas WHERE id = ?').run(teaId);

    const suggestion = db.prepare('SELECT created_tea_id FROM tea_suggestions').get();
    assert.equal(suggestion.created_tea_id, null);
  });
});

describe('схема: сессии', () => {
  it('хранит хеш токена, пользователя, срок жизни и дату создания', () => {
    const columns = db.prepare('PRAGMA table_info(sessions)').all();

    assert.deepEqual(
      columns.map((column) => column.name),
      ['id', 'token_hash', 'user_id', 'expires_at', 'created_at'],
    );

    const required = columns.filter((column) => !['id', 'created_at'].includes(column.name));
    assert.ok(required.every((column) => column.notnull === 1));
  });

  it('требует уникальный token_hash', () => {
    const userId = addUser(db);
    const insert = db.prepare(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    );
    const expiresAt = '2027-01-01T00:00:00.000Z';

    insert.run('same-token-hash', userId, expiresAt);
    assert.throws(
      () => insert.run('same-token-hash', userId, expiresAt),
      /UNIQUE constraint failed/,
    );
  });

  it('не даёт создать сессию для несуществующего пользователя', () => {
    assert.throws(
      () =>
        db
          .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
          .run('token-hash', 99999, '2027-01-01T00:00:00.000Z'),
      /FOREIGN KEY constraint failed/,
    );
  });

  it('удаляет сессии вместе с пользователем (CASCADE)', () => {
    const userId = addUser(db);
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
      'token-hash',
      userId,
      '2027-01-01T00:00:00.000Z',
    );

    db.prepare('DELETE FROM users WHERE id = ?').run(userId);

    assert.equal(count('sessions'), 0);
  });
});

describe('схема: пользователи', () => {
  it('считает email одинаковым без учёта регистра', () => {
    addUser(db, { email: 'Tea@Example.com' });

    assert.throws(() => addUser(db, { email: 'tea@example.com' }), /UNIQUE constraint failed/);
  });

  it('требует уникальный display_name, но различает регистр и Unicode-нормализацию', () => {
    addUser(db, { email: 'first@example.com', displayName: 'Чайка' });

    assert.throws(
      () => addUser(db, { email: 'second@example.com', displayName: 'Чайка' }),
      /UNIQUE constraint failed: users\.display_name/,
    );

    assert.doesNotThrow(() => addUser(db, { email: 'second@example.com', displayName: 'чайка' }));
    assert.doesNotThrow(() => addUser(db, { email: 'nfc@example.com', displayName: 'й' }));
    assert.doesNotThrow(() => addUser(db, { email: 'nfd@example.com', displayName: 'и\u0306' }));
  });

  it('допускает только роли user и admin', () => {
    assert.doesNotThrow(() => addUser(db, { email: 'a@example.com', role: 'admin' }));
    assert.throws(
      () => addUser(db, { email: 'b@example.com', role: 'boss' }),
      /CHECK constraint failed/,
    );
  });
});

describe('схема: дегустации', () => {
  let userId;
  let teaId;

  beforeEach(() => {
    userId = addUser(db);
    teaId = addTea(db);
  });

  it('принимает оценки от 1 до 10 и отсутствие оценки', () => {
    assert.doesNotThrow(() => addTasting(db, userId, teaId, { rating: 1 }));
    assert.doesNotThrow(() => addTasting(db, userId, teaId, { rating: 10 }));
    assert.doesNotThrow(() => addTasting(db, userId, teaId, { rating: null }));
  });

  it('отклоняет оценки вне диапазона 1–10', () => {
    assert.throws(() => addTasting(db, userId, teaId, { rating: 0 }), /CHECK constraint failed/);
    assert.throws(() => addTasting(db, userId, teaId, { rating: 11 }), /CHECK constraint failed/);
  });

  it('отклоняет температуру воды вне диапазона 0–100', () => {
    assert.throws(
      () => addTasting(db, userId, teaId, { waterTempC: -1 }),
      /CHECK constraint failed/,
    );
    assert.throws(
      () => addTasting(db, userId, teaId, { waterTempC: 101 }),
      /CHECK constraint failed/,
    );
  });

  it('отклоняет текст в числовом поле (режим STRICT)', () => {
    assert.throws(() => addTasting(db, userId, teaId, { waterTempC: 'горячая' }));
  });
});
