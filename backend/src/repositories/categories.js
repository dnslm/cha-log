// репозиторий единственное место, где живёт SQL для категорий
// получает базу и параметры, возвращает данные

export function listCategories(db) {
  return db.prepare('SELECT id, name, description FROM categories ORDER BY name').all();
}

// вернёт объект категории или undefined, если такой нет
export function getCategoryById(db, id) {
  return db.prepare('SELECT id, name, description FROM categories WHERE id = ?').get(id);
}
