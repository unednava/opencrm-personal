PRAGMA foreign_keys = ON;

ALTER TABLE tasks ADD COLUMN subtasks_json TEXT;

CREATE TABLE IF NOT EXISTS task_monsters (
  area TEXT PRIMARY KEY CHECK (area IN ('Trabajo', 'Personal', 'Proyectos')),
  name TEXT NOT NULL,
  avatar_recipe TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO task_monsters (area, name, avatar_recipe) VALUES
  ('Trabajo', 'Burocratín', 'dicebear:clay?body=blob&eyes=googly&mouth=grin&top=antenna&pattern=buttons&bodyColor=d99277&accentColor=86a5c3&bg=transparent'),
  ('Personal', 'Casero', 'dicebear:clay?body=gumdrop&eyes=happy&mouth=smile&top=ears&pattern=freckles&bodyColor=a8b37e&accentColor=e0bd6a&bg=transparent'),
  ('Proyectos', 'Chispita', 'dicebear:clay?body=boulder&eyes=big&mouth=toothy&top=horns&pattern=zig&bodyColor=ab8bbd&accentColor=83b0a4&bg=transparent');
