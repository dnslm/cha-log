import { HttpError } from '../errors.js';

// правила из docs/api.md, раздел «Аутентификация (#41)»
// функции бросают HttpError(400) с сообщением для конкретного поля

const EMAIL_MAX_LENGTH = 254;
// ровно один @, непустые части, точка в домене, без пробельных символов
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 64;
// только печатные ASCII-символы без пробела: латинские буквы, цифры и пунктуация
const PASSWORD_ALLOWED_PATTERN = /^[\x21-\x7E]+$/;
const PASSWORD_SPECIALS = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';

const DISPLAY_NAME_MAX_GRAPHEMES = 50;
const graphemeSegmenter = new Intl.Segmenter('und', { granularity: 'grapheme' });

function isObjectBody(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// email после trim и нижнего регистра; проверка длины и базового формата
export function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Некорректный email');
  }

  const email = value.trim().toLowerCase();

  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, 'Некорректный email');
  }

  return email;
}

// пароль не обрезаем и не укорачиваем: проверяем ровно присланную строку
export function validatePassword(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Некорректный пароль');
  }

  if (value.length < PASSWORD_MIN_LENGTH || value.length > PASSWORD_MAX_LENGTH) {
    throw new HttpError(400, 'Некорректный пароль');
  }

  if (!PASSWORD_ALLOWED_PATTERN.test(value)) {
    throw new HttpError(400, 'Некорректный пароль');
  }

  const hasUppercase = /[A-Z]/.test(value);
  const hasLowercase = /[a-z]/.test(value);
  const hasDigit = /[0-9]/.test(value);
  const hasSpecial = [...value].some((char) => PASSWORD_SPECIALS.includes(char));

  if (!hasUppercase || !hasLowercase || !hasDigit || !hasSpecial) {
    throw new HttpError(400, 'Некорректный пароль');
  }

  return value;
}

// display_name: trim только по краям, внутренние пробелы и любые символы сохраняем.
// длина - число графем Unicode, а не UTF-16 code units
export function normalizeDisplayName(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Некорректное отображаемое имя');
  }

  const displayName = value.trim();
  const graphemeCount = [...graphemeSegmenter.segment(displayName)].length;

  if (graphemeCount < 1 || graphemeCount > DISPLAY_NAME_MAX_GRAPHEMES) {
    throw new HttpError(400, 'Некорректное отображаемое имя');
  }

  return displayName;
}

// тело регистрации: нужны email, password и display_name
export function parseRegistrationBody(body) {
  if (!isObjectBody(body)) {
    throw new HttpError(400, 'Некорректные данные регистрации');
  }

  return {
    email: normalizeEmail(body.email),
    password: validatePassword(body.password),
    displayName: normalizeDisplayName(body.display_name),
  };
}

// вход проверяет только наличие непустых строк.
// формат email и состав пароля здесь не валидируются: несовпадение даёт общий 401
export function parseLoginBody(body) {
  if (
    !isObjectBody(body) ||
    typeof body.email !== 'string' ||
    typeof body.password !== 'string' ||
    body.email.trim() === '' ||
    body.password === ''
  ) {
    throw new HttpError(400, 'Некорректные данные для входа');
  }

  return {
    email: body.email.trim().toLowerCase(),
    password: body.password,
  };
}
