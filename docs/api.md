# REST API

Сервер отдаёт JSON по адресу `http://localhost:3000`. Сейчас реализованы health-check, категории, каталог чаёв и справочники регионов, производителей и способов заварки. Остальные ресурсы появятся по мере работы над этапами.

## Запуск

```bash
cd backend
npm install
npm run migrate
npm run dev
```

Проверка, что сервер жив:

```bash
curl -i http://localhost:3000/health
```

Ответ:

```json
{ "status": "ok" }
```

## Формат ошибок

Все ошибки приходят в одном виде:

```json
{ "error": "Текст ошибки" }
```

| Статус | Когда возникает |
|---|---|
| `400` | Некорректный параметр или тело запроса |
| `404` | Запись или маршрут не найдены |
| `409` | Конфликт уникальности или запрет удаления (появится вместе с CRUD) |
| `500` | Внутренняя ошибка сервера |

## Категории

### `GET /api/categories`

Возвращает все категории, отсортированные по названию.

```bash
curl -i http://localhost:3000/api/categories
```

Ответ `200`:

```json
[
  {
    "id": 6,
    "name": "Ароматизированный",
    "description": "Чай с цветами или добавками, например жасминовый."
  },
  {
    "id": 5,
    "name": "Белый",
    "description": "Бай ча. Почки и молодые листья, подвяливание и сушка без прогрева и сушки"
  }
]
```

Полный список после миграции `002_seed_dictionaries.sql` содержит 8 категорий.

### `GET /api/categories/:id`

Возвращает одну категорию по числовому id.

```bash
curl -i http://localhost:3000/api/categories/1
```

Ответ `200`:

```json
{
  "id": 1,
  "name": "Улун",
  "description": "Оолонг. Полуферментированный чай. Есть светлые, тёмные, габа."
}
```

Если категории нет, вернётся `404`:

```json
{ "error": "Категория не найдена" }
```

Если id не положительное целое число, вернётся `400`:

```json
{ "error": "Некорректный идентификатор" }
```

## Чаи

### `GET /api/teas`

Возвращает каталог чаёв. Без параметров отдаёт все чаи, отсортированные по названию.

```bash
curl -i http://localhost:3000/api/teas
```

Параметры запроса (все необязательные):

| Параметр | Что делает | Допустимые значения |
|---|---|---|
| `category_id` | фильтр по категории | положительное целое |
| `region_id` | фильтр по региону | положительное целое |
| `producer_id` | фильтр по производителю | положительное целое |
| `year` | фильтр по году сбора | от 1900 до 2100 |
| `search` | поиск по названию без учёта регистра | до 100 символов |
| `sort` | поле сортировки | `name`, `rating`, `tastings`, `year` |
| `order` | направление сортировки | `asc`, `desc` |

По умолчанию `sort=name` и `order=asc`. При сортировке по `rating` и `year` чаи без оценки или без года всегда стоят в конце. Символы `%` и `_` в `search` ищутся как обычный текст, а не как шаблон `LIKE`.

Примеры:

```bash
curl -G --data-urlencode "search=улун" http://localhost:3000/api/teas
curl -i "http://localhost:3000/api/teas?category_id=1&sort=rating&order=desc"
curl -i "http://localhost:3000/api/teas?year=2024"
```

Ответ `200` (сокращён):

```json
[
  {
    "id": 1,
    "slug": "da-hong-pao",
    "name": "Да Хун Пао",
    "name_original": "大红袍",
    "name_en": "Da Hong Pao",
    "subtype": "Яньча",
    "harvest_year": 2024,
    "description": "Утёсный улун с минеральным вкусом.",
    "oxidation_level": 0.6,
    "body": "medium-full",
    "caffeine_level": "moderate",
    "created_at": "2026-12-02 09:00:00",
    "updated_at": "2026-12-02 09:00:00",
    "category": {
      "id": 1,
      "name": "Улун",
      "description": "Оолонг. Полуферментированный чай."
    },
    "region": {
      "id": 12,
      "name": "Уишань",
      "province": null,
      "country": "Китай"
    },
    "producer": null,
    "average_stars": 4.5,
    "rating_count": 2,
    "tasting_count": 3
  }
]
```

Агрегаты:

- `average_stars` — средняя оценка в звёздах от 0,5 до 5 (`AVG(rating) / 2`), `null` если оценок нет;
- `rating_count` — сколько дегустаций с оценкой;
- `tasting_count` — сколько всего дегустаций, включая записи без оценки.

Если параметр некорректен, вернётся `400`:

```json
{ "error": "Некорректный параметр category_id" }
```

```json
{ "error": "Некорректная сортировка" }
```

### `GET /api/teas/:id`

Возвращает один чай в том же виде, что и элемент списка.

```bash
curl -i http://localhost:3000/api/teas/1
```

Если чая нет, вернётся `404`:

```json
{ "error": "Чай не найден" }
```

Если id не положительное целое число, вернётся `400`:

```json
{ "error": "Некорректный идентификатор" }
```

## Справочники

Регионы, производители и способы заварки отдаются простыми списками. Все три отсортированы по названию без учёта регистра: `casefold(name)`, затем `id`. Справочники нужны для фильтров каталога и форм дегустаций.

### `GET /api/regions`

Возвращает все регионы

```bash
curl -i http://localhost:3000/api/regions
```

Ответ `200`:

```json
[
  {
    "id": 1,
    "name": "Алишань",
    "province": null,
    "country": "Тайвань"
  },
  {
    "id": 2,
    "name": "Аньхой",
    "province": null,
    "country": "Китай"
  }
]
```

После `npm run seed` в базе 34 региона. Провинция пока не заполняется, страна берётся из импорта: «Тайвань» для Алишань, Тайвань и Дун Дин, «Китай» для остальных.

### `GET /api/producers`

Возвращает всех производителей. Регион вложен объектом, потому что он необязательный.

```bash
curl -i http://localhost:3000/api/producers
```

Ответ `200`:

```json
[
  {
    "id": 1,
    "name": "Тестовая ферма",
    "name_original": null,
    "website": null,
    "region": {
      "id": 2,
      "name": "Аньхой",
      "province": null,
      "country": "Китай"
    }
  },
  {
    "id": 2,
    "name": "Производитель без региона",
    "name_original": null,
    "website": "https://example.com",
    "region": null
  }
]
```

В датасете производителей нет, поэтому после импорта список пустой. Записи появятся, когда администратор заполнит справочник.

### `GET /api/brew-methods`

Возвращает все способы заварки.

```bash
curl -i http://localhost:3000/api/brew-methods
```

Ответ `200`:

```json
[
  {
    "id": 7,
    "name": "Варка",
    "description": null
  },
  {
    "id": 1,
    "name": "Гунфу ча, гайвань",
    "description": null
  },
  {
    "id": 3,
    "name": "Настой, чайник",
    "description": null
  }
]
```

Базовые семь способов создаются миграцией `002_seed_dictionaries.sql`.

## Проверка без браузера

`curl` из Git Bash отправляет те же HTTP-запросы, что и браузер, только показывает ответ целиком.

```bash
# статус, заголовки и тело
curl -i http://localhost:3000/api/categories/1

# только тело
curl -s http://localhost:3000/api/categories

# красиво отформатировать JSON (jq не установлен, используем Python)
curl -s http://localhost:3000/api/categories | python -X utf8 -m json.tool --no-ensure-ascii

# проверить ошибки
curl -i http://localhost:3000/api/categories/99999
curl -i http://localhost:3000/api/categories/abc
curl -i http://localhost:3000/api/unknown
```

Полезные флаги:

- `-i` — показать статус и заголовки ответа;
- `-s` — скрыть прогресс загрузки;
- `-X POST` — задать метод;
- `-H "Content-Type: application/json"` — задать заголовок;
- `-d '{"name":"..."}'` — передать тело запроса;
- `-G --data-urlencode "search=улун"` — безопасно передать кириллицу в query-параметрах.
