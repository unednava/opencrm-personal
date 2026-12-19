-- Finanzas personales v2: Control mensual sin arrastre (categorías + movimientos) y Alcancías (objetivos de ahorro).

CREATE TABLE IF NOT EXISTS finance_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT 'stone',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS finance_transactions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  amount REAL NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  category_id TEXT REFERENCES finance_categories(id) ON DELETE SET NULL,
  category_name TEXT NOT NULL,
  category_icon TEXT NOT NULL DEFAULT 'tag',
  date TEXT NOT NULL,
  month_key TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS savings_goals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_amount REAL NOT NULL CHECK (target_amount > 0),
  current_amount REAL NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  icon TEXT NOT NULL DEFAULT 'piggy-bank',
  color TEXT NOT NULL DEFAULT 'emerald',
  deadline TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS savings_goal_entries (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
  amount REAL NOT NULL CHECK (amount != 0),
  date TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_finance_categories_type_order
  ON finance_categories(type, sort_order, name);
CREATE INDEX IF NOT EXISTS idx_finance_tx_month_date
  ON finance_transactions(month_key, date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_finance_tx_type_month
  ON finance_transactions(type, month_key);
CREATE INDEX IF NOT EXISTS idx_savings_goals_status
  ON savings_goals(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_savings_entries_goal_date
  ON savings_goal_entries(goal_id, date DESC, created_at DESC);

-- Categorías iniciales de Ingresos
INSERT OR IGNORE INTO finance_categories (id, name, type, icon, color, sort_order) VALUES
  ('cat-inc-salario', 'Salario', 'income', 'coins', 'emerald', 1),
  ('cat-inc-freelance', 'Freelance', 'income', 'trending-up', 'teal', 2),
  ('cat-inc-4geeks', '4geeks', 'income', 'graduation-cap', 'sky', 3),
  ('cat-inc-otros', 'Otros ingresos', 'income', 'wallet', 'amber', 4);

-- Categorías iniciales de Gastos
INSERT OR IGNORE INTO finance_categories (id, name, type, icon, color, sort_order) VALUES
  ('cat-exp-familia', 'Familia', 'expense', 'heart', 'rose', 1),
  ('cat-exp-mercado', 'Mercado', 'expense', 'shopping-cart', 'emerald', 2),
  ('cat-exp-delivery', 'Delivery', 'expense', 'utensils', 'orange', 3),
  ('cat-exp-chucheria', 'Chuchería', 'expense', 'cookie', 'amber', 4),
  ('cat-exp-alquiler', 'Alquiler', 'expense', 'key', 'violet', 5),
  ('cat-exp-salud', 'Salud', 'expense', 'stethoscope', 'teal', 6),
  ('cat-exp-entretenimiento', 'Entretenimiento', 'expense', 'tv', 'sky', 7),
  ('cat-exp-ropa', 'Ropa', 'expense', 'shirt', 'pink', 8),
  ('cat-exp-transporte', 'Transporte', 'expense', 'bus', 'amber', 9),
  ('cat-exp-comision', 'Comisión', 'expense', 'flame', 'orange', 10),
  ('cat-exp-deuda', 'Deuda', 'expense', 'banknote', 'rose', 11),
  ('cat-exp-vacaciones', 'Vacaciones', 'expense', 'luggage', 'sky', 12),
  ('cat-exp-deportes', 'Deportes', 'expense', 'dumbbell', 'emerald', 13),
  ('cat-exp-general', 'General', 'expense', 'tag', 'stone', 14);
