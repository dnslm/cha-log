import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './connection.js';
import { runMigrations } from './migrations.js';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations');
const MIGRATIONS_BEFORE_005 = [
  '001_init.sql',
  '002_seed_dictionaries.sql',
  '003_tea_dataset_fields.sql',
  '004_sessions.sql',
];

let db;

beforeEach(() => {
  db = openDatabase(':memory:');
});

afterEach(() => {
  db.close();
});

describe('запуск миграций', () => {
  it('применяет все миграции из папки по порядку', () => {
    const applied = runMigrations(db);

    assert.deepEqual(applied, [
      '001_init.sql',
      '002_seed_dictionaries.sql',
      '003_tea_dataset_fields.sql',
      '004_sessions.sql',
      '005_unique_display_names.sql',
    ]);
  });

  it('запоминает применённые миграции в schema_migrations', () => {
    runMigrations(db);

    const versions = db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all()
      .map((row) => row.version);

    assert.deepEqual(versions, [
      '001_init.sql',
      '002_seed_dictionaries.sql',
      '003_tea_dataset_fields.sql',
      '004_sessions.sql',
      '005_unique_display_names.sql',
    ]);
  });

  it('при повторном запуске ничего не применяет', () => {
    runMigrations(db);

    assert.deepEqual(runMigrations(db), []);
  });
});

describe('миграция уникальности display_name при существующих дублях', () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'migrations-005-'));
    for (const file of MIGRATIONS_BEFORE_005) {
      copyFileSync(join(MIGRATIONS_DIR, file), join(dir, file));
    }
    runMigrations(db, dir);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('не применяется, откатывается и не удаляет или не переименовывает дубли', () => {
    const insert = db.prepare(
      `INSERT INTO users (email, password_hash, display_name)
       VALUES (?, 'hash', 'Чайка')`,
    );
    insert.run('first@example.com');
    insert.run('second@example.com');

    assert.throws(() => runMigrations(db), /005_unique_display_names\.sql/);

    const users = db.prepare('SELECT email, display_name FROM users ORDER BY id').all();
    assert.deepEqual(
      users.map((row) => ({ ...row })),
      [
        { email: 'first@example.com', display_name: 'Чайка' },
        { email: 'second@example.com', display_name: 'Чайка' },
      ],
    );

    const versions = db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all()
      .map((row) => row.version);
    assert.deepEqual(versions, MIGRATIONS_BEFORE_005);

    const index = db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'index' AND name = 'idx_users_display_name'`,
      )
      .get();
    assert.equal(index, undefined);
  });
});

describe('неудачная миграция', () => {
  let dir;

  beforeEach(() => {
    // временная папка с двумя миграциями: первая хорошая, вторая с ошибкой
    dir = mkdtempSync(join(tmpdir(), 'migrations-'));
    writeFileSync(
      join(dir, '001_ok.sql'),
      'CREATE TABLE ok_table (id INTEGER PRIMARY KEY) STRICT;',
    );
    writeFileSync(
      join(dir, '002_broken.sql'),
      `CREATE TABLE broken_table (id INTEGER PRIMARY KEY) STRICT;
       INSERT INTO table_that_does_not_exist VALUES (1);`,
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('выбрасывает ошибку с именем файла миграции', () => {
    assert.throws(() => runMigrations(db, dir), /002_broken\.sql/);
  });

  it('откатывает сломанную миграцию целиком и не отмечает её применённой', () => {
    assert.throws(() => runMigrations(db, dir));

    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .all()
      .map((row) => row.name);
    const versions = db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((row) => row.version);

    assert.ok(tables.includes('ok_table'), 'первая миграция должна остаться применённой');
    assert.ok(!tables.includes('broken_table'), 'таблица из сломанной миграции должна откатиться');
    assert.deepEqual(versions, ['001_ok.sql']);
  });
});
