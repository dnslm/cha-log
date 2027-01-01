import { HttpError } from '../errors.js';
import { getCurrentUser } from './current-user.js';

// проверяет сессию и возвращает публичные поля пользователя из БД
// при отсутствии действующей сессии выбрасывает HttpError, который обработает errorHandler
function authenticate(db, req) {
  const user = getCurrentUser(db, req);

  if (!user) {
    throw new HttpError(401, 'Требуется вход');
  }

  return user;
}

// пускает дальше только пользователя с действующей сессией
// следующие обработчики получают его публичные поля в req.user, без password_hash
export function requireAuth(db) {
  return function requireAuthMiddleware(req, res, next) {
    req.user = authenticate(db, req);
    next();
  };
}

// пускает дальше только администратора, гость получает 401, обычный пользователь 403
// сам проверяет сессию, поэтому его можно ставить на маршрут без requireAuth.
export function requireAdmin(db) {
  return function requireAdminMiddleware(req, res, next) {
    const user = authenticate(db, req);

    if (user.role !== 'admin') {
      throw new HttpError(403, 'Вы не админ! :(');
    }

    req.user = user;
    next();
  };
}
