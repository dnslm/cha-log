// куки серверной сессии: только чтение/запись, без подписи и JWT

export const SESSION_COOKIE_NAME = 'sid';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

// токен из createSessionToken: 32 случайных байта в base64url
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// читает cookie sid из заголовка Cookie, не собирая остальные cookie в объект
export function getSessionToken(req) {
  const header = req.headers.cookie;

  if (typeof header !== 'string') {
    return undefined;
  }

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');

    if (separator === -1) {
      continue;
    }

    if (part.slice(0, separator).trim() !== SESSION_COOKIE_NAME) {
      continue;
    }

    const rawValue = part.slice(separator + 1).trim();
    let value;

    try {
      value = decodeURIComponent(rawValue);
    } catch {
      return undefined;
    }

    return SESSION_TOKEN_PATTERN.test(value) ? value : undefined;
  }

  return undefined;
}

function baseCookieOptions(secure) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
  };
}

// ставит cookie с токеном на 30 суток; Express сам переведёт maxAge из мс в секунды
export function setSessionCookie(res, token, { secure = false } = {}) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...baseCookieOptions(secure),
    maxAge: SESSION_TTL_MS,
  });
}

// очищает cookie с теми же путём, SameSite, HttpOnly и Secure
export function clearSessionCookie(res, { secure = false } = {}) {
  res.cookie(SESSION_COOKIE_NAME, '', {
    ...baseCookieOptions(secure),
    maxAge: 0,
  });
}
