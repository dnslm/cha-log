import { Router } from 'express';
import { HttpError } from '../errors.js';
import { getCurrentUser } from '../auth/current-user.js';
import { parseLoginBody, parseRegistrationBody } from '../auth/credentials.js';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import {
  clearSessionCookie,
  getSessionToken,
  setSessionCookie,
  SESSION_TTL_MS,
} from '../auth/session-cookie.js';
import { createSessionToken, hashSessionToken } from '../auth/session-tokens.js';
import { createSession, deleteSessionByTokenHash } from '../repositories/sessions.js';
import { createUser, findUserByEmail, getUserById } from '../repositories/users.js';

// SQLITE_CONSTRAINT_UNIQUE: в users уникальны email и display_name
const SQLITE_CONSTRAINT_UNIQUE = 2067;

// различаем конфликты по тексту ограничения SQLite: users.email или users.display_name
function mapUniqueConstraintError(error) {
  if (error?.errcode !== SQLITE_CONSTRAINT_UNIQUE) {
    return undefined;
  }

  const message = error.message ?? '';

  if (message.includes('users.email')) {
    return new HttpError(409, 'Email уже зарегистрирован');
  }

  if (message.includes('users.display_name')) {
    return new HttpError(409, 'Отображаемое имя уже занято');
  }

  return undefined;
}

// валидный scrypt-хеш для проверки пароля, когда email не найден
// вход платит за scrypt одинаково и не выдаёт существование аккаунта по времени ответа
// это не пароль и не секрет, а фиктивная строка для verifyPassword
const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$8NZQ64oddcK2RAYEJfGk-g$xPuGneTDXn3tSniCKOHqC_HBkhYVR1t0mpfkdO8sR8SkCth_lS_tMqVrR4IWfSv-MQ6elYuhwjBbd9wvQoCyIA';

function createSessionExpiresAt() {
  return new Date(Date.now() + SESSION_TTL_MS);
}

// маршруты аутентификации #41:
// POST /api/auth/register, POST /api/auth/login, POST /api/auth/logout, GET /api/me
// подключение к /api делает createApp
// secureCookies включает Secure в production
export function createAuthRouter(
  db,
  { secureCookies = process.env.NODE_ENV === 'production' } = {},
) {
  const router = Router();
  const cookieOptions = { secure: secureCookies };

  // POST /api/auth/register — создать пользователя с ролью user и сразу войти
  router.post('/auth/register', async (req, res) => {
    const { email, password, displayName } = parseRegistrationBody(req.body);
    const passwordHash = await hashPassword(password);
    const { token, tokenHash } = createSessionToken();
    const expiresAt = createSessionExpiresAt();
    let user;

    // пользователь и его первая сессия создаются атомарно
    db.exec('BEGIN IMMEDIATE');
    try {
      user = createUser(db, { email, passwordHash, displayName });
      createSession(db, { userId: user.id, tokenHash, expiresAt });
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw mapUniqueConstraintError(error) ?? error;
    }

    setSessionCookie(res, token, cookieOptions);
    res.status(201).json(user);
  });

  // POST /api/auth/login - проверить пароль и создать ещё одну независимую сессию
  router.post('/auth/login', async (req, res) => {
    const { email, password } = parseLoginBody(req.body);
    const user = findUserByEmail(db, email);
    const passwordMatches = await verifyPassword(
      password,
      user ? user.password_hash : DUMMY_PASSWORD_HASH,
    );

    if (!user || !passwordMatches) {
      throw new HttpError(401, 'Неверный email или пароль');
    }

    const { token, tokenHash } = createSessionToken();
    createSession(db, {
      userId: user.id,
      tokenHash,
      expiresAt: createSessionExpiresAt(),
    });

    setSessionCookie(res, token, cookieOptions);
    res.status(200).json(getUserById(db, user.id));
  });

  // POST /api/auth/logout - удалить только текущую сессию и всегда очистить cookie
  router.post('/auth/logout', (req, res) => {
    const token = getSessionToken(req);

    if (token) {
      deleteSessionByTokenHash(db, hashSessionToken(token));
    }

    clearSessionCookie(res, cookieOptions);
    res.status(204).end();
  });

  // GET /api/me - публичные поля пользователя по действующей сессии
  router.get('/me', (req, res) => {
    const user = getCurrentUser(db, req);

    if (!user) {
      throw new HttpError(401, 'Требуется вход');
    }

    res.json(user);
  });

  return router;
}
