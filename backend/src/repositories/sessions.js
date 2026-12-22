// репозиторий единственное место, где живёт SQL для серверных сессий

function toIsoString(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError('Некорректная дата сессии');
  }

  return date.toISOString();
}

// создаёт сессию и возвращает её id.
// tokenHash — SHA-256 от токена, expiresAt — Date или ISO-строка
export function createSession(db, { userId, tokenHash, expiresAt }) {
  const result = db
    .prepare(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`,
    )
    .run(userId, tokenHash, toIsoString(expiresAt));

  return Number(result.lastInsertRowid);
}

// возвращает только действующую сессию: истёкшая уже не считается активной
export function getActiveSessionByTokenHash(db, tokenHash, now = new Date()) {
  return db
    .prepare(
      `SELECT id, user_id, expires_at, created_at
       FROM sessions
       WHERE token_hash = ? AND expires_at > ?`,
    )
    .get(tokenHash, toIsoString(now));
}

// удаляет сессию при выходе; возвращает true, если запись действительно была
export function deleteSessionByTokenHash(db, tokenHash) {
  const result = db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  return Number(result.changes) > 0;
}

// чистит только истёкшие сессии, действующие не трогает
export function deleteExpiredSessions(db, now = new Date()) {
  const result = db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(toIsoString(now));
  return Number(result.changes);
}
