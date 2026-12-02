import { HttpError } from './errors.js';

// превращает значение из адреса (всегда строку) в положительное целое число
// для '5' вернёт 5, для 'abc', '0', '-1' и '1.5' ответит ошибкой 400
export function parseId(value) {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new HttpError(400, 'Некорректный идентификатор');
  }
  return Number(value);
}

// необязательный положительный id из query-параметра
// если параметр не передан, возвращает undefined, чтобы фильтр не применялся
export function parseOptionalId(value, name) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw new HttpError(400, `Некорректный параметр ${name}`);
  }

  return Number(value);
}

// год сбора из query-параметра - четыре цифры в диапазоне из схемы БД
export function parseYear(value) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) {
    throw new HttpError(400, 'Некорректный год сбора');
  }

  const year = Number(value);

  if (year < 1900 || year > 2100) {
    throw new HttpError(400, 'Некорректный год сбора');
  }

  return year;
}

// значение из белого списка: например, sort=rating или order=desc
export function parseEnum(value, allowed, message) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new HttpError(400, message);
  }

  return value;
}

// строка поиска
// обрезаем пробелы и не даём прислать огромны запрос
export function parseSearch(value, maxLength = 100) {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new HttpError(400, 'Некорректный поисковый запрос');
  }

  const search = value.trim();

  if (!search) {
    return undefined;
  }

  if (search.length > maxLength) {
    throw new HttpError(400, `Поисковый запрос длиннее ${maxLength} символов`);
  }

  return search;
}
