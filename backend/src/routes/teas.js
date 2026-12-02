import { Router } from 'express';
import { HttpError } from '../errors.js';
import { parseEnum, parseId, parseOptionalId, parseSearch, parseYear } from '../validation.js';
import { getTeaById, listTeas } from '../repositories/teas.js';

// маршруты каталога чаёв
// здесь только работа с http - прочитать запрос, вызвать репо, отправить ответ
export function createTeasRouter(db) {
  const router = Router();

  // GET /api/teas - список чаёв с фильтрами, поиском и сортировкой
  router.get('/', (req, res) => {
    const teas = listTeas(db, {
      categoryId: parseOptionalId(req.query.category_id, 'category_id'),
      regionId: parseOptionalId(req.query.region_id, 'region_id'),
      producerId: parseOptionalId(req.query.producer_id, 'producer_id'),
      year: parseYear(req.query.year),
      search: parseSearch(req.query.search),
      sort: parseEnum(
        req.query.sort,
        ['name', 'rating', 'tastings', 'year'],
        'Некорректная сортировка',
      ),
      order: parseEnum(req.query.order, ['asc', 'desc'], 'Некорректный порядок сортировки'),
    });

    res.json(teas);
  });

  // GET /api/teas/5 - один чай
  router.get('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const tea = getTeaById(db, id);

    if (!tea) {
      throw new HttpError(404, 'Чай не найден');
    }

    res.json(tea);
  });

  return router;
}
