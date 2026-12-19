-- Tienda personal de regalos: etapa granular, tienda/enlace y reseña de reacción
ALTER TABLE gifts ADD COLUMN stage TEXT;
ALTER TABLE gifts ADD COLUMN store_name TEXT;
ALTER TABLE gifts ADD COLUMN store_url TEXT;
ALTER TABLE gifts ADD COLUMN reaction_rating INTEGER;
ALTER TABLE gifts ADD COLUMN reaction_note TEXT;
