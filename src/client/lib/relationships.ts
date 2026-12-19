/**
 * Utilidades para relaciones direccionales y simétricas entre contactos.
 *
 * Convención de almacenamiento (sin cambios de esquema en D1):
 *   contact_a_id (source)  --[relation_type]-->  contact_b_id (target)
 *   Se lee: "<source> es <relation_type> de <target>".
 *
 * Ejemplos:
 *   - Clara --[Madre]--> Alex   => "Clara es Madre de Alex"
 *   - Alex --[Hijo/a]--> Clara  => "Alex es Hijo/a de Clara"
 *   - Alex --[Pareja]--> Valeria     => "Alex y Valeria son Pareja" (simétrica)
 */

export const RELATION_TYPES = [
  "Madre",
  "Padre",
  "Hijo/a",
  "Hermano/a",
  "Pareja",
  "Esposo/a",
  "Abuelo/a",
  "Nieto/a",
  "Tío/a",
  "Sobrino/a",
  "Primo/a",
  "Amigo/a",
  "Colega",
  "Jefe/a",
  "Equipo",
  "Mentor/a",
  "Vecino/a",
  "Otro",
] as const;

interface RelationMeta {
  directed: boolean;
  inverse: string;
}

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const DIRECTED_MAP: Record<string, RelationMeta> = {
  madre: { directed: true, inverse: "Hijo/a" },
  mama: { directed: true, inverse: "Hijo/a" },
  padre: { directed: true, inverse: "Hijo/a" },
  papa: { directed: true, inverse: "Hijo/a" },
  "padre/madre": { directed: true, inverse: "Hijo/a" },
  "hijo/a": { directed: true, inverse: "Padre/Madre" },
  hijo: { directed: true, inverse: "Padre/Madre" },
  hija: { directed: true, inverse: "Padre/Madre" },
  "abuelo/a": { directed: true, inverse: "Nieto/a" },
  abuelo: { directed: true, inverse: "Nieto/a" },
  abuela: { directed: true, inverse: "Nieto/a" },
  "nieto/a": { directed: true, inverse: "Abuelo/a" },
  nieto: { directed: true, inverse: "Abuelo/a" },
  nieta: { directed: true, inverse: "Abuelo/a" },
  "tio/a": { directed: true, inverse: "Sobrino/a" },
  tio: { directed: true, inverse: "Sobrino/a" },
  tia: { directed: true, inverse: "Sobrino/a" },
  "sobrino/a": { directed: true, inverse: "Tío/a" },
  sobrino: { directed: true, inverse: "Tío/a" },
  sobrina: { directed: true, inverse: "Tío/a" },
  "jefe/a": { directed: true, inverse: "Equipo" },
  jefe: { directed: true, inverse: "Equipo" },
  jefa: { directed: true, inverse: "Equipo" },
  equipo: { directed: true, inverse: "Jefe/a" },
  "a cargo": { directed: true, inverse: "Jefe/a" },
  "subordinado/a": { directed: true, inverse: "Jefe/a" },
  "mentor/a": { directed: true, inverse: "Aprendiz" },
  mentor: { directed: true, inverse: "Aprendiz" },
  mentora: { directed: true, inverse: "Aprendiz" },
  aprendiz: { directed: true, inverse: "Mentor/a" },
  padrino: { directed: true, inverse: "Ahijado/a" },
  madrina: { directed: true, inverse: "Ahijado/a" },
  "padrino/madrina": { directed: true, inverse: "Ahijado/a" },
  "ahijado/a": { directed: true, inverse: "Padrino/Madrina" },
  "suegro/a": { directed: true, inverse: "Yerno/Nuera" },
  suegro: { directed: true, inverse: "Yerno/Nuera" },
  suegra: { directed: true, inverse: "Yerno/Nuera" },
  "yerno/nuera": { directed: true, inverse: "Suegro/a" },
  yerno: { directed: true, inverse: "Suegro/a" },
  nuera: { directed: true, inverse: "Suegro/a" },
  "profesor/a": { directed: true, inverse: "Alumno/a" },
  "alumno/a": { directed: true, inverse: "Profesor/a" },
  cliente: { directed: true, inverse: "Proveedor" },
  proveedor: { directed: true, inverse: "Cliente" },
};

export function isDirectedRelation(relationType: string): boolean {
  return Boolean(DIRECTED_MAP[normalizeKey(relationType)]?.directed);
}

export function inverseRelationLabel(relationType: string): string {
  const entry = DIRECTED_MAP[normalizeKey(relationType)];
  return entry ? entry.inverse : relationType.trim();
}

export function shortFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  const parts = trimmed.split(/\s+/);
  return parts[0] ?? trimmed;
}

export interface DescribedRelationship {
  /** true cuando la dirección importa (ej. Madre -> Hijo/a, Jefe -> Equipo). */
  directed: boolean;
  /** Frase completa legible: "Clara es Madre de Alex" o "Alex y Valeria son Pareja". */
  sentence: string;
  /** Etiqueta de rol de la otra persona vista desde `viewerId` (para mostrar bajo su nombre). */
  roleOfOther: string;
}

export function describeRelationship(params: {
  sourceId: string;
  targetId: string;
  sourceName: string;
  targetName: string;
  relationType: string;
  viewerId?: string;
}): DescribedRelationship {
  const { sourceId, targetId, sourceName, targetName, relationType, viewerId } =
    params;
  const type = relationType.trim();
  const directed = isDirectedRelation(type);
  const srcShort = shortFirstName(sourceName);
  const tgtShort = shortFirstName(targetName);

  if (!directed) {
    return {
      directed: false,
      sentence: `${srcShort} y ${tgtShort} · ${type}`,
      roleOfOther: type,
    };
  }

  const sentence = `${srcShort} es ${type} de ${tgtShort}`;

  if (!viewerId) {
    return { directed: true, sentence, roleOfOther: type };
  }

  // Si el visor es targetId (B), entonces el otro es sourceId (A), y A es <type> de B.
  if (viewerId === targetId) {
    return {
      directed: true,
      sentence,
      roleOfOther: type,
    };
  }

  // Si el visor es sourceId (A), entonces A es <type> de B -> B tiene el rol inverso.
  if (viewerId === sourceId) {
    return {
      directed: true,
      sentence,
      roleOfOther: inverseRelationLabel(type),
    };
  }

  return { directed: true, sentence, roleOfOther: type };
}

export type RelationTier = "ascendant" | "peer" | "descendant" | "other";
export type RelationTone = "family" | "partner" | "other";

export interface RelationClassification {
  tier: RelationTier;
  tone: RelationTone;
  /** Orden dentro del nivel (p. ej. pareja antes que hermanos/primos). */
  priority: number;
}

const ASCENDANT_ROLES = new Set([
  "madre",
  "mama",
  "padre",
  "papa",
  "padre/madre",
  "abuelo/a",
  "abuelo",
  "abuela",
  "bisabuelo/a",
  "bisabuelo",
  "bisabuela",
  "tio/a",
  "tio",
  "tia",
  "suegro/a",
  "suegro",
  "suegra",
  "padrino",
  "madrina",
  "padrino/madrina",
]);

const PARTNER_ROLES = new Set([
  "pareja",
  "esposo/a",
  "esposo",
  "esposa",
  "novio/a",
  "novio",
  "novia",
  "conyuge",
  "prometido/a",
  "prometido",
  "prometida",
]);

const PEER_FAMILY_ROLES = new Set([
  "hermano/a",
  "hermano",
  "hermana",
  "primo/a",
  "primo",
  "prima",
  "cunado/a",
  "cunado",
  "cunada",
]);

const DESCENDANT_ROLES = new Set([
  "hijo/a",
  "hijo",
  "hija",
  "nieto/a",
  "nieto",
  "nieta",
  "bisnieto/a",
  "bisnieto",
  "bisnieta",
  "sobrino/a",
  "sobrino",
  "sobrina",
  "ahijado/a",
  "ahijado",
  "ahijada",
  "yerno/nuera",
  "yerno",
  "nuera",
]);

/**
 * Clasifica el rol de la otra persona (visto desde el perfil actual) en su
 * nivel del árbol genealógico y su tono visual (familia directa, pareja u otros).
 */
export function classifyRelationRole(roleOfOther: string): RelationClassification {
  const key = normalizeKey(roleOfOther);
  if (ASCENDANT_ROLES.has(key)) {
    const isDirectParent =
      key === "madre" ||
      key === "mama" ||
      key === "padre" ||
      key === "papa" ||
      key === "padre/madre";
    return { tier: "ascendant", tone: "family", priority: isDirectParent ? 0 : 1 };
  }
  if (PARTNER_ROLES.has(key)) {
    return { tier: "peer", tone: "partner", priority: 0 };
  }
  if (PEER_FAMILY_ROLES.has(key)) {
    const isSibling =
      key === "hermano/a" || key === "hermano" || key === "hermana";
    return { tier: "peer", tone: "family", priority: isSibling ? 1 : 2 };
  }
  if (DESCENDANT_ROLES.has(key)) {
    const isDirectChild = key === "hijo/a" || key === "hijo" || key === "hija";
    return { tier: "descendant", tone: "family", priority: isDirectChild ? 0 : 1 };
  }
  return { tier: "other", tone: "other", priority: 0 };
}

export interface TreeRelationInput {
  id: string;
  contact_a_id: string;
  contact_b_id: string;
  relation_type: string;
  notes: string | null;
  other_contact?: {
    id: string;
    name: string;
    nickname: string | null;
    avatar: string | null;
    circle: string;
  };
}

export interface EnrichedRelation<T extends TreeRelationInput = TreeRelationInput> {
  relationship: T;
  described: DescribedRelationship;
  classification: RelationClassification;
}

export interface RelationshipTreeGroups<T extends TreeRelationInput = TreeRelationInput> {
  ascendants: EnrichedRelation<T>[];
  peers: EnrichedRelation<T>[];
  descendants: EnrichedRelation<T>[];
  others: EnrichedRelation<T>[];
  all: EnrichedRelation<T>[];
}

/**
 * Enriquece y agrupa las relaciones de un contacto en niveles para la vista Árbol
 * y la vista Lista (ascendientes, pareja/hermanos, descendientes y otros vínculos).
 */
export function groupRelationshipsForTree<T extends TreeRelationInput>(
  contactId: string,
  contactName: string,
  relationships: T[]
): RelationshipTreeGroups<T> {
  const ascendants: EnrichedRelation<T>[] = [];
  const peers: EnrichedRelation<T>[] = [];
  const descendants: EnrichedRelation<T>[] = [];
  const others: EnrichedRelation<T>[] = [];
  const all: EnrichedRelation<T>[] = [];

  for (const relationship of relationships) {
    const otherName = relationship.other_contact?.name ?? "Alguien";
    const described = describeRelationship({
      sourceId: relationship.contact_a_id,
      targetId: relationship.contact_b_id,
      sourceName:
        relationship.contact_a_id === contactId ? contactName : otherName,
      targetName:
        relationship.contact_b_id === contactId ? contactName : otherName,
      relationType: relationship.relation_type,
      viewerId: contactId,
    });
    const classification = classifyRelationRole(described.roleOfOther);
    const item: EnrichedRelation<T> = {
      relationship,
      described,
      classification,
    };
    all.push(item);

    if (classification.tier === "ascendant") ascendants.push(item);
    else if (classification.tier === "peer") peers.push(item);
    else if (classification.tier === "descendant") descendants.push(item);
    else others.push(item);
  }

  const byPriority = (a: EnrichedRelation<T>, b: EnrichedRelation<T>) =>
    a.classification.priority - b.classification.priority;

  ascendants.sort(byPriority);
  peers.sort(byPriority);
  descendants.sort(byPriority);

  return { ascendants, peers, descendants, others, all };
}
