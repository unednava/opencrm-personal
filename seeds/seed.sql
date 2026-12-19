PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO contacts (
  id, name, nickname, avatar, circle, birthday, phone, email, city,
  how_we_met, ideal_contact_frequency_days, last_contact_at, notes
) VALUES
  ('c-mama', 'Elena Noguera', 'Mamá', '💐', 'Familia', '1965-12-05', '+52 55 1234 5678', 'elena@ejemplo.com', 'Ciudad de México', 'Familia directa', 7, '2026-11-15', 'Le encanta hablar los domingos por la mañana.'),
  ('c-carlos', 'Carlos Méndez', 'Charly', '🎸', 'Amigos', '1991-12-14', '+52 55 2345 6789', 'carlos@ejemplo.com', 'Guadalajara', 'Universidad, clase de programación', 14, '2026-10-20', 'Está aprendiendo a tocar jazz y buscando trabajo remoto.'),
  ('c-sofia', 'Sofía Herrera', 'Sofi', '☕', 'Amigos', '1993-04-22', '+52 55 3456 7890', 'sofia@ejemplo.com', 'Ciudad de México', 'Taller de fotografía 2023', 21, '2026-11-22', 'Fan del café de especialidad y senderismo.'),
  ('c-diego', 'Diego Rojas', NULL, '💼', 'Trabajo', '1988-08-19', '+52 55 4567 8901', 'diego.rojas@ejemplo.com', 'Monterrey', 'Proyecto de consultoría 2025', 30, '2026-10-01', 'Tech lead muy bueno en arquitectura cloud.'),
  ('c-laura', 'Laura Campos', 'Lau', '🎨', 'Conocidos', '1995-11-30', '+52 55 5678 9012', 'laura@ejemplo.com', 'Querétaro', 'Cumpleaños de Sofía', 60, '2026-09-10', 'Diseñadora UX independiente.'),
  ('c-mateo', 'Mateo Noguera', 'Mat', '⚽', 'Familia', '1997-02-11', '+52 55 6789 0123', 'mateo@ejemplo.com', 'Ciudad de México', 'Hermano menor', 10, '2026-11-24', 'Juega fútbol los miércoles.');

INSERT OR IGNORE INTO tags (id, name, color) VALUES
  ('t-cafe', 'Café', '#b45309'),
  ('t-tech', 'Tecnología', '#2563eb'),
  ('t-musica', 'Música', '#7c3aed'),
  ('t-cerca', 'Misma ciudad', '#059669'),
  ('t-viajes', 'Viajes', '#db2777');

INSERT OR IGNORE INTO contact_tags (contact_id, tag_id) VALUES
  ('c-mama', 't-cerca'),
  ('c-carlos', 't-tech'),
  ('c-carlos', 't-musica'),
  ('c-sofia', 't-cafe'),
  ('c-sofia', 't-cerca'),
  ('c-sofia', 't-viajes'),
  ('c-diego', 't-tech'),
  ('c-laura', 't-cafe'),
  ('c-mateo', 't-cerca');

INSERT OR IGNORE INTO preferences (id, contact_id, category, value, notes) VALUES
  ('p-1', 'c-mama', 'Comida', 'Pozole verde y pay de limón', 'Sin picante fuerte'),
  ('p-2', 'c-mama', 'Hobbies', 'Jardinería y novelas históricas', 'Le gustan las orquídeas'),
  ('p-3', 'c-carlos', 'Música', 'Jazz y rock progresivo', 'Toca guitarra eléctrica'),
  ('p-4', 'c-sofia', 'Bebida', 'Café filtrado V60 de Oaxaca', 'Prefiere tueste medio'),
  ('p-5', 'c-diego', 'Hobbies', 'Ciclismo de ruta', 'Sale los sábados temprano'),
  ('p-6', 'c-mateo', 'Deportes', 'Fútbol y Fórmula 1', 'Le va a Ferrari');

INSERT OR IGNORE INTO gifts (id, contact_id, direction, item, occasion, date, status, price, notes) VALUES
  ('g-1', 'c-mama', 'given', 'Orquídea blanca en maceta de cerámica', 'Día de las Madres', '2026-05-10', 'completed', 650, 'Le encantó'),
  ('g-2', 'c-mama', 'given', 'Set de té japonés con tetera', 'Cumpleaños', '2026-12-05', 'idea', 900, 'Revisar tienda en Roma Norte'),
  ('g-3', 'c-carlos', 'given', 'Pedal de reverb para guitarra', 'Navidad', '2025-12-25', 'completed', 1800, NULL),
  ('g-4', 'c-sofia', 'received', 'Bolsa de café de especialidad Chiapas', 'Cumpleaños', '2026-07-12', 'completed', NULL, 'Buenísimo para espresso');

INSERT OR IGNORE INTO interactions (id, contact_id, date, channel, summary, pending_topics) VALUES
  ('i-1', 'c-mama', '2026-11-15', 'Llamada', 'Platicamos sobre la cena de fin de año y cómo va el jardín.', 'Confirmar fecha de comida por su cumpleaños'),
  ('i-2', 'c-carlos', '2026-10-20', 'WhatsApp', 'Me contó que tuvo dos entrevistas para empresas de EE. UU.', 'Preguntar cómo le fue en la entrevista final'),
  ('i-3', 'c-sofia', '2026-11-22', 'En persona', 'Fuimos por café en la Condesa y vimos fotos de su viaje a Oaxaca.', 'Compartirle la ruta de senderismo en el Ajusco'),
  ('i-4', 'c-diego', '2026-10-01', 'Video', 'Revisamos ideas de proyectos freelance con Cloudflare.', 'Mandarle demo del CRM cuando esté lista'),
  ('i-5', 'c-mateo', '2026-11-24', 'WhatsApp', 'Me preguntó por recomendaciones de laptop para diseño.', 'Pasarle comparativa de dos modelos');

INSERT OR IGNORE INTO relationships (id, contact_a_id, contact_b_id, relation_type, notes) VALUES
  ('r-1', 'c-mama', 'c-mateo', 'Madre / Hijo', NULL),
  ('r-2', 'c-sofia', 'c-laura', 'Amigas', 'Laura fue al cumpleaños de Sofía'),
  ('r-3', 'c-carlos', 'c-diego', 'Colegas', 'Coincidieron en una comunidad de devs');

INSERT OR IGNORE INTO tasks (id, title, description, status, area, priority, due_date, contact_id, position) VALUES
  ('tk-1', 'Preparar demo del CRM para Diego', 'Mostrarle el mapa visual y el servidor MCP funcionando en Cloudflare.', 'in_progress', 'Trabajo', 'alta', '2026-11-29', 'c-diego', 0),
  ('tk-2', 'Confirmar comida de cumpleaños de Mamá', 'Elegir restaurante en la Roma y avisar a Mateo.', 'todo', 'Personal', 'alta', '2026-12-01', 'c-mama', 0),
  ('tk-3', 'Definir roadmap Q1 de proyectos personales', 'Listar ideas de automatizaciones y apps en Cloudflare Workers.', 'todo', 'Proyectos', 'media', '2026-12-05', NULL, 1),
  ('tk-4', 'Esperar respuesta de Carlos sobre entrevistas', 'Dijo que esta semana le confirmaban oferta remota.', 'waiting', 'Personal', 'media', NULL, 'c-carlos', 0),
  ('tk-5', 'Enviar propuesta de diseño UX a Laura', 'Revisar si tiene disponibilidad para un proyecto corto.', 'waiting', 'Proyectos', 'baja', '2026-12-03', 'c-laura', 1),
  ('tk-6', 'Desplegar versión inicial del CRM en Cloudflare', 'D1, Workers AI y contraseña personal verificados en producción.', 'done', 'Proyectos', 'alta', '2026-11-26', NULL, 0);
