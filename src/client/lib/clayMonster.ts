import { Avatar, Style } from "@dicebear/core/lite";
import clayDefinition from "@dicebear/styles/clay.json";
import type { MonsterMood, Task, TaskArea, TaskMonster } from "../../shared/types";
import { isTaskOverdue } from "./tasks";

const clayStyle = new Style(clayDefinition);

export const DICEBEAR_CLAY_PREFIX = "dicebear:clay";

export const CLAY_BODIES = [
  { id: "blob", label: "Gota" },
  { id: "gumdrop", label: "Gomita" },
  { id: "boulder", label: "Roca" },
  { id: "bell", label: "Campana" },
  { id: "cube", label: "Cubo" },
  { id: "egg", label: "Huevo" },
  { id: "pear", label: "Pera" },
  { id: "dollop", label: "Copete" },
  { id: "loaf", label: "Pecoso" },
  { id: "squat", label: "Bajito" },
  { id: "column", label: "Columna" },
  { id: "lean", label: "Inclinado" },
  { id: "slug", label: "Oruga" },
  { id: "stack", label: "Apilado" },
] as const;

export type ClayBody = (typeof CLAY_BODIES)[number]["id"];

export const CLAY_EYES = [
  { id: "googly", label: "Saltones" },
  { id: "happy", label: "Felices" },
  { id: "big", label: "Grandes" },
  { id: "dots", label: "Puntitos" },
  { id: "even", label: "Normales" },
  { id: "wink", label: "Guiño" },
  { id: "trio", label: "Tres ojos" },
  { id: "mono", label: "Cíclope" },
  { id: "side", label: "De lado" },
  { id: "up", label: "Arriba" },
  { id: "down", label: "Abajo" },
  { id: "inward", label: "Bizco" },
  { id: "outward", label: "Distraído" },
  { id: "tiny", label: "Chiquitos" },
  { id: "pinprick", label: "Alfiler" },
] as const;

export type ClayEyes = (typeof CLAY_EYES)[number]["id"];

export const CLAY_MOUTHS = [
  { id: "smile", label: "Sonrisa" },
  { id: "grin", label: "Picardía" },
  { id: "smileBig", label: "Gran sonrisa" },
  { id: "laugh", label: "Risa" },
  { id: "toothy", label: "Dientón" },
  { id: "teeth", label: "Mordida" },
  { id: "cat", label: "Gatito" },
  { id: "smileTongue", label: "Lengüita" },
  { id: "tongue", label: "Saca lengua" },
  { id: "smirk", label: "Canchero" },
  { id: "open", label: "Sorpresa" },
  { id: "openSmall", label: "Oh" },
  { id: "o", label: "O" },
  { id: "dot", label: "Puntito" },
  { id: "line", label: "Serio" },
  { id: "wavy", label: "Nervioso" },
  { id: "zigzag", label: "Zigzag" },
  { id: "pout", label: "Puchero" },
  { id: "frown", label: "Ceño" },
  { id: "uu", label: "Mimado" },
] as const;

export type ClayMouth = (typeof CLAY_MOUTHS)[number]["id"];

export const CLAY_TOPS = [
  { id: "antenna", label: "Antena" },
  { id: "horns", label: "Cuernos" },
  { id: "hornsSmall", label: "Cuernitos" },
  { id: "ears", label: "Orejas" },
  { id: "spikes", label: "Púas" },
  { id: "crest", label: "Cresta" },
  { id: "tuft", label: "Mechón" },
  { id: "curl", label: "Rizo" },
  { id: "swirl", label: "Remolino" },
  { id: "loop", label: "Aro" },
  { id: "peak", label: "Pico" },
  { id: "nub", label: "Botón" },
  { id: "pellet", label: "Bolita" },
] as const;

export type ClayTop = (typeof CLAY_TOPS)[number]["id"];

export const CLAY_PATTERNS = [
  { id: "buttons", label: "Botones" },
  { id: "freckles", label: "Pecas" },
  { id: "zig", label: "Zigzag" },
  { id: "checker", label: "Cuadros" },
  { id: "spiral", label: "Espiral" },
  { id: "coil", label: "Resorte" },
  { id: "patch", label: "Parche" },
  { id: "pellets", label: "Lunares" },
  { id: "prints", label: "Huellas" },
  { id: "stitches", label: "Costuras" },
] as const;

export type ClayPattern = (typeof CLAY_PATTERNS)[number]["id"];

export const CLAY_BODY_COLORS = [
  { hex: "d99277", label: "Coral arcilla" },
  { hex: "c4795c", label: "Terracota" },
  { hex: "cf9f52", label: "Mostaza" },
  { hex: "e0bd6a", label: "Miel" },
  { hex: "a8b37e", label: "Salvia" },
  { hex: "8ba06b", label: "Musgo" },
  { hex: "83b0a4", label: "Menta" },
  { hex: "86a5c3", label: "Cielo" },
  { hex: "9793bd", label: "Índigo suave" },
  { hex: "ab8bbd", label: "Lavanda" },
  { hex: "cd8ea6", label: "Rosa arcilla" },
  { hex: "b3a696", label: "Piedra" },
] as const;

export const CLAY_BG_COLORS = [
  { hex: "transparent", label: "Sin fondo" },
  { hex: "f7e3d9", label: "Durazno" },
  { hex: "f9e8cf", label: "Crema" },
  { hex: "eff0da", label: "Oliva claro" },
  { hex: "e3efe9", label: "Menta suave" },
  { hex: "e2ecf4", label: "Cielo suave" },
  { hex: "e9e7f4", label: "Lila suave" },
  { hex: "f4e4ef", label: "Rosa suave" },
  { hex: "ece8e2", label: "Piedra clara" },
] as const;

export interface ClayMonsterConfig {
  body: ClayBody;
  eyes: ClayEyes;
  mouth: ClayMouth;
  top: ClayTop | "none";
  pattern: ClayPattern | "none";
  bodyColor: string;
  accentColor: string;
  backgroundColor: string;
}

export const DEFAULT_MONSTERS_BY_AREA: Record<
  TaskArea,
  { name: string; recipe: string }
> = {
  Trabajo: {
    name: "Burocratín",
    recipe:
      "dicebear:clay?body=blob&eyes=googly&mouth=grin&top=antenna&pattern=buttons&bodyColor=d99277&accentColor=86a5c3&bg=transparent",
  },
  Personal: {
    name: "Casero",
    recipe:
      "dicebear:clay?body=gumdrop&eyes=happy&mouth=smile&top=ears&pattern=freckles&bodyColor=a8b37e&accentColor=e0bd6a&bg=transparent",
  },
  Proyectos: {
    name: "Chispita",
    recipe:
      "dicebear:clay?body=boulder&eyes=big&mouth=toothy&top=horns&pattern=zig&bodyColor=ab8bbd&accentColor=83b0a4&bg=transparent",
  },
};

export function fallbackMonsters(): TaskMonster[] {
  const now = new Date().toISOString();
  return (["Trabajo", "Personal", "Proyectos"] as TaskArea[]).map((area) => ({
    area,
    name: DEFAULT_MONSTERS_BY_AREA[area].name,
    avatar_recipe: DEFAULT_MONSTERS_BY_AREA[area].recipe,
    updated_at: now,
  }));
}

const BODY_SET = new Set<string>(CLAY_BODIES.map((b) => b.id));
const EYES_SET = new Set<string>(CLAY_EYES.map((e) => e.id));
const MOUTH_SET = new Set<string>(CLAY_MOUTHS.map((m) => m.id));
const TOP_SET = new Set<string>(CLAY_TOPS.map((t) => t.id));
const PATTERN_SET = new Set<string>(CLAY_PATTERNS.map((p) => p.id));
const HEX6_RE = /^[a-fA-F0-9]{6}$/;

export function isClayMonsterRecipe(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed === DICEBEAR_CLAY_PREFIX ||
    trimmed.startsWith(`${DICEBEAR_CLAY_PREFIX}?`)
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

export function randomClayMonsterConfig(seed?: string): ClayMonsterConfig {
  const state = {
    value: seed
      ? hashSeed(seed) || 2026
      : Math.floor(Math.random() * 0xffffffff) >>> 0,
  };
  const rand = seed ? () => nextRand(state) : () => Math.random();

  const bodyColor = pick(CLAY_BODY_COLORS, rand).hex;
  const accentChoices = CLAY_BODY_COLORS.filter((c) => c.hex !== bodyColor);
  const accentColor = pick(accentChoices, rand).hex;

  return {
    body: pick(CLAY_BODIES, rand).id,
    eyes: pick(CLAY_EYES, rand).id,
    mouth: pick(CLAY_MOUTHS, rand).id,
    top: rand() < 0.85 ? pick(CLAY_TOPS, rand).id : "none",
    pattern: rand() < 0.75 ? pick(CLAY_PATTERNS, rand).id : "none",
    bodyColor,
    accentColor,
    backgroundColor: "transparent",
  };
}

export function serializeClayMonsterRecipe(config: ClayMonsterConfig): string {
  const params = new URLSearchParams();
  params.set("body", config.body);
  params.set("eyes", config.eyes);
  params.set("mouth", config.mouth);
  params.set("top", config.top);
  params.set("pattern", config.pattern);
  params.set("bodyColor", config.bodyColor.toLowerCase());
  params.set("accentColor", config.accentColor.toLowerCase());
  params.set("bg", config.backgroundColor.toLowerCase());
  return `${DICEBEAR_CLAY_PREFIX}?${params.toString()}`;
}

function cleanColor(
  value: string | null,
  fallback: string,
  allowTransparent = false
): string {
  if (!value) return fallback;
  const lower = value.toLowerCase();
  if (allowTransparent && lower === "transparent") return "transparent";
  return HEX6_RE.test(lower) ? lower : fallback;
}

export function parseClayMonsterRecipe(
  recipe: string | null | undefined,
  fallbackArea: TaskArea = "Trabajo"
): ClayMonsterConfig {
  const fallbackStr = DEFAULT_MONSTERS_BY_AREA[fallbackArea].recipe;
  const source = isClayMonsterRecipe(recipe) ? recipe!.trim() : fallbackStr;
  const qIndex = source.indexOf("?");
  const base = randomClayMonsterConfig(fallbackArea);
  if (qIndex === -1) return base;

  const params = new URLSearchParams(source.slice(qIndex + 1));
  const body = params.get("body");
  const eyes = params.get("eyes");
  const mouth = params.get("mouth");
  const top = params.get("top");
  const pattern = params.get("pattern");

  return {
    body: body && BODY_SET.has(body) ? (body as ClayBody) : base.body,
    eyes: eyes && EYES_SET.has(eyes) ? (eyes as ClayEyes) : base.eyes,
    mouth: mouth && MOUTH_SET.has(mouth) ? (mouth as ClayMouth) : base.mouth,
    top:
      top === "none"
        ? "none"
        : top && TOP_SET.has(top)
          ? (top as ClayTop)
          : base.top,
    pattern:
      pattern === "none"
        ? "none"
        : pattern && PATTERN_SET.has(pattern)
          ? (pattern as ClayPattern)
          : base.pattern,
    bodyColor: cleanColor(params.get("bodyColor"), base.bodyColor),
    accentColor: cleanColor(params.get("accentColor"), base.accentColor),
    backgroundColor: cleanColor(params.get("bg"), "transparent", true),
  };
}

const MAX_CACHE = 400;
const clayUriCache = new Map<string, string>();

export function renderClayMonsterDataUri(
  input: ClayMonsterConfig | string,
  opts?: { animated?: boolean; speed?: number }
): string {
  const config =
    typeof input === "string" ? parseClayMonsterRecipe(input) : input;
  const animated = Boolean(opts?.animated);
  const speed = opts?.speed ?? 1;
  const cacheKey = `${serializeClayMonsterRecipe(config)}|a=${animated ? 1 : 0}|s=${speed}`;
  const cached = clayUriCache.get(cacheKey);
  if (cached) return cached;

  const options: Record<string, unknown> = {
    seed: "crm-monster",
    bodyVariant: config.body,
    eyesVariant: config.eyes,
    mouthVariant: config.mouth,
    bodyColor: `#${config.bodyColor}`,
    accentColor: `#${config.accentColor}`,
    backgroundColor:
      config.backgroundColor === "transparent"
        ? "#00000000"
        : `#${config.backgroundColor}`,
    topProbability: config.top === "none" ? 0 : 100,
    ...(config.top !== "none" ? { topVariant: config.top } : {}),
    patternProbability: config.pattern === "none" ? 0 : 100,
    ...(config.pattern !== "none" ? { patternVariant: config.pattern } : {}),
    animation: animated,
    animationSpeed: speed,
    animationRespectReducedMotion: true,
  };

  const uri = new Avatar(clayStyle, options).toDataUri();

  if (clayUriCache.size >= MAX_CACHE) {
    const oldest = clayUriCache.keys().next().value;
    if (oldest) clayUriCache.delete(oldest);
  }
  clayUriCache.set(cacheKey, uri);
  return uri;
}

/* ---------- Estado de ánimo y sincronización ---------- */

function todayIsoLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getMonsterMood(tasks: Task[], area: TaskArea): MonsterMood {
  const open = tasks.filter((t) => t.area === area && t.status !== "done");
  if (open.length === 0) return "calm";
  const today = todayIsoLocal();
  const hasUrgent = open.some(
    (t) =>
      t.priority === "alta" ||
      isTaskOverdue(t) ||
      (t.due_date !== null && t.due_date <= today)
  );
  return hasUrgent ? "rowdy" : "restless";
}

export function getLooseMonstersCount(tasks: Task[]): number {
  const openAreas = new Set<TaskArea>();
  for (const t of tasks) {
    if (t.status !== "done") openAreas.add(t.area);
  }
  return openAreas.size;
}

export const MONSTER_MOOD_META: Record<
  MonsterMood,
  {
    label: string;
    shortLabel: string;
    badgeCls: string;
    dotCls: string;
    description: string;
  }
> = {
  calm: {
    label: "Dormido",
    shortLabel: "En calma",
    badgeCls:
      "bg-emerald-500/12 text-emerald-700 ring-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
    dotCls: "bg-emerald-500",
    description: "Sin tareas abiertas · descansando en Plaza",
  },
  restless: {
    label: "Inquieto",
    shortLabel: "Inquieto",
    badgeCls:
      "bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
    dotCls: "bg-amber-500",
    description: "Con tareas abiertas · rondando en Plaza",
  },
  rowdy: {
    label: "Alborotado",
    shortLabel: "Alborotado",
    badgeCls:
      "bg-rose-500/12 text-rose-700 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25",
    dotCls: "bg-rose-500",
    description: "Tiene tareas urgentes o de prioridad alta",
  },
};

export const TASKS_MONSTERS_EVENT = "crm:tasks-monsters-changed";

export function emitTasksMonstersChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TASKS_MONSTERS_EVENT));
  }
}

export function onTasksMonstersChanged(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(TASKS_MONSTERS_EVENT, listener);
  return () => window.removeEventListener(TASKS_MONSTERS_EVENT, listener);
}
