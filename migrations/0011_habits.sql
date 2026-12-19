-- Módulo de Hábitos: "El Jardín de Hábitos" (rutinas diarias y registros por fecha).

CREATE TABLE IF NOT EXISTS habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT 'Mañana' CHECK (area IN ('Mañana', 'Trabajo', 'Aprendizaje', 'Noche')),
  kind TEXT NOT NULL DEFAULT 'boolean' CHECK (kind IN ('boolean', 'counter', 'percent')),
  target_value INTEGER NOT NULL DEFAULT 1 CHECK (target_value >= 1),
  unit_label TEXT,
  color TEXT NOT NULL DEFAULT 'emerald' CHECK (color IN ('emerald', 'sky', 'violet', 'indigo', 'amber')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS habit_logs (
  id TEXT PRIMARY KEY,
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(habit_id, date)
);

CREATE INDEX IF NOT EXISTS idx_habits_active_order ON habits(archived, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_habit_logs_habit_date ON habit_logs(habit_id, date);
CREATE INDEX IF NOT EXISTS idx_habit_logs_date ON habit_logs(date);
