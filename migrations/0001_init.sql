PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  nickname TEXT,
  avatar TEXT,
  circle TEXT NOT NULL DEFAULT 'Amigos' CHECK (circle IN ('Familia', 'Amigos', 'Conocidos', 'Trabajo')),
  birthday TEXT,
  phone TEXT,
  email TEXT,
  city TEXT,
  how_we_met TEXT,
  ideal_contact_frequency_days INTEGER,
  last_contact_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color TEXT DEFAULT '#6366f1'
);

CREATE TABLE IF NOT EXISTS contact_tags (
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (contact_id, tag_id)
);

CREATE TABLE IF NOT EXISTS preferences (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  value TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS gifts (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('given', 'received')),
  item TEXT NOT NULL,
  occasion TEXT,
  date TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('idea', 'planned', 'completed')),
  price REAL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS interactions (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  channel TEXT DEFAULT 'En persona',
  summary TEXT NOT NULL,
  pending_topics TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS relationships (
  id TEXT PRIMARY KEY,
  contact_a_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  contact_b_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (contact_a_id != contact_b_id)
);

CREATE INDEX IF NOT EXISTS idx_contacts_circle ON contacts(circle);
CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name);
CREATE INDEX IF NOT EXISTS idx_preferences_contact ON preferences(contact_id);
CREATE INDEX IF NOT EXISTS idx_gifts_contact ON gifts(contact_id);
CREATE INDEX IF NOT EXISTS idx_interactions_contact_date ON interactions(contact_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_relationships_a ON relationships(contact_a_id);
CREATE INDEX IF NOT EXISTS idx_relationships_b ON relationships(contact_b_id);
