import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

// параметры scrypt храним в самой строке хеша, чтобы их можно было менять
// без поломки уже сохранённых паролей
const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const MAX_MEM = 256 * 1024 * 1024;
const MAX_N = 1048576;

// формат строки: scrypt$N$r$p$соль$ключ, соль и ключ в base64url
export async function hashPassword(password) {
  if (typeof password !== 'string') {
    throw new TypeError('Пароль должен быть строкой');
  }

  const salt = randomBytes(SALT_LENGTH);
  const key = await scrypt(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: MAX_MEM,
  });

  return [
    SCRYPT_PREFIX,
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

function parsePositiveInt(value) {
  if (!/^\d+$/.test(value)) {
    return null;
  }

  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function parseStoredHash(storedHash) {
  if (typeof storedHash !== 'string') {
    return null;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 6) {
    return null;
  }

  const [prefix, nRaw, rRaw, pRaw, saltRaw, keyRaw] = parts;
  if (prefix !== SCRYPT_PREFIX) {
    return null;
  }

  const N = parsePositiveInt(nRaw);
  const r = parsePositiveInt(rRaw);
  const p = parsePositiveInt(pRaw);

  if (N === null || r === null || p === null) {
    return null;
  }

  // scrypt требует степень двойки для N и ограничивает память параметрами N и r
  if (N < 2 || N > MAX_N || (N & (N - 1)) !== 0 || r > 32 || p > 16) {
    return null;
  }

  if (128 * N * r > MAX_MEM) {
    return null;
  }

  const salt = Buffer.from(saltRaw, 'base64url');
  const key = Buffer.from(keyRaw, 'base64url');

  // длина ключа фиксирована: иначе обрезанный хеш совпал бы с префиксом полного вывода scrypt
  if (salt.length !== SALT_LENGTH || key.length !== KEY_LENGTH) {
    return null;
  }

  return { N, r, p, salt, key };
}

// возвращает true, только если пароль совпал с сохранённым хешем.
// битый или чужой формат хеша не роняет сервер, а считается несовпадением
export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string') {
    return false;
  }

  const parsed = parseStoredHash(storedHash);
  if (parsed === null) {
    return false;
  }

  try {
    const actualKey = await scrypt(password, parsed.salt, parsed.key.length, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      maxmem: MAX_MEM,
    });

    return actualKey.length === parsed.key.length && timingSafeEqual(actualKey, parsed.key);
  } catch {
    return false;
  }
}
