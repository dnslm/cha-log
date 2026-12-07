import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { addProducer, addRegion, createTestDb } from '../db/testing.js';

let db;
let server;
let baseUrl;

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

describe('GET /api/regions', () => {
  it('возвращает список регионов', async () => {
    addRegion(db, { name: 'Алишань', country: 'Тайвань' });

    const { status, body } = await get('/api/regions');

    assert.equal(status, 200);
    assert.equal(body.length, 1);
    assert.equal(body[0].name, 'Алишань');
    assert.equal(body[0].country, 'Тайвань');
    assert.deepEqual(Object.keys(body[0]), ['id', 'name', 'province', 'country']);
  });
});

describe('GET /api/producers', () => {
  it('возвращает производителей с вложенным регионом', async () => {
    const regionId = addRegion(db, { name: 'Юньнань' });
    addProducer(db, { name: 'Тестовая ферма', regionId });

    const { status, body } = await get('/api/producers');

    assert.equal(status, 200);
    assert.equal(body.length, 1);
    assert.equal(body[0].name, 'Тестовая ферма');
    assert.equal(body[0].region.id, regionId);
    assert.equal(body[0].region.name, 'Юньнань');
  });
});

describe('GET /api/brew-methods', () => {
  it('возвращает способы заварки по названию', async () => {
    const { status, body } = await get('/api/brew-methods');

    assert.equal(status, 200);
    assert.ok(body.length > 0);
    assert.equal(body[0].name, 'Варка');
    assert.ok(body.at(-1).name.startsWith('Настой'));
    assert.deepEqual(Object.keys(body[0]), ['id', 'name', 'description']);
  });
});
