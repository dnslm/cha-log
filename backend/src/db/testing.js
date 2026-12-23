// вспомогательные функции для тестов бд
// файл НЕ содержит тестов, поэтому `node --test` его не запускает.
import { openDatabase } from './connection.js';
import { runMigrations } from './migrations.js';

// новая пустая база в памяти с применёнными миграциями.
// каждый тест получает свою базу, поэтому тесты не влияют друг на друга.
export function createTestDb() {
  const db = openDatabase(':memory:');
  runMigrations(db);
  return db;
}

export function addUser(
  db,
  {
    email = 'user@example.com',
    role = 'user',
    displayName = `Тестовый пользователь ${email}`,
  } = {},
) {
  const result = db
    .prepare(
      `INSERT INTO users (email, password_hash, display_name, role)
       VALUES (?, 'hash', ?, ?)`,
    )
    .run(email, displayName, role);
  return Number(result.lastInsertRowid);
}

export function addRegion(
  db,
  { name = 'Тестовый регион', province = null, country = 'Китай' } = {},
) {
  const result = db
    .prepare('INSERT INTO regions (name, province, country) VALUES (?, ?, ?)')
    .run(name, province, country);
  return Number(result.lastInsertRowid);
}

export function addProducer(db, { name = 'Тестовый производитель', regionId = null } = {}) {
  const result = db
    .prepare('INSERT INTO producers (name, region_id) VALUES (?, ?)')
    .run(name, regionId);
  return Number(result.lastInsertRowid);
}

export function addTea(
  db,
  {
    name = 'Да Хун Пао',
    category = 'Улун',
    regionId = null,
    producerId = null,
    harvestYear = null,
  } = {},
) {
  const categoryId = db.prepare('SELECT id FROM categories WHERE name = ?').get(category).id;
  const result = db
    .prepare(
      `INSERT INTO teas (name, category_id, region_id, producer_id, harvest_year)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(name, categoryId, regionId, producerId, harvestYear);
  return Number(result.lastInsertRowid);
}

export function addTasting(db, userId, teaId, fields = {}) {
  const { brewedAt = '2026-01-01 10:00:00', waterTempC = 95, rating = null } = fields;
  const brewMethodId = db.prepare('SELECT id FROM brew_methods LIMIT 1').get().id;
  const result = db
    .prepare(
      `INSERT INTO tastings (user_id, tea_id, brew_method_id, brewed_at, water_temp_c, rating)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(userId, teaId, brewMethodId, brewedAt, waterTempC, rating);
  return Number(result.lastInsertRowid);
}
