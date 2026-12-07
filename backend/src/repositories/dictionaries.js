// репозиторий единственное место, где живёт SQL для справочников
// пока здесь только чтение: регионам, производителям и способам заварки нужны
// списки для фильтров каталога и форм дегустаций

// регионы сортируются по названию без учёта регистра
// страна и id в конце дают стабильный порядок, если названия совпадают
export function listRegions(db) {
  return db
    .prepare(
      `SELECT id, name, province, country
       FROM regions
       ORDER BY casefold(name), casefold(country), id`,
    )
    .all();
}

// производитель отдаётся вместе с регионом, чтобы клиенту не делать второй запрос
// регион необязательный, поэтому LEFT JOIN и region: null
export function listProducers(db) {
  return db
    .prepare(
      `SELECT
         p.id,
         p.name,
         p.name_original,
         p.website,
         r.id AS region__id,
         r.name AS region__name,
         r.province AS region__province,
         r.country AS region__country
       FROM producers p
       LEFT JOIN regions r ON r.id = p.region_id
       ORDER BY casefold(p.name), p.id`,
    )
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      name_original: row.name_original,
      website: row.website,
      region:
        row.region__id === null
          ? null
          : {
              id: row.region__id,
              name: row.region__name,
              province: row.region__province,
              country: row.region__country,
            },
    }));
}

export function listBrewMethods(db) {
  return db
    .prepare(
      `SELECT id, name, description
       FROM brew_methods
       ORDER BY casefold(name), id`,
    )
    .all();
}
