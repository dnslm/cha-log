import express from 'express';
import { errorHandler, notFoundHandler } from './errors.js';
import { createAuthRouter } from './routes/auth.js';
import { createCategoriesRouter } from './routes/categories.js';
import { createDictionariesRouter } from './routes/dictionaries.js';
import { createTeasRouter } from './routes/teas.js';

// собирает приложение
// бд передаётся снаружи:
// сервер получает настоящую, а тесты свою в памяти
// secureCookies по умолчанию включается в production; тесты могут передать явно
export function createApp({ db, secureCookies = process.env.NODE_ENV === 'production' } = {}) {
  if (!db) {
    throw new Error('createApp: не передана база данных');
  }

  const app = express();

  // учит сервер читать JSON из тела запроса (пригодится для POST и PATCH)
  app.use(express.json());

  // маршрут: GET /health
  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', createAuthRouter(db, { secureCookies }));
  app.use('/api/categories', createCategoriesRouter(db));
  app.use('/api/teas', createTeasRouter(db));
  app.use('/api', createDictionariesRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
