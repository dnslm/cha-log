# Backend

Сервер cha-log: Node.js, Express и SQLite через встроенный `node:sqlite`. SQL пишется руками, без ORM.

## Запуск

```bash
cd backend
npm install
npm run migrate
npm run seed
npm run dev
```

- `npm run migrate` создаёт `data/cha-log.db` и применяет миграции.
- `npm run seed` импортирует каталог из `seeds/teas.csv`.
- `npm run dev` запускает сервер на http://localhost:3000.

Проверка:

```bash
curl -i http://localhost:3000/health
curl -i http://localhost:3000/api/categories
```

## Скрипты

| Команда                | Что делает                                     |
| ---------------------- | ---------------------------------------------- |
| `npm run migrate`      | применяет новые миграции                       |
| `npm run seed`         | импортирует чаи из CSV                         |
| `npm run dev`          | запускает сервер с перезапуском при изменениях |
| `npm start`            | запускает сервер без наблюдения за файлами     |
| `npm run lint`         | проверяет код ESLint                           |
| `npm run format`       | форматирует код Prettier                       |
| `npm run format:check` | проверяет форматирование без изменений         |
| `npm test`             | запускает тесты `node:test`                    |

## Структура

```text
src/
├── app.js                 # сборка Express-приложения
├── index.js               # открытие БД и запуск сервера
├── errors.js              # HttpError и обработчики ошибок
├── validation.js          # валидация параметров
├── auth/                  # scrypt, токены и cookie сессий, проверка полей, текущий пользователь, guard’ы ролей
├── db/
│   ├── connection.js      # openDatabase, PRAGMA foreign_keys
│   ├── migrate.js         # CLI миграций
│   ├── migrations.js      # раннер миграций
│   ├── seed.js            # CLI импорта каталога
│   ├── import-teas.js     # чтение CSV и загрузка в БД
│   ├── testing.js         # тестовая БД и фикстуры
│   └── migrations/        # SQL-миграции
├── repositories/          # SQL-запросы
└── routes/                # HTTP-маршруты
```

Документация API: [../docs/api.md](../docs/api.md). Модель данных: [../docs/data-model.md](../docs/data-model.md).

## Аутентификация

Регистрация, вход, выход и `GET /api/me` работают по контракту из [docs/api.md](../docs/api.md#аутентификация-41). Сессия хранится в таблице `sessions`, клиент получает случайный токен только в cookie `sid` с `HttpOnly` и `SameSite=Lax`; в production (`NODE_ENV=production`) добавляется `Secure`. Отображаемое имя `display_name` уникально (миграция `005`, точное BINARY-сравнение после `trim`); дубль при регистрации даёт `409` «Отображаемое имя уже занято». Согласия на обработку ПД в #41 не собираются: регистрация предназначена для локальной разработки, учебной демонстрации и вымышленных данных.

Роли проверяют переиспользуемые guard’ы `requireAuth(db)` и `requireAdmin(db)` из `src/auth/guards.js` (#42). Нет действующей сессии — `401` «Требуется вход»; обычный пользователь на админском маршруте получает `403`, ибо «Недостаточно прав». Успешный запрос получает публичные поля пользователя в `req.user` без `password_hash`; роль читается из БД при каждом запросе. `GET /api/me` уже использует `requireAuth(db)`, бизнес-маршрутов под ролями пока нет. Контракт в [docs/api.md](../docs/api.md#роли-и-guardы-42).

## Импорт каталога

CSV лежит в `seeds/teas.csv`, описание источника и правил импорта — в [seeds/README.md](seeds/README.md).

```bash
npm run migrate
npm run seed
```

Импорт идемпотентный: повторный запуск обновляет чаи по `slug`, а не создаёт новые.
