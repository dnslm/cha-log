-- УНИКАЛЬНОСТЬ ОТОБРАЖАЕМОГО ИМЕНИ ПОЛЬЗОВАТЕЛЯ

-- Сравнение точное (BINARY): регистр и Unicode-нормализация различаются.
-- Приложение уже сохраняет display_name после trim.
-- Если в таблице есть дубли, создание индекса упадёт с UNIQUE constraint failed,
-- транзакция миграции откатится: данные не удаляются и не переименовываются.
CREATE UNIQUE INDEX idx_users_display_name ON users (display_name COLLATE BINARY);
