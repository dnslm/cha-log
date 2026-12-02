import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestDb } from './testing.js';
import { DEFAULT_CSV_PATH, importTeas, importTeasFromFile, readTeaCsv } from './import-teas.js';

let db;

beforeEach(() => {
  db = createTestDb();
});

afterEach(() => {
  db.close();
});

function count(table) {
  return db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
}

function makeRow(overrides = {}) {
  return {
    id: 'test-oolong',
    name_zh: '测试乌龙',
    name_en: 'Test Oolong',
    name_ru: 'Тестовый улун',
    category: 'Oolong Tea',
    category_ru: 'Улун',
    region: 'Test Region',
    region_ru: 'Тестовый регион',
    caffeine_level: 'moderate',
    body: 'medium',
    oxidation_level: '0.5',
    flavor_primary: 'floral,butter',
    description_brief: 'Test description',
    description_brief_ru: 'Тестовое описание',
    tier: '1',
    ...overrides,
  };
}

function getTea(slug) {
  return db.prepare('SELECT * FROM teas WHERE slug = ?').get(slug);
}

describe('импорт каталога', () => {
  it('импортирует чай, создаёт регион и связывает справочники', () => {
    const report = importTeas(db, [makeRow()]);

    assert.deepEqual(report, { inserted: 1, updated: 0, total: 1 });

    const tea = getTea('test-oolong');
    assert.equal(tea.name, 'Тестовый улун');
    assert.equal(tea.name_original, '测试乌龙');
    assert.equal(tea.name_en, 'Test Oolong');
    assert.equal(tea.description, 'Тестовое описание');
    assert.equal(tea.oxidation_level, 0.5);
    assert.equal(tea.body, 'medium');
    assert.equal(tea.caffeine_level, 'moderate');
    assert.equal(tea.producer_id, null);
    assert.equal(tea.harvest_year, null);

    const category = db.prepare('SELECT name FROM categories WHERE id = ?').get(tea.category_id);
    assert.equal(category.name, 'Улун');

    const region = db
      .prepare('SELECT name, country, province FROM regions WHERE id = ?')
      .get(tea.region_id);
    assert.equal(region.name, 'Тестовый регион');
    assert.equal(region.country, 'Китай');
    assert.equal(region.province, null);
  });

  it('обновляет существующий чай и не создаёт дубликат', () => {
    importTeas(db, [makeRow()]);

    // эти поля импорт не трогает, их мог заполнить администратор
    db.prepare('UPDATE teas SET subtype = ?, harvest_year = ? WHERE slug = ?').run(
      'Тестовый подтип',
      2024,
      'test-oolong',
    );

    const report = importTeas(db, [makeRow({ name_ru: 'Обновлённый улун' })]);

    assert.deepEqual(report, { inserted: 0, updated: 1, total: 1 });
    assert.equal(count('teas'), 1);

    const tea = getTea('test-oolong');
    assert.equal(tea.name, 'Обновлённый улун');
    assert.equal(tea.subtype, 'Тестовый подтип');
    assert.equal(tea.harvest_year, 2024);
  });

  it('создаёт тайваньский регион с правильной страной', () => {
    importTeas(db, [makeRow({ id: 'taiwan-tea', region_ru: 'Алишань' })]);

    const tea = getTea('taiwan-tea');
    const region = db.prepare('SELECT name, country FROM regions WHERE id = ?').get(tea.region_id);

    assert.equal(region.name, 'Алишань');
    assert.equal(region.country, 'Тайвань');
  });

  it('возвращает ошибки по строкам и не меняет БД', () => {
    assert.throws(
      () =>
        importTeas(db, [
          makeRow(),
          makeRow({ id: 'bad-category', category_ru: 'Неизвестный чай' }),
          makeRow({ id: 'bad-oxidation', oxidation_level: '1.5' }),
        ]),
      (error) => {
        assert.match(error.message, /Строка 3: категория "Неизвестный чай" не найдена/);
        assert.match(error.message, /Строка 4: oxidation_level должен быть числом от 0 до 1/);
        return true;
      },
    );

    assert.equal(count('teas'), 0);
    assert.equal(count('regions'), 0);
  });

  it('ловит повторяющийся slug', () => {
    assert.throws(
      () => importTeas(db, [makeRow(), makeRow({ name_ru: 'Другой чай' })]),
      /Строка 3: slug "test-oolong" повторяется/,
    );

    assert.equal(count('teas'), 0);
  });

  it('проверяет body и caffeine_level', () => {
    assert.throws(
      () => importTeas(db, [makeRow({ id: 'bad-body', body: 'strong' })]),
      /поле body имеет недопустимое значение "strong"/,
    );

    assert.throws(
      () => importTeas(db, [makeRow({ id: 'bad-caffeine', caffeine_level: 'extreme' })]),
      /поле caffeine_level имеет недопустимое значение "extreme"/,
    );
  });
});

describe('чтение CSV', () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'teas-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('читает запятые и кавычки внутри полей', () => {
    const filePath = join(dir, 'teas.csv');
    const header =
      'id,name_zh,name_en,name_ru,category,category_ru,region,region_ru,caffeine_level,body,oxidation_level,flavor_primary,description_brief,description_brief_ru,tier';
    const line =
      'test-csv,测试,Test,Тест,Oolong Tea,Улун,Test,Тестовый,moderate,medium,0.5,"floral,butter","A, B","Описание, с запятой",1';

    writeFileSync(filePath, `${header}\n${line}\n`, 'utf8');

    const report = importTeasFromFile(db, filePath);
    const tea = getTea('test-csv');

    assert.deepEqual(report, { inserted: 1, updated: 0, total: 1 });
    assert.equal(tea.description, 'Описание, с запятой');
  });

  it('импортирует реальный датасет и повторный запуск не создаёт дубликаты', () => {
    const report = importTeasFromFile(db);

    assert.deepEqual(report, { inserted: 136, updated: 0, total: 136 });
    assert.equal(count('teas'), 136);
    assert.equal(count('categories'), 8);
    assert.equal(count('regions'), 34);

    const tea = db
      .prepare(
        `SELECT t.name, t.name_en, c.name AS category_name, r.name AS region_name, r.country
         FROM teas t
         JOIN categories c ON c.id = t.category_id
         JOIN regions r ON r.id = t.region_id
         WHERE t.slug = ?`,
      )
      .get('alishan-oolong');

    assert.equal(tea.name, 'Алишань Гаошань Улун');
    assert.equal(tea.name_en, 'Alishan High Mountain Oolong');
    assert.equal(tea.category_name, 'Улун');
    assert.equal(tea.region_name, 'Алишань');
    assert.equal(tea.country, 'Тайвань');

    const secondReport = importTeasFromFile(db);

    assert.deepEqual(secondReport, { inserted: 0, updated: 136, total: 136 });
    assert.equal(count('teas'), 136);
  });

  it('читает все 136 строк реального CSV', () => {
    const rows = readTeaCsv(DEFAULT_CSV_PATH);
    assert.equal(rows.length, 136);
  });
});
