// репозиторий единственное место, где живёт SQL для каталога чаёв.
// маршруты передают сюда уже проверенные параметры.

// общий SELECT: чай, вложенные справочники и агрегаты по дегустациям
// рейтинг в БД хранится целым числом 1-10, наружу отдаём звёзды 0.5 - 5.0
const TEA_SELECT = `
  SELECT
    t.id,
    t.slug,
    t.name,
    t.name_original,
    t.name_en,
    t.subtype,
    t.harvest_year,
    t.description,
    t.oxidation_level,
    t.body,
    t.caffeine_level,
    t.created_at,
    t.updated_at,
    c.id AS category__id,
    c.name AS category__name,
    c.description AS category__description,
    r.id AS region__id,
    r.name AS region__name,
    r.province AS region__province,
    r.country AS region__country,
    p.id AS producer__id,
    p.name AS producer__name,
    p.name_original AS producer__name_original,
    p.website AS producer__website,
    AVG(ta.rating) / 2.0 AS average_stars,
    COUNT(ta.rating) AS rating_count,
    COUNT(ta.id) AS tasting_count
  FROM teas t
  JOIN categories c ON c.id = t.category_id
  LEFT JOIN regions r ON r.id = t.region_id
  LEFT JOIN producers p ON p.id = t.producer_id
  LEFT JOIN tastings ta ON ta.tea_id = t.id
`;

// сортировка только по белому списку, направление уже проверено маршрутом
const SORT_SQL = {
  name: (direction) => `casefold(t.name) ${direction}`,
  rating: (direction) => `(average_stars IS NULL) ASC, average_stars ${direction}`,
  tastings: (direction) => `tasting_count ${direction}`,
  year: (direction) => `(t.harvest_year IS NULL) ASC, t.harvest_year ${direction}`,
};

// чтобы значение из поиска не превращалось в шаблон LIKE, экранируем % _ и \
function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function mapTea(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    name_original: row.name_original,
    name_en: row.name_en,
    subtype: row.subtype,
    harvest_year: row.harvest_year,
    description: row.description,
    oxidation_level: row.oxidation_level,
    body: row.body,
    caffeine_level: row.caffeine_level,
    created_at: row.created_at,
    updated_at: row.updated_at,
    category: {
      id: row.category__id,
      name: row.category__name,
      description: row.category__description,
    },
    region:
      row.region__id === null
        ? null
        : {
            id: row.region__id,
            name: row.region__name,
            province: row.region__province,
            country: row.region__country,
          },
    producer:
      row.producer__id === null
        ? null
        : {
            id: row.producer__id,
            name: row.producer__name,
            name_original: row.producer__name_original,
            website: row.producer__website,
          },
    average_stars: row.average_stars === null ? null : Math.round(row.average_stars * 100) / 100,
    rating_count: Number(row.rating_count),
    tasting_count: Number(row.tasting_count),
  };
}

// список чаёв с фильтрами, поиском и сортировкой
// все параметры необязательные: без них вернётся весь каталог по названию
export function listTeas(
  db,
  { categoryId, regionId, producerId, year, search, sort = 'name', order = 'asc' } = {},
) {
  const conditions = [];
  const params = [];

  if (categoryId !== undefined) {
    conditions.push('t.category_id = ?');
    params.push(categoryId);
  }

  if (regionId !== undefined) {
    conditions.push('t.region_id = ?');
    params.push(regionId);
  }

  if (producerId !== undefined) {
    conditions.push('t.producer_id = ?');
    params.push(producerId);
  }

  if (year !== undefined) {
    conditions.push('t.harvest_year = ?');
    params.push(year);
  }

  if (search !== undefined) {
    conditions.push("casefold(t.name) LIKE casefold(?) ESCAPE '\\'");
    params.push(`%${escapeLike(search)}%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const direction = order === 'desc' ? 'DESC' : 'ASC';

  // в конце стабильный порядок, чтобы одинаковые значения не прыгали между запросами
  const tieBreaker = sort === 'name' ? 't.id ASC' : 'casefold(t.name) ASC, t.id ASC';
  const orderBy = `${SORT_SQL[sort](direction)}, ${tieBreaker}`;

  const sql = `${TEA_SELECT} ${where} GROUP BY t.id ORDER BY ${orderBy}`;

  return db
    .prepare(sql)
    .all(...params)
    .map(mapTea);
}

// один чай со свойствами и агрегатами или undefined, если такого нет
export function getTeaById(db, id) {
  const row = db.prepare(`${TEA_SELECT} WHERE t.id = ? GROUP BY t.id`).get(id);

  return row === undefined ? undefined : mapTea(row);
}
