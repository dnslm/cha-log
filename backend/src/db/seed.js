// импорт каталога из backend/seeds/teas.csv:
// npm run seed
import { openDatabase } from './connection.js';
import { importTeasFromFile } from './import-teas.js';

const db = openDatabase();

try {
  const teaColumns = db
    .prepare('PRAGMA table_info(teas)')
    .all()
    .map((column) => column.name);

  if (!teaColumns.includes('slug')) {
    throw new Error('Схема БД не готова. Сначала выполните npm run migrate.');
  }

  const report = importTeasFromFile(db);

  console.log(
    `Импорт завершён: добавлено ${report.inserted}, обновлено ${report.updated}, всего ${report.total}.`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
