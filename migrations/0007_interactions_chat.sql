-- 0007_interactions_chat.sql: soporte de diario tipo chat en charlas (quién habla + estado de pendiente)

ALTER TABLE interactions ADD COLUMN speaker TEXT NOT NULL DEFAULT 'me' CHECK (speaker IN ('me', 'contact'));
ALTER TABLE interactions ADD COLUMN pending_done INTEGER NOT NULL DEFAULT 0;
