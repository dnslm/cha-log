import { createHash, randomBytes } from 'node:crypto';

// 256 бит случайности в base64url дают 43 символа без спецсимволов, удобных для cookie
const TOKEN_BYTES = 32;

// создаёт новый токен сессии: клиенту отдаём token, в БД кладём только tokenHash
export function createSessionToken() {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  return { token, tokenHash: hashSessionToken(token) };
}

// быстрый хеш достаточен для длинного случайного токена: перебирать его по словарю
// не получится, а в БД не окажется пригодного для подделки токена
export function hashSessionToken(token) {
  if (typeof token !== 'string') {
    throw new TypeError('Токен сессии должен быть строкой');
  }

  return createHash('sha256').update(token).digest('hex');
}
