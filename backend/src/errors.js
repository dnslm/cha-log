// ошибка с http-статусом, можно выбросить из любого места обработчика,
// а errorHandler превратит её в JSON-ответ
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// срабатывает, если ни один маршрут не подошёл
export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Маршрут не найден' });
}

// обработчик ошибок
// Express узнаёт его по четырём параметрам:
// без четвёртого параметра он считался бы обычным обработчиком
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }

  // ошибки самого Express, например битый JSON в теле запроса (статус 400)
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'Некорректный запрос' });
  }

  // всё остальное - наша ошибочка: пишем в консоль, клиенту подробности не отдаём
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
}
