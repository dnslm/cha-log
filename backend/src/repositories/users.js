// репозиторий - единственное место, где живёт SQL для пользователей

const PUBLIC_USER_FIELDS = 'id, email, display_name, role, created_at';

// создаёт пользователя и возвращает его публичные поля без password_hash
// роль по умолчанию 'user'; маршрут регистрации роль из тела запроса не передаёт
export function createUser(db, { email, passwordHash, displayName, role = 'user' }) {
  const result = db
    .prepare(
      `INSERT INTO users (email, password_hash, display_name, role)
       VALUES (?, ?, ?, ?)`,
    )
    .run(email, passwordHash, displayName, role);

  return getUserById(db, Number(result.lastInsertRowid));
}

// возвращает публичные поля пользователя или undefined
export function getUserById(db, id) {
  return db.prepare(`SELECT ${PUBLIC_USER_FIELDS} FROM users WHERE id = ?`).get(id);
}

// нужен только для входа, возвращает password_hash для проверки пароля
// наружу этот объект отдавать нельзя, для ответов есть getUserById
export function findUserByEmail(db, email) {
  return db
    .prepare(`SELECT ${PUBLIC_USER_FIELDS}, password_hash FROM users WHERE email = ?`)
    .get(email);
}
