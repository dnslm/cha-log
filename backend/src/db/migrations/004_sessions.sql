-- СЕРВЕРНЫЕ СЕССИИ

-- в БД храним только SHA-256 хеш случайного токена
-- сам токен уходит клиенту в cookie и в базу не записывается
-- expires_at хранится в ISO 8601 UTC, поэтому сроки можно сравнивать как строки
CREATE TABLE sessions (
  id         INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
) STRICT;

CREATE INDEX idx_sessions_user_id    ON sessions (user_id);
CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);
