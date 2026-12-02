import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  addProducer,
  addRegion,
  addTasting,
  addTea,
  addUser,
  createTestDb,
} from '../db/testing.js';
import { getTeaById, listTeas } from './teas.js';

let db;

beforeEach(() => {
  db = createTestDb();
});

afterEach(() => {
  db.close();
});

describe('репозиторий чаёв', () => {
  it('возвращает чай с категорией, регионом, производителем и агрегатами', () => {
    const regionId = addRegion(db, { name: 'Алишань', country: 'Тайвань' });
    const producerId = addProducer(db, { name: 'Тестовая ферма', regionId });
    const teaId = addTea(db, {
      name: 'Тестовый улун',
      regionId,
      producerId,
      harvestYear: 2024,
    });
    const userId = addUser(db);

    addTasting(db, userId, teaId, { rating: 9 });
    addTasting(db, userId, teaId, { rating: 7 });

    const [tea] = listTeas(db, { search: 'Тестовый улун' });

    assert.equal(tea.id, teaId);
    assert.equal(tea.harvest_year, 2024);
    assert.equal(tea.category.name, 'Улун');
    assert.equal(tea.region.name, 'Алишань');
    assert.equal(tea.region.country, 'Тайвань');
    assert.equal(tea.producer.name, 'Тестовая ферма');
    assert.equal(tea.average_stars, 4);
    assert.equal(tea.rating_count, 2);
    assert.equal(tea.tasting_count, 2);
  });

  it('возвращает нулевые агрегаты, если дегустаций нет', () => {
    addTea(db, { name: 'Чай без дегустаций' });

    const [tea] = listTeas(db, { search: 'Чай без дегустаций' });

    assert.equal(tea.average_stars, null);
    assert.equal(tea.rating_count, 0);
    assert.equal(tea.tasting_count, 0);
  });

  it('фильтрует по категории, региону, производителю и году', () => {
    const alishan = addRegion(db, { name: 'Алишань', country: 'Тайвань' });
    const yunnan = addRegion(db, { name: 'Юньнань' });
    const farmA = addProducer(db, { name: 'Ферма А', regionId: alishan });
    const farmB = addProducer(db, { name: 'Ферма Б', regionId: yunnan });

    addTea(db, {
      name: 'Алишаньский улун',
      category: 'Улун',
      regionId: alishan,
      producerId: farmA,
      harvestYear: 2024,
    });
    addTea(db, {
      name: 'Юньнаньский пуэр',
      category: 'Пуэр',
      regionId: yunnan,
      producerId: farmB,
      harvestYear: 2020,
    });

    const puEr = db.prepare("SELECT id FROM categories WHERE name = 'Пуэр'").get();

    assert.deepEqual(
      listTeas(db, { categoryId: puEr.id }).map((tea) => tea.name),
      ['Юньнаньский пуэр'],
    );
    assert.deepEqual(
      listTeas(db, { regionId: alishan }).map((tea) => tea.name),
      ['Алишаньский улун'],
    );
    assert.deepEqual(
      listTeas(db, { producerId: farmA }).map((tea) => tea.name),
      ['Алишаньский улун'],
    );
    assert.deepEqual(
      listTeas(db, { year: 2020 }).map((tea) => tea.name),
      ['Юньнаньский пуэр'],
    );
  });

  it('ищет по названию без учёта регистра', () => {
    addTea(db, { name: 'Тестовый Улун' });
    addTea(db, { name: 'Зелёный чай' });

    assert.deepEqual(
      listTeas(db, { search: 'улун' }).map((tea) => tea.name),
      ['Тестовый Улун'],
    );
    assert.deepEqual(
      listTeas(db, { search: 'УЛУН' }).map((tea) => tea.name),
      ['Тестовый Улун'],
    );
  });

  it('считает символы % и _ обычным текстом в поиске', () => {
    addTea(db, { name: 'Сто процентов' });

    assert.deepEqual(listTeas(db, { search: '%' }), []);
    assert.deepEqual(listTeas(db, { search: '_' }), []);
  });

  it('сортирует по рейтингу и ставит чаи без оценок в конец', () => {
    const userId = addUser(db);
    const high = addTea(db, { name: 'Высокий рейтинг' });
    const low = addTea(db, { name: 'Низкий рейтинг' });
    addTea(db, { name: 'Без оценок' });

    addTasting(db, userId, high, { rating: 10 });
    addTasting(db, userId, low, { rating: 4 });

    assert.deepEqual(
      listTeas(db, { sort: 'rating', order: 'desc' }).map((tea) => tea.name),
      ['Высокий рейтинг', 'Низкий рейтинг', 'Без оценок'],
    );
    assert.deepEqual(
      listTeas(db, { sort: 'rating', order: 'asc' }).map((tea) => tea.name),
      ['Низкий рейтинг', 'Высокий рейтинг', 'Без оценок'],
    );
  });

  it('сортирует по числу дегустаций', () => {
    const userId = addUser(db);
    const popular = addTea(db, { name: 'Популярный' });
    const rare = addTea(db, { name: 'Редкий' });

    addTasting(db, userId, popular, { rating: 8 });
    addTasting(db, userId, popular, { rating: 8 });
    addTasting(db, userId, rare, { rating: 8 });

    assert.deepEqual(
      listTeas(db, { sort: 'tastings', order: 'desc' }).map((tea) => tea.name),
      ['Популярный', 'Редкий'],
    );
  });

  it('сортирует по году и ставит чаи без года в конец', () => {
    addTea(db, { name: 'Старый', harvestYear: 2015 });
    addTea(db, { name: 'Новый', harvestYear: 2024 });
    addTea(db, { name: 'Без года' });

    assert.deepEqual(
      listTeas(db, { sort: 'year', order: 'desc' }).map((tea) => tea.name),
      ['Новый', 'Старый', 'Без года'],
    );
  });

  it('возвращает чай по id и undefined для несуществующего', () => {
    const teaId = addTea(db, { name: 'Да Хун Пао' });

    const tea = getTeaById(db, teaId);

    assert.equal(tea.id, teaId);
    assert.equal(tea.name, 'Да Хун Пао');
    assert.equal(getTeaById(db, 99999), undefined);
  });
});
