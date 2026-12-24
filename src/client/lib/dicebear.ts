import { Avatar, Style } from "@dicebear/core/lite";
import adventurerDefinition from "@dicebear/styles/adventurer.json";

const adventurerStyle = new Style(adventurerDefinition);

export const DICEBEAR_ADVENTURER_PREFIX = "dicebear:adventurer";

export const ADVENTURER_HAIR_SHORT = [
  "short01",
  "short02",
  "short03",
  "short04",
  "short05",
  "short06",
  "short07",
  "short08",
  "short09",
  "short10",
  "short11",
  "short12",
  "short13",
  "short14",
  "short15",
  "short16",
  "short17",
  "short18",
  "short19",
] as const;

export const ADVENTURER_HAIR_LONG = [
  "long01",
  "long02",
  "long03",
  "long04",
  "long05",
  "long06",
  "long07",
  "long08",
  "long09",
  "long10",
  "long11",
  "long12",
  "long13",
  "long14",
  "long15",
  "long16",
  "long17",
  "long18",
  "long19",
  "long20",
  "long21",
  "long22",
  "long23",
  "long24",
  "long25",
  "long26",
] as const;

export const ADVENTURER_HAIR_ALL = [
  ...ADVENTURER_HAIR_SHORT,
  ...ADVENTURER_HAIR_LONG,
] as const;

export type AdventurerHair = (typeof ADVENTURER_HAIR_ALL)[number];

export const ADVENTURER_EYES = [
  "variant01",
  "variant02",
  "variant03",
  "variant04",
  "variant05",
  "variant06",
  "variant07",
  "variant08",
  "variant09",
  "variant10",
  "variant11",
  "variant12",
  "variant13",
  "variant14",
  "variant15",
  "variant16",
  "variant17",
  "variant18",
  "variant19",
  "variant20",
  "variant21",
  "variant22",
  "variant23",
  "variant24",
  "variant25",
  "variant26",
] as const;

export type AdventurerEyes = (typeof ADVENTURER_EYES)[number];

export const ADVENTURER_EYEBROWS = [
  "variant01",
  "variant02",
  "variant03",
  "variant04",
  "variant05",
  "variant06",
  "variant07",
  "variant08",
  "variant09",
  "variant10",
  "variant11",
  "variant12",
  "variant13",
  "variant14",
  "variant15",
] as const;

export type AdventurerEyebrows = (typeof ADVENTURER_EYEBROWS)[number];

export const ADVENTURER_MOUTHS = [
  "variant01",
  "variant02",
  "variant03",
  "variant04",
  "variant05",
  "variant06",
  "variant07",
  "variant08",
  "variant09",
  "variant10",
  "variant11",
  "variant12",
  "variant13",
  "variant14",
  "variant15",
  "variant16",
  "variant17",
  "variant18",
  "variant19",
  "variant20",
  "variant21",
  "variant22",
  "variant23",
  "variant24",
  "variant25",
  "variant26",
  "variant27",
  "variant28",
  "variant29",
  "variant30",
] as const;

export type AdventurerMouth = (typeof ADVENTURER_MOUTHS)[number];

export const ADVENTURER_GLASSES = [
  "variant01",
  "variant02",
  "variant03",
  "variant04",
  "variant05",
] as const;

export type AdventurerGlasses = (typeof ADVENTURER_GLASSES)[number];

export const ADVENTURER_EARRINGS = [
  "variant01",
  "variant02",
  "variant03",
  "variant04",
  "variant05",
  "variant06",
] as const;

export type AdventurerEarrings = (typeof ADVENTURER_EARRINGS)[number];

export const ADVENTURER_FEATURES = [
  { id: "mustache", label: "Bigote" },
  { id: "blush", label: "Rubor" },
  { id: "freckles", label: "Pecas" },
  { id: "birthmark", label: "Lunar" },
] as const;

export type AdventurerFeature = (typeof ADVENTURER_FEATURES)[number]["id"];

export const ADVENTURER_SKIN_COLORS = [
  { hex: "f7e2cb", label: "Muy clara" },
  { hex: "f2d3b1", label: "Clara" },
  { hex: "ecad80", label: "Media cálida" },
  { hex: "d89c72", label: "Trigueña" },
  { hex: "9e5622", label: "Morena" },
  { hex: "763900", label: "Oscura" },
] as const;

export const ADVENTURER_HAIR_COLORS = [
  { hex: "0e0e0e", label: "Negro" },
  { hex: "562306", label: "Castaño oscuro" },
  { hex: "6a4e35", label: "Castaño" },
  { hex: "796a45", label: "Castaño ceniza" },
  { hex: "ac6511", label: "Miel" },
  { hex: "cb6820", label: "Cobrizo" },
  { hex: "ab2a18", label: "Pelirrojo" },
  { hex: "b9a05f", label: "Rubio oscuro" },
  { hex: "e5d7a3", label: "Rubio claro" },
  { hex: "afafaf", label: "Canoso / Gris" },
  { hex: "3eac2c", label: "Verde" },
  { hex: "85c2c6", label: "Turquesa" },
  { hex: "dba3be", label: "Rosa" },
  { hex: "592454", label: "Morado" },
] as const;

export const ADVENTURER_BG_COLORS = [
  { hex: "b6e3f4", label: "Cielo" },
  { hex: "c0aede", label: "Lavanda" },
  { hex: "d1d4f9", label: "Índigo suave" },
  { hex: "ffd5dc", label: "Rosa pastel" },
  { hex: "ffdfbf", label: "Durazno" },
  { hex: "fde68a", label: "Sol" },
  { hex: "d8f3dc", label: "Menta" },
  { hex: "e7e5e4", label: "Piedra" },
  { hex: "f5d0fe", label: "Lila" },
  { hex: "transparent", label: "Sin fondo" },
] as const;

export interface AdventurerConfig {
  hair: AdventurerHair | "none";
  hairColor: string;
  skinColor: string;
  eyes: AdventurerEyes;
  eyebrows: AdventurerEyebrows;
  mouth: AdventurerMouth;
  glasses: AdventurerGlasses | "none";
  earrings: AdventurerEarrings | "none";
  features: AdventurerFeature | "none";
  backgroundColor: string;
}

const HAIR_SET = new Set<string>(ADVENTURER_HAIR_ALL);
const EYES_SET = new Set<string>(ADVENTURER_EYES);
const EYEBROWS_SET = new Set<string>(ADVENTURER_EYEBROWS);
const MOUTH_SET = new Set<string>(ADVENTURER_MOUTHS);
const GLASSES_SET = new Set<string>(ADVENTURER_GLASSES);
const EARRINGS_SET = new Set<string>(ADVENTURER_EARRINGS);
const FEATURES_SET = new Set<string>(ADVENTURER_FEATURES.map((f) => f.id));
const HEX6_RE = /^[a-fA-F0-9]{6}$/;

export function isDiceBearAvatar(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed === DICEBEAR_ADVENTURER_PREFIX ||
    trimmed.startsWith(`${DICEBEAR_ADVENTURER_PREFIX}?`)
  );
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRand(state: { value: number }): number {
  state.value = (Math.imul(state.value, 1664525) + 1013904223) >>> 0;
  return state.value / 0x100000000;
}

function pick<T>(list: readonly T[], rand: () => number): T {
  const index = Math.floor(rand() * list.length);
  return list[Math.min(list.length - 1, Math.max(0, index))]!;
}

/**
 * Generates a balanced, pleasant Adventurer configuration.
 * Pass a seed (like a contact name) for a deterministic result,
 * or omit it for a fresh random combination.
 */
export function randomAdventurerConfig(seed?: string): AdventurerConfig {
  const state = {
    value: seed
      ? hashSeed(seed) || 1337
      : Math.floor(Math.random() * 0xffffffff) >>> 0,
  };
  const rand = seed ? () => nextRand(state) : () => Math.random();

  const naturalHairColors = ADVENTURER_HAIR_COLORS.slice(0, 10);
  const bgChoices = ADVENTURER_BG_COLORS.filter((c) => c.hex !== "transparent");

  return {
    hair: pick(ADVENTURER_HAIR_ALL, rand),
    hairColor: pick(naturalHairColors, rand).hex,
    skinColor: pick(ADVENTURER_SKIN_COLORS, rand).hex,
    eyes: pick(ADVENTURER_EYES, rand),
    eyebrows: pick(ADVENTURER_EYEBROWS, rand),
    mouth: pick(ADVENTURER_MOUTHS, rand),
    glasses: rand() < 0.25 ? pick(ADVENTURER_GLASSES, rand) : "none",
    earrings: rand() < 0.2 ? pick(ADVENTURER_EARRINGS, rand) : "none",
    features: rand() < 0.2 ? pick(ADVENTURER_FEATURES, rand).id : "none",
    backgroundColor: pick(bgChoices, rand).hex,
  };
}

export function serializeAdventurerRecipe(config: AdventurerConfig): string {
  const params = new URLSearchParams();
  params.set("hair", config.hair);
  params.set("hairColor", config.hairColor.toLowerCase());
  params.set("skin", config.skinColor.toLowerCase());
  params.set("eyes", config.eyes);
  params.set("eyebrows", config.eyebrows);
  params.set("mouth", config.mouth);
  params.set("glasses", config.glasses);
  params.set("earrings", config.earrings);
  params.set("features", config.features);
  params.set("bg", config.backgroundColor.toLowerCase());
  return `${DICEBEAR_ADVENTURER_PREFIX}?${params.toString()}`;
}

function cleanColor(value: string | null, fallback: string, allowTransparent = false): string {
  if (!value) return fallback;
  const lower = value.toLowerCase();
  if (allowTransparent && lower === "transparent") return "transparent";
  return HEX6_RE.test(lower) ? lower : fallback;
}

export function parseAdventurerRecipe(
  recipe: string | null | undefined,
  fallbackSeed?: string
): AdventurerConfig {
  const base = randomAdventurerConfig(fallbackSeed || "crm-adventurer");
  if (!isDiceBearAvatar(recipe)) return base;

  const trimmed = recipe!.trim();
  const qIndex = trimmed.indexOf("?");
  if (qIndex === -1) return base;

  const params = new URLSearchParams(trimmed.slice(qIndex + 1));
  const seedParam = params.get("seed");
  const seeded = seedParam ? randomAdventurerConfig(seedParam) : base;

  const hair = params.get("hair");
  const eyes = params.get("eyes");
  const eyebrows = params.get("eyebrows");
  const mouth = params.get("mouth");
  const glasses = params.get("glasses");
  const earrings = params.get("earrings");
  const features = params.get("features");

  return {
    hair:
      hair === "none"
        ? "none"
        : hair && HAIR_SET.has(hair)
          ? (hair as AdventurerHair)
          : seeded.hair,
    hairColor: cleanColor(params.get("hairColor"), seeded.hairColor),
    skinColor: cleanColor(params.get("skin"), seeded.skinColor),
    eyes: eyes && EYES_SET.has(eyes) ? (eyes as AdventurerEyes) : seeded.eyes,
    eyebrows:
      eyebrows && EYEBROWS_SET.has(eyebrows)
        ? (eyebrows as AdventurerEyebrows)
        : seeded.eyebrows,
    mouth:
      mouth && MOUTH_SET.has(mouth) ? (mouth as AdventurerMouth) : seeded.mouth,
    glasses:
      glasses === "none"
        ? "none"
        : glasses && GLASSES_SET.has(glasses)
          ? (glasses as AdventurerGlasses)
          : seeded.glasses,
    earrings:
      earrings === "none"
        ? "none"
        : earrings && EARRINGS_SET.has(earrings)
          ? (earrings as AdventurerEarrings)
          : seeded.earrings,
    features:
      features === "none"
        ? "none"
        : features && FEATURES_SET.has(features)
          ? (features as AdventurerFeature)
          : seeded.features,
    backgroundColor: cleanColor(params.get("bg"), seeded.backgroundColor, true),
  };
}

const MAX_CACHE_ENTRIES = 600;
const dataUriCache = new Map<string, string>();

/**
 * Renders a DiceBear Adventurer avatar locally as an SVG data URI, with in-memory caching.
 */
export function renderAdventurerDataUri(
  input: AdventurerConfig | string
): string {
  const config =
    typeof input === "string" ? parseAdventurerRecipe(input) : input;
  const cacheKey = serializeAdventurerRecipe(config);
  const cached = dataUriCache.get(cacheKey);
  if (cached) return cached;

  const options: Record<string, unknown> = {
    seed: "crm",
    skinColor: `#${config.skinColor}`,
    hairColor: `#${config.hairColor}`,
    eyesVariant: config.eyes,
    eyebrowsVariant: config.eyebrows,
    mouthVariant: config.mouth,
    backgroundColor:
      config.backgroundColor === "transparent"
        ? "#00000000"
        : `#${config.backgroundColor}`,
    hairProbability: config.hair === "none" ? 0 : 100,
    ...(config.hair !== "none" ? { hairVariant: config.hair } : {}),
    glassesProbability: config.glasses === "none" ? 0 : 100,
    ...(config.glasses !== "none" ? { glassesVariant: config.glasses } : {}),
    earringsProbability: config.earrings === "none" ? 0 : 100,
    ...(config.earrings !== "none" ? { earringsVariant: config.earrings } : {}),
    detailsProbability: config.features === "none" ? 0 : 100,
    ...(config.features !== "none" ? { detailsVariant: config.features } : {}),
  };

  const uri = new Avatar(adventurerStyle, options).toDataUri();

  if (dataUriCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = dataUriCache.keys().next().value;
    if (oldestKey) dataUriCache.delete(oldestKey);
  }
  dataUriCache.set(cacheKey, uri);
  return uri;
}

export type AdventurerPart =
  | "hair"
  | "eyes"
  | "eyebrows"
  | "mouth"
  | "glasses"
  | "earrings"
  | "features";

const partStyleCache = new Map<AdventurerPart, Style>();
const partDataUriCache = new Map<string, string>();

function getPartComponentName(part: AdventurerPart): string {
  return part === "features" ? "details" : part;
}

function getPartStyle(part: AdventurerPart): Style {
  const existing = partStyleCache.get(part);
  if (existing) return existing;

  const componentName = getPartComponentName(part);
  const components = adventurerDefinition.components as Record<
    string,
    { width: number; height: number; variants: Record<string, unknown> }
  >;
  const comp = components[componentName];
  if (!comp) {
    throw new Error(`Componente DiceBear desconocido: ${componentName}`);
  }

  const miniDefinition = {
    canvas: {
      width: comp.width,
      height: comp.height,
      elements: [{ type: "component", name: componentName }],
    },
    components: { [componentName]: comp },
    colors: adventurerDefinition.colors,
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const style = new Style(miniDefinition as any);
  partStyleCache.set(part, style);
  return style;
}

/**
 * Renders ONLY an isolated Adventurer part (hair, eyes, eyebrows, mouth,
 * glasses, earrings, or facial detail) on a transparent canvas with its tight
 * native viewBox, so option tiles show the feature itself instead of the full face.
 */
export function renderAdventurerPartDataUri(
  part: AdventurerPart,
  variant: string,
  colors?: { hairColor?: string; skinColor?: string }
): string {
  const hairColor = cleanColor(colors?.hairColor ?? null, "562306");
  const skinColor = cleanColor(colors?.skinColor ?? null, "ecad80");
  const cacheKey = `${part}:${variant}:${hairColor}:${skinColor}`;
  const cached = partDataUriCache.get(cacheKey);
  if (cached) return cached;

  const componentName = getPartComponentName(part);
  const style = getPartStyle(part);
  const uri = new Avatar(style, {
    seed: "crm-part",
    hairColor: `#${hairColor}`,
    skinColor: `#${skinColor}`,
    backgroundColor: "#00000000",
    [`${componentName}Variant`]: variant,
    [`${componentName}Probability`]: 100,
  }).toDataUri();

  if (partDataUriCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = partDataUriCache.keys().next().value;
    if (oldestKey) partDataUriCache.delete(oldestKey);
  }
  partDataUriCache.set(cacheKey, uri);
  return uri;
}
