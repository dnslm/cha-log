import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { addProducer, addRegion, createTestDb } from '../db/testing.js';
import { listBrewMethods, listProducers, listRegions } from './dictionaries.js';

let db;

beforeEach(() => {
  db = createTestDb();
});

afterEach(() => {
  db.close();
});

describe('репозиторий справочников', () => {
  it('возвращает регионы, отсортированные по названию', () => {
    addRegion(db, { name: 'Юньнань' });
    addRegion(db, { name: 'Алишань', country: 'Тайвань' });
    addRegion(db, { name: 'Фуцзянь' });

    const regions = listRegions(db);

    assert.deepEqual(
      regions.map((region) => region.name),
      ['Алишань', 'Фуцзянь', 'Юньнань'],
    );
    assert.deepEqual(Object.keys(regions[0]), ['id', 'name', 'province', 'country']);
  });

  it('возвращает производителей с регионом и без него', () => {
    const regionId = addRegion(db, { name: 'Юньнань' });
    addProducer(db, { name: 'Ферма без региона' });
    addProducer(db, { name: 'Ферма с регионом', regionId });

    const producers = listProducers(db);

    assert.deepEqual(
      producers.map((producer) => producer.name),
      ['Ферма без региона', 'Ферма с регионом'],
    );

    const withoutRegion = producers[0];
    const withRegion = producers[1];

    assert.equal(withoutRegion.region, null);
    assert.equal(withRegion.region.id, regionId);
    assert.equal(withRegion.region.name, 'Юньнань');
    assert.equal(withRegion.region.country, 'Китай');
    assert.deepEqual(Object.keys(withRegion), ['id', 'name', 'name_original', 'website', 'region']);
  });

  it('возвращает способы заварки, отсортированные по названию', () => {
    const methods = listBrewMethods(db);

    assert.ok(methods.length > 0);
    assert.equal(methods[0].name, 'Варка');
    assert.ok(methods.at(-1).name.startsWith('Настой'));
    assert.deepEqual(Object.keys(methods[0]), ['id', 'name', 'description']);
  });
});
