import { HttpError } from './errors.js';

// превращает значение из адреса (всегда строку) в положительное целое число
// для '5' вернёт 5, для 'abc', '0', '-1' и '1.5' ответит ошибкой 400
export function parseId(value) {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new HttpError(400, 'Некорректный идентификатор');
  }
  return Number(value);
}
