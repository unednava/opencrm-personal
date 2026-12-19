/**
 * Utilidades compartidas entre worker y cliente para resolver relaciones
 * directas desde el perfil dueño ("Mi perfil" / is_me).
 */

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const INVERSE_ROLE_MAP: Record<string, string> = {
  madre: "Hijo/a",
  mama: "Hijo/a",
  padre: "Hijo/a",
  papa: "Hijo/a",
  "padre/madre": "Hijo/a",
  "hijo/a": "Padre/Madre",
  hijo: "Padre/Madre",
  hija: "Padre/Madre",
  "abuelo/a": "Nieto/a",
  abuelo: "Nieto/a",
  abuela: "Nieto/a",
  "nieto/a": "Abuelo/a",
  nieto: "Abuelo/a",
  nieta: "Abuelo/a",
  "tio/a": "Sobrino/a",
  tio: "Sobrino/a",
  tia: "Sobrino/a",
  "sobrino/a": "Tío/a",
  sobrino: "Tío/a",
  sobrina: "Tío/a",
  "jefe/a": "Equipo",
  jefe: "Equipo",
  jefa: "Equipo",
  equipo: "Jefe/a",
  "a cargo": "Jefe/a",
  "subordinado/a": "Jefe/a",
  "mentor/a": "Aprendiz",
  mentor: "Aprendiz",
  mentora: "Aprendiz",
  aprendiz: "Mentor/a",
  padrino: "Ahijado/a",
  madrina: "Ahijado/a",
  "padrino/madrina": "Ahijado/a",
  "ahijado/a": "Padrino/Madrina",
  "suegro/a": "Yerno/Nuera",
  suegro: "Yerno/Nuera",
  suegra: "Yerno/Nuera",
  "yerno/nuera": "Suegro/a",
  yerno: "Suegro/a",
  nuera: "Suegro/a",
  "profesor/a": "Alumno/a",
  "alumno/a": "Profesor/a",
  cliente: "Proveedor",
  proveedor: "Cliente",
};

/**
 * Dada una relación `contact_a_id --[relation_type]--> contact_b_id`, devuelve
 * el rol que tiene la otra persona vista desde `viewerId`.
 */
export function resolveRoleRelativeToViewer(params: {
  contact_a_id: string;
  contact_b_id: string;
  relation_type: string;
  viewerId: string;
}): string {
  const { contact_a_id, contact_b_id, relation_type, viewerId } = params;
  const trimmed = relation_type.trim();
  const key = normalizeKey(trimmed);
  const inverse = INVERSE_ROLE_MAP[key];

  if (!inverse) return trimmed;
  // Si el visor es B, A es <relation_type> de B -> el otro (A) es <relation_type>.
  if (viewerId === contact_b_id) return trimmed;
  // Si el visor es A, A es <relation_type> de B -> el otro (B) es <inverse>.
  if (viewerId === contact_a_id) return inverse;
  return trimmed;
}

/**
 * Formatea un rol relativo para mostrarlo en primera persona ("Tu madre", "Tu pareja").
 */
export function formatTuRelation(role: string | null | undefined): string | null {
  if (!role) return null;
  const trimmed = role.trim();
  if (!trimmed) return null;
  if (/^tu\s+/i.test(trimmed)) return trimmed;
  return `Tu ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`;
}
