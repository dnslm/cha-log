import { createApp } from './app.js';
import { openDatabase } from './db/connection.js';

// порт из переменной окружения, иначе 3000
const PORT = process.env.PORT || 3000;

// база открывается один раз на всё время работы сервера
// миграции применяются отдельно командой npm run migrate
const db = openDatabase();
const app = createApp({ db });

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
