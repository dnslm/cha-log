import { getActiveSessionByTokenHash } from '../repositories/sessions.js';
import { getUserById } from '../repositories/users.js';
import { getSessionToken } from './session-cookie.js';
import { hashSessionToken } from './session-tokens.js';

// возвращает публичные поля текущего пользователя по cookie sid
// или undefined, если cookie нет, токен неизвестен, сессия истекла или пользователь удалён
// используется guard'ами requireAuth и requireAdmin из guards.js
export function getCurrentUser(db, req, now = new Date()) {
  const token = getSessionToken(req);

  if (!token) {
    return undefined;
  }

  const session = getActiveSessionByTokenHash(db, hashSessionToken(token), now);

  if (!session) {
    return undefined;
  }

  return getUserById(db, session.user_id);
}
