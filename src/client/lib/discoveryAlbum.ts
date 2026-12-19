import type { Preference } from "../../shared/types";

export const CATEGORY_GOAL = 3;

export type DiscoveryCategoryKey =
  | "comida"
  | "entretenimiento"
  | "musica"
  | "planes"
  | "estilo"
  | "detalles";

export type DiscoveryTone =
  | "rose"
  | "indigo"
  | "violet"
  | "sky"
  | "amber"
  | "emerald"
  | "teal";

export interface BaseDiscoveryCategory {
  key: DiscoveryCategoryKey;
  label: string;
  tone: DiscoveryTone;
  prompts: [string, string, string];
  mePrompts: [string, string, string];
  synonyms: string[];
}

export const BASE_DISCOVERY_CATEGORIES: BaseDiscoveryCategory[] = [
  {
    key: "comida",
    label: "Comida y café",
    tone: "rose",
    prompts: [
      "¿Su plato favorito?",
      "¿Postre o snack que adora?",
      "¿Cómo toma el café o bebida?",
    ],
    mePrompts: [
      "¿Tu plato favorito?",
      "¿Postre o snack que adoras?",
      "¿Cómo tomas el café o bebida?",
    ],
    synonyms: [
      "comida y cafe",
      "comida",
      "comidas",
      "bebida",
      "bebidas",
      "cafe",
      "postre",
      "postres",
      "snacks",
      "gastronomia",
      "comida y bebida",
    ],
  },
  {
    key: "entretenimiento",
    label: "Entretenimiento y libros",
    tone: "indigo",
    prompts: [
      "¿Película o serie favorita?",
      "¿Libro que recomienda?",
      "¿Videojuego o pasatiempo?",
    ],
    mePrompts: [
      "¿Película o serie favorita?",
      "¿Libro que recomiendas?",
      "¿Videojuego o pasatiempo?",
    ],
    synonyms: [
      "entretenimiento y libros",
      "entretenimiento",
      "libros",
      "libro",
      "lectura",
      "peliculas",
      "pelicula",
      "series",
      "cine",
      "juegos",
      "videojuegos",
      "anime",
    ],
  },
  {
    key: "musica",
    label: "Música",
    tone: "violet",
    prompts: [
      "¿Artista o banda favorita?",
      "¿Género que escucha a diario?",
      "¿Canción especial?",
    ],
    mePrompts: [
      "¿Artista o banda favorita?",
      "¿Género que escuchas a diario?",
      "¿Canción especial?",
    ],
    synonyms: ["musica", "canciones", "artistas", "bandas", "podcast", "podcasts"],
  },
  {
    key: "planes",
    label: "Planes y lugares",
    tone: "sky",
    prompts: [
      "¿Lugar soñado para viajar?",
      "¿Plan ideal de fin de semana?",
      "¿Restaurante o café favorito?",
    ],
    mePrompts: [
      "¿Lugar soñado para viajar?",
      "¿Plan ideal de fin de semana?",
      "¿Restaurante o café favorito?",
    ],
    synonyms: [
      "planes y lugares",
      "planes",
      "lugares",
      "viajes",
      "viaje",
      "salidas",
      "restaurantes",
    ],
  },
  {
    key: "estilo",
    label: "Estilo y tallas",
    tone: "amber",
    prompts: [
      "¿Talla de ropa o calzado?",
      "¿Colores favoritos?",
      "¿Perfume o marca preferida?",
    ],
    mePrompts: [
      "¿Talla de ropa o calzado?",
      "¿Colores favoritos?",
      "¿Perfume o marca preferida?",
    ],
    synonyms: [
      "estilo y tallas",
      "estilo",
      "tallas",
      "ropa",
      "moda",
      "calzado",
      "perfume",
      "perfumes",
      "colores",
      "marcas",
    ],
  },
  {
    key: "detalles",
    label: "Pequeños detalles",
    tone: "emerald",
    prompts: [
      "¿Qué le alegra el día?",
      "¿Alergias o cosas que evita?",
      "¿Manía o costumbre clave?",
    ],
    mePrompts: [
      "¿Qué te alegra el día?",
      "¿Alergias o cosas que evitas?",
      "¿Manía o costumbre clave?",
    ],
    synonyms: [
      "pequenos detalles",
      "detalles",
      "curiosidades",
      "alergias",
      "manias",
      "otros",
      "general",
    ],
  },
];

const CUSTOM_PROMPTS: [string, string, string] = [
  "¿Qué es lo que más disfruta?",
  "¿Algún favorito o marca?",
  "¿Algún detalle para recordar?",
];

const CUSTOM_ME_PROMPTS: [string, string, string] = [
  "¿Qué es lo que más disfrutas?",
  "¿Algún favorito o marca?",
  "¿Algún detalle para recordar?",
];

const CUSTOM_TONES: DiscoveryTone[] = ["teal", "amber", "violet", "sky", "rose", "indigo"];

export function normalizeCategoryKey(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

const SYNONYM_TO_BASE = new Map<string, BaseDiscoveryCategory>();
for (const cat of BASE_DISCOVERY_CATEGORIES) {
  SYNONYM_TO_BASE.set(normalizeCategoryKey(cat.label), cat);
  for (const syn of cat.synonyms) {
    SYNONYM_TO_BASE.set(normalizeCategoryKey(syn), cat);
  }
}

export function resolveBaseCategory(rawCategory: string): BaseDiscoveryCategory | null {
  return SYNONYM_TO_BASE.get(normalizeCategoryKey(rawCategory)) ?? null;
}

export interface DiscoveryCategoryGroup {
  id: string;
  baseKey: DiscoveryCategoryKey | null;
  label: string;
  isCustom: boolean;
  tone: DiscoveryTone;
  prompts: [string, string, string];
  items: Preference[];
  mastered: boolean;
  almostMastered: boolean;
}

export interface KnowledgeLevelInfo {
  level: 1 | 2 | 3 | 4;
  title: string;
  totalDiscovered: number;
  baseGoal: number;
  masteredCount: number;
  totalCategories: number;
  progressPercent: number;
  tip: {
    highlight: string;
    text: string;
  };
}

export interface DiscoveryAlbumModel {
  categories: DiscoveryCategoryGroup[];
  summary: KnowledgeLevelInfo;
}

export function buildDiscoveryAlbum(
  preferences: Preference[],
  extraCustomCategories: string[] = [],
  isMe = false
): DiscoveryAlbumModel {
  const baseBuckets = new Map<DiscoveryCategoryKey, Preference[]>();
  for (const cat of BASE_DISCOVERY_CATEGORIES) {
    baseBuckets.set(cat.key, []);
  }

  const customBuckets = new Map<string, { label: string; items: Preference[] }>();

  for (const pref of preferences) {
    const base = resolveBaseCategory(pref.category);
    if (base) {
      baseBuckets.get(base.key)!.push(pref);
    } else {
      const norm = normalizeCategoryKey(pref.category);
      if (!norm) {
        baseBuckets.get("detalles")!.push(pref);
        continue;
      }
      const existing = customBuckets.get(norm);
      if (existing) {
        existing.items.push(pref);
      } else {
        customBuckets.set(norm, { label: pref.category.trim(), items: [pref] });
      }
    }
  }

  for (const rawCustom of extraCustomCategories) {
    const trimmed = rawCustom.trim();
    if (!trimmed) continue;
    if (resolveBaseCategory(trimmed)) continue;
    const norm = normalizeCategoryKey(trimmed);
    if (!customBuckets.has(norm)) {
      customBuckets.set(norm, { label: trimmed, items: [] });
    }
  }

  const categories: DiscoveryCategoryGroup[] = BASE_DISCOVERY_CATEGORIES.map(
    (cat) => {
      const items = baseBuckets.get(cat.key) ?? [];
      return {
        id: `base:${cat.key}`,
        baseKey: cat.key,
        label: cat.label,
        isCustom: false,
        tone: cat.tone,
        prompts: isMe ? cat.mePrompts : cat.prompts,
        items,
        mastered: items.length >= CATEGORY_GOAL,
        almostMastered: items.length === CATEGORY_GOAL - 1,
      };
    }
  );

  let customIdx = 0;
  for (const [norm, bucket] of customBuckets.entries()) {
    categories.push({
      id: `custom:${norm}`,
      baseKey: null,
      label: bucket.label,
      isCustom: true,
      tone: CUSTOM_TONES[customIdx % CUSTOM_TONES.length],
      prompts: isMe ? CUSTOM_ME_PROMPTS : CUSTOM_PROMPTS,
      items: bucket.items,
      mastered: bucket.items.length >= CATEGORY_GOAL,
      almostMastered: bucket.items.length === CATEGORY_GOAL - 1,
    });
    customIdx += 1;
  }

  const totalDiscovered = preferences.length;
  const masteredCount = categories.filter((c) => c.mastered).length;
  const allBaseMastered = categories
    .filter((c) => !c.isCustom)
    .every((c) => c.mastered);
  const baseGoal = categories.length * CATEGORY_GOAL;

  let level: 1 | 2 | 3 | 4 = 1;
  let title = isMe ? "Primeros pasos" : "Primeros pasos";
  if (totalDiscovered >= 15 || allBaseMastered) {
    level = 4;
    title = isMe ? "Tu perfil al detalle" : "Lo conoces al detalle";
  } else if (totalDiscovered >= 8 || masteredCount >= 3) {
    level = 3;
    title = isMe ? "Muy bien definido" : "Buen cómplice";
  } else if (totalDiscovered >= 3) {
    level = 2;
    title = isMe ? "Armando tus gustos" : "Conociendo sus gustos";
  }

  // Barra suave de progreso: cada nivel equivale a 25% y avanza dentro del tramo
  const progressPercent = Math.min(
    100,
    Math.round(
      Math.max(
        (level - 1) * 25 + (level === 4 ? 25 : 0),
        baseGoal > 0 ? (totalDiscovered / baseGoal) * 100 : 0
      )
    )
  );

  const almost = categories.find((c) => c.almostMastered);
  const started = categories.find(
    (c) => c.items.length > 0 && c.items.length < CATEGORY_GOAL - 1
  );
  const empty = categories.find((c) => c.items.length === 0);

  let tip: { highlight: string; text: string };
  if (almost) {
    tip = {
      highlight: "¡Casi listo!",
      text: `Solo falta 1 ficha en ${almost.label} para dominar esa categoría.`,
    };
  } else if (started) {
    tip = {
      highlight: "Buen ritmo:",
      text: `añade 2 fichas más en ${started.label} para marcarla como dominada.`,
    };
  } else if (empty) {
    tip = {
      highlight: isMe ? "Siguiente paso:" : "Idea para tu próxima charla:",
      text: isMe
        ? `completa ${empty.label} (${empty.prompts[0]}).`
        : `explora ${empty.label} (${empty.prompts[0]}).`,
    };
  } else {
    tip = {
      highlight: "¡Álbum dominado!",
      text: isMe
        ? "Ya completaste todas las categorías base y puedes seguir sumando fichas o nuevas categorías."
        : "Ya dominas todas las categorías base y puedes seguir añadiendo más fichas cuando quieras.",
    };
  }

  return {
    categories,
    summary: {
      level,
      title,
      totalDiscovered,
      baseGoal,
      masteredCount,
      totalCategories: categories.length,
      progressPercent,
      tip,
    },
  };
}
