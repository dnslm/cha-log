import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { createTestDb } from '../db/testing.js';

let db;
let server;
let baseUrl;

// Перед каждым тестом: новая база в памяти и сервер на свободном порту.
// Порт 0 означает «выбери любой свободный», поэтому тесты не конфликтуют с запущенным сервером.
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

// Отправляет GET-запрос и возвращает статус и тело ответа
async function get(path) {
  const response = await fetch(baseUrl + path);
  return { status: response.status, body: await response.json() };
}

describe('GET /health', () => {
  it('отвечает, что сервер жив', async () => {
    const { status, body } = await get('/health');

    assert.equal(status, 200);
    assert.deepEqual(body, { status: 'ok' });
  });
});

describe('GET /api/categories', () => {
  it('возвращает список категорий', async () => {
    const { status, body } = await get('/api/categories');

    assert.equal(status, 200);
    assert.ok(Array.isArray(body));
    assert.ok(body.some((category) => category.name === 'Улун'));
    assert.deepEqual(Object.keys(body[0]), ['id', 'name', 'description']);
  });
});

describe('GET /api/categories/:id', () => {
  it('возвращает одну категорию', async () => {
    const { id } = db.prepare("SELECT id FROM categories WHERE name = 'Пуэр'").get();

    const { status, body } = await get(`/api/categories/${id}`);

    assert.equal(status, 200);
    assert.equal(body.id, id);
    assert.equal(body.name, 'Пуэр');
  });

  it('отвечает 404, если категории нет', async () => {
    const { status, body } = await get('/api/categories/99999');

    assert.equal(status, 404);
    assert.deepEqual(body, { error: 'Категория не найдена' });
  });

  it('отвечает 400, если id не число', async () => {
    const { status, body } = await get('/api/categories/abc');

    assert.equal(status, 400);
    assert.deepEqual(body, { error: 'Некорректный идентификатор' });
  });
});

describe('неизвестный адрес', () => {
  it('отвечает 404 в формате JSON', async () => {
    const { status, body } = await get('/api/unknown');

    assert.equal(status, 404);
    assert.deepEqual(body, { error: 'Маршрут не найден' });
  });
});
