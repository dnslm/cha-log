import { Router } from 'express';
import { HttpError } from '../errors.js';
import { parseId } from '../validation.js';
import { getCategoryById, listCategories } from '../repositories/categories.js';

// маршруты категорий
// здесь только работа с http -  прочитать запрос, вызвать репо, отправить ответ
export function createCategoriesRouter(db) {
  const router = Router();

  // GET /api/categories - список всех категорий
  router.get('/', (req, res) => {
    res.json(listCategories(db));
  });

  // GET /api/categories/5 - одна категория
  router.get('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const category = getCategoryById(db, id);

    if (!category) {
      throw new HttpError(404, 'Категория не найдена');
    }

    res.json(category);
  });

  return router;
}
