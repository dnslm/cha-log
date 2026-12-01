import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from '../db/testing.js';
import { getCategoryById, listCategories } from './categories.js';

let db;

beforeEach(() => {
  db = createTestDb();
});

afterEach(() => {
  db.close();
});

describe('репозиторий категорий', () => {
  it('возвращает категории, отсортированные по названию', () => {
    const names = listCategories(db).map((category) => category.name);

    assert.ok(names.length > 0);
    assert.deepEqual(names, [...names].sort());
  });

  it('возвращает категорию по id', () => {
    const { id } = db.prepare("SELECT id FROM categories WHERE name = 'Улун'").get();

    const category = getCategoryById(db, id);

    assert.equal(category.id, id);
    assert.equal(category.name, 'Улун');
  });

  it('возвращает undefined для несуществующего id', () => {
    assert.equal(getCategoryById(db, 99999), undefined);
  });
});
