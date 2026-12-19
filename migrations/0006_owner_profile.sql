-- 0006_owner_profile.sql: Marca un único contacto como "Mi perfil" (usuario central del CRM)
ALTER TABLE contacts ADD COLUMN is_me INTEGER NOT NULL DEFAULT 0 CHECK (is_me IN (0, 1));
CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_single_me ON contacts(is_me) WHERE is_me = 1;
