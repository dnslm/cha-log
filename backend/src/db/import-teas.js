import { readFileSync } from 'node:fs';
import { parse } from 'csv-parse/sync';

// путь считается от этого файла, а не от текущей папки запуска
export const DEFAULT_CSV_PATH = new URL('../../seeds/teas.csv', import.meta.url);

// в CSV категории записаны длинными названиями, в БД лежат короткие
const CATEGORY_BY_CSV_NAME = new Map([
  ['Улун', 'Улун'],
  ['Зелёный чай', 'Зелёный'],
  ['Красный чай', 'Красный'],
  ['Пуэр', 'Пуэр'],
  ['Белый чай', 'Белый'],
  ['Ароматизированный чай', 'Ароматизированный'],
  ['Тёмный чай', 'Тёмный'],
  ['Жёлтый чай', 'Жёлтый'],
]);

// эти регионы датасета находятся на Тайване, остальные считаем китайскими
const TAIWAN_REGIONS = new Set(['Алишань', 'Тайвань', 'Дун Дин']);

const BODY_VALUES = new Set(['light', 'light-medium', 'medium', 'medium-full', 'full']);
const CAFFEINE_VALUES = new Set(['low', 'moderate', 'high']);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class TeaImportError extends Error {
  constructor(row, message) {
    super(`Строка ${row}: ${message}`);
    this.name = 'TeaImportError';
    this.row = row;
  }
}

export function readTeaCsv(filePath = DEFAULT_CSV_PATH) {
  const content = readFileSync(filePath, 'utf8');

  return parse(content, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
}

function requiredText(value, field, row) {
  const text = String(value ?? '').trim();

  if (!text) {
    throw new TeaImportError(row, `поле ${field} пустое`);
  }

  return text;
}

function requiredEnum(value, allowed, field, row) {
  const text = requiredText(value, field, row);

  if (!allowed.has(text)) {
    throw new TeaImportError(row, `поле ${field} имеет недопустимое значение "${text}"`);
  }

  return text;
}

function parseOxidation(value, row) {
  const text = requiredText(value, 'oxidation_level', row);
  const number = Number(text);

  if (!Number.isFinite(number) || number < 0 || number > 1) {
    throw new TeaImportError(
      row,
      `oxidation_level должен быть числом от 0 до 1, получено "${text}"`,
    );
  }

  return number;
}

export function normalizeTeaRow(row, rowNumber = 2) {
  const slug = requiredText(row.id, 'id', rowNumber);

  if (!SLUG_PATTERN.test(slug)) {
    throw new TeaImportError(
      rowNumber,
      `id "${slug}" должен содержать только строчные латинские буквы, цифры и дефисы`,
    );
  }

  const categoryName = requiredText(row.category_ru, 'category_ru', rowNumber);
  const category = CATEGORY_BY_CSV_NAME.get(categoryName);

  if (!category) {
    throw new TeaImportError(rowNumber, `категория "${categoryName}" не найдена`);
  }

  const regionName = requiredText(row.region_ru, 'region_ru', rowNumber);

  return {
    rowNumber,
    slug,
    name: requiredText(row.name_ru, 'name_ru', rowNumber),
    nameOriginal: requiredText(row.name_zh, 'name_zh', rowNumber),
    nameEn: requiredText(row.name_en, 'name_en', rowNumber),
    category,
    regionName,
    country: TAIWAN_REGIONS.has(regionName) ? 'Тайвань' : 'Китай',
    description: requiredText(row.description_brief_ru, 'description_brief_ru', rowNumber),
    oxidationLevel: parseOxidation(row.oxidation_level, rowNumber),
    body: requiredEnum(row.body, BODY_VALUES, 'body', rowNumber),
    caffeineLevel: requiredEnum(row.caffeine_level, CAFFEINE_VALUES, 'caffeine_level', rowNumber),
  };
}

// проверяет все строки сразу и возвращает и валидные, и ошибки,
// чтобы в отчёте было видно не только первую проблему
export function validateTeaRows(rows) {
  const valid = [];
  const errors = [];
  const seenSlugs = new Set();

  rows.forEach((row, index) => {
    // строка 1 - заголовок CSV, поэтому данные начинаются со второй
    const rowNumber = index + 2;

    try {
      const tea = normalizeTeaRow(row, rowNumber);

      if (seenSlugs.has(tea.slug)) {
        throw new TeaImportError(rowNumber, `slug "${tea.slug}" повторяется`);
      }

      seenSlugs.add(tea.slug);
      valid.push(tea);
    } catch (error) {
      if (error instanceof TeaImportError) {
        errors.push(error);
      } else {
        throw error;
      }
    }
  });

  return { valid, errors };
}

function formatErrors(errors) {
  const lines = errors.map((error) => `- ${error.message}`);
  return `Не удалось импортировать каталог:\n${lines.join('\n')}`;
}

function withTransaction(db, fn) {
  db.exec('BEGIN');

  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function importTeas(db, rows) {
  const { valid, errors } = validateTeaRows(rows);

  if (errors.length > 0) {
    throw new Error(formatErrors(errors));
  }

  return withTransaction(db, () => {
    const categoryIds = new Map(
      db
        .prepare('SELECT id, name FROM categories')
        .all()
        .map((category) => [category.name, category.id]),
    );

    const existingSlugs = new Set(
      db
        .prepare('SELECT slug FROM teas WHERE slug IS NOT NULL')
        .all()
        .map((row) => row.slug),
    );

    const findRegion = db.prepare('SELECT id FROM regions WHERE name = ? AND country = ?');
    const insertRegion = db.prepare('INSERT INTO regions (name, country) VALUES (?, ?)');
    const upsertTea = db.prepare(`
      INSERT INTO teas (
        slug, name, name_original, name_en, category_id, region_id,
        description, oxidation_level, body, caffeine_level
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        name = excluded.name,
        name_original = excluded.name_original,
        name_en = excluded.name_en,
        category_id = excluded.category_id,
        region_id = excluded.region_id,
        description = excluded.description,
        oxidation_level = excluded.oxidation_level,
        body = excluded.body,
        caffeine_level = excluded.caffeine_level,
        updated_at = datetime('now')
    `);

    let inserted = 0;
    let updated = 0;

    for (const tea of valid) {
      const categoryId = categoryIds.get(tea.category);

      if (!categoryId) {
        throw new Error(`Категория "${tea.category}" не найдена в БД`);
      }

      let region = findRegion.get(tea.regionName, tea.country);

      if (!region) {
        insertRegion.run(tea.regionName, tea.country);
        region = findRegion.get(tea.regionName, tea.country);
      }

      const existed = existingSlugs.has(tea.slug);

      upsertTea.run(
        tea.slug,
        tea.name,
        tea.nameOriginal,
        tea.nameEn,
        categoryId,
        region.id,
        tea.description,
        tea.oxidationLevel,
        tea.body,
        tea.caffeineLevel,
      );

      if (existed) {
        updated += 1;
      } else {
        inserted += 1;
      }
    }

    return { inserted, updated, total: valid.length };
  });
}

export function importTeasFromFile(db, filePath = DEFAULT_CSV_PATH) {
  return importTeas(db, readTeaCsv(filePath));
}
