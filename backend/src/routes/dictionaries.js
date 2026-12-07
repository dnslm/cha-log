import { Router } from 'express';
import { listBrewMethods, listProducers, listRegions } from '../repositories/dictionaries.js';

// маршруты справочников: регионы, производители и способы заварки
// здесь только работа с http - вызвать репозиторий и отправить ответ
export function createDictionariesRouter(db) {
  const router = Router();

  // GET /api/regions - все регионы по названию
  router.get('/regions', (req, res) => {
    res.json(listRegions(db));
  });

  // GET /api/producers - все производители вместе с регионом
  router.get('/producers', (req, res) => {
    res.json(listProducers(db));
  });

  // GET /api/brew-methods - все способы заварки по названию
  router.get('/brew-methods', (req, res) => {
    res.json(listBrewMethods(db));
  });

  return router;
}
