import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { addRegion, addTasting, addTea, addUser, createTestDb } from '../db/testing.js';

let db;
let server;
let baseUrl;

// Перед каждым тестом: новая база в памяти и сервер на свободном порту.
beforeEach(async () => {
  db = createTestDb();
  const app = createApp({ db });

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

async function get(path) {
  const response = await fetch(baseUrl + path);
  return { status: response.status, body: await response.json() };
}

describe('GET /api/teas', () => {
  it('возвращает список чаёв с вложенными справочниками и агрегатами', async () => {
    const regionId = addRegion(db, { name: 'Алишань', country: 'Тайвань' });
    const teaId = addTea(db, { name: 'Тестовый улун', regionId, harvestYear: 2024 });
    const userId = addUser(db);
    addTasting(db, userId, teaId, { rating: 8 });

    const { status, body } = await get('/api/teas');

    assert.equal(status, 200);
    assert.ok(Array.isArray(body));
    assert.equal(body.length, 1);

    const [tea] = body;
    assert.equal(tea.id, teaId);
    assert.equal(tea.name, 'Тестовый улун');
    assert.equal(tea.category.name, 'Улун');
    assert.equal(tea.region.name, 'Алишань');
    assert.equal(tea.producer, null);
    assert.equal(tea.average_stars, 4);
    assert.equal(tea.rating_count, 1);
    assert.equal(tea.tasting_count, 1);
  });

  it('фильтрует по категории', async () => {
    addTea(db, { name: 'Улун для фильтра', category: 'Улун' });
    addTea(db, { name: 'Пуэр для фильтра', category: 'Пуэр' });
    const { id } = db.prepare("SELECT id FROM categories WHERE name = 'Пуэр'").get();

    const { status, body } = await get(`/api/teas?category_id=${id}`);

    assert.equal(status, 200);
    assert.deepEqual(
      body.map((tea) => tea.name),
      ['Пуэр для фильтра'],
    );
  });

  it('ищет по названию без учёта регистра', async () => {
    addTea(db, { name: 'Тестовый Улун' });
    addTea(db, { name: 'Зелёный чай' });

    const { status, body } = await get(`/api/teas?search=${encodeURIComponent('УЛУН')}`);

    assert.equal(status, 200);
    assert.deepEqual(
      body.map((tea) => tea.name),
      ['Тестовый Улун'],
    );
  });

  it('сортирует по рейтингу', async () => {
    const userId = addUser(db);
    const high = addTea(db, { name: 'Высокий рейтинг' });
    const low = addTea(db, { name: 'Низкий рейтинг' });
    addTasting(db, userId, high, { rating: 10 });
    addTasting(db, userId, low, { rating: 4 });

    const { status, body } = await get('/api/teas?sort=rating&order=desc');

    assert.equal(status, 200);
    assert.deepEqual(
      body.map((tea) => tea.name),
      ['Высокий рейтинг', 'Низкий рейтинг'],
    );
  });

  it('отвечает 400, если id фильтра не число', async () => {
    const { status, body } = await get('/api/teas?category_id=abc');

    assert.equal(status, 400);
    assert.deepEqual(body, { error: 'Некорректный параметр category_id' });
  });

  it('отвечает 400, если год вне диапазона', async () => {
    const { status, body } = await get('/api/teas?year=1800');

    assert.equal(status, 400);
    assert.deepEqual(body, { error: 'Некорректный год сбора' });
  });

  it('отвечает 400, если сортировка неизвестна', async () => {
    const { status, body } = await get('/api/teas?sort=price');

    assert.equal(status, 400);
    assert.deepEqual(body, { error: 'Некорректная сортировка' });
  });
});

describe('GET /api/teas/:id', () => {
  it('возвращает один чай', async () => {
    const teaId = addTea(db, { name: 'Да Хун Пао' });

    const { status, body } = await get(`/api/teas/${teaId}`);

    assert.equal(status, 200);
    assert.equal(body.id, teaId);
    assert.equal(body.name, 'Да Хун Пао');
  });

  it('отвечает 404, если чая нет', async () => {
    const { status, body } = await get('/api/teas/99999');

    assert.equal(status, 404);
    assert.deepEqual(body, { error: 'Чай не найден' });
  });

  it('отвечает 400, если id не число', async () => {
    const { status, body } = await get('/api/teas/abc');

    assert.equal(status, 400);
    assert.deepEqual(body, { error: 'Некорректный идентификатор' });
  });
});
