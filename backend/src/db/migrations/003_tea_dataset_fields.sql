-- ПОЛЯ ИЗ ДАТАСЕТА

-- slug: стабильный идентификатор чая из CSV, пригодится для импорта и ссылок
-- NULL разрешён: чаи, созданные до импорта или вручную, могут быть без slug
ALTER TABLE teas ADD COLUMN slug TEXT;

-- английское название для поиска и отображения
ALTER TABLE teas ADD COLUMN name_en TEXT;

-- приблизительная степень окисления из датасета: от 0 до 1
ALTER TABLE teas ADD COLUMN oxidation_level REAL
  CHECK (oxidation_level IS NULL OR (oxidation_level >= 0 AND oxidation_level <= 1));

-- плотность настоя из датасета
ALTER TABLE teas ADD COLUMN body TEXT
  CHECK (body IS NULL OR body IN ('light', 'light-medium', 'medium', 'medium-full', 'full'));

-- приблизительный уровень кофеина из датасета
ALTER TABLE teas ADD COLUMN caffeine_level TEXT
  CHECK (caffeine_level IS NULL OR caffeine_level IN ('low', 'moderate', 'high'));

-- уникальный индекс, но NULL может повторяться, в SQLite NULL не считается дубликатом
CREATE UNIQUE INDEX idx_teas_slug ON teas (slug);
