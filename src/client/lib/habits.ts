import type {
  Habit,
  HabitArea,
  HabitColor,
  HabitKind,
  HabitLog,
  HabitsTodaySummary,
} from "../../shared/types";

export type PlantStageKey = "seed" | "sprout" | "strong" | "bloomed";

export interface PlantStageMeta {
  key: PlantStageKey;
  level: number;
  emoji: string;
  label: string;
  description: string;
  pillCls: string;
}

export const PLANT_STAGES: Record<PlantStageKey, PlantStageMeta> = {
  seed: {
    key: "seed",
    level: 0,
    emoji: "🌰",
    label: "Semilla",
    description: "Empezando la semana",
    pillCls:
      "bg-stone-100 text-stone-600 ring-stone-200 dark:bg-white/[0.06] dark:text-stone-300 dark:ring-white/[0.1]",
  },
  sprout: {
    key: "sprout",
    level: 1,
    emoji: "🌱",
    label: "Brote",
    description: "Tomando ritmo",
    pillCls:
      "bg-lime-50 text-lime-700 ring-lime-200 dark:bg-lime-500/15 dark:text-lime-300 dark:ring-lime-400/25",
  },
  strong: {
    key: "strong",
    level: 2,
    emoji: "🪴",
    label: "Fuerte",
    description: "Hábito sólido",
    pillCls:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
  },
  bloomed: {
    key: "bloomed",
    level: 3,
    emoji: "🌸",
    label: "Florecida",
    description: "Semana dominada",
    pillCls:
      "bg-pink-50 text-pink-700 ring-pink-200 dark:bg-pink-500/15 dark:text-pink-300 dark:ring-pink-400/25",
  },
};

export function getPlantStage(completedDaysInWeek: number): PlantStageMeta {
  if (completedDaysInWeek >= 6) return PLANT_STAGES.bloomed;
  if (completedDaysInWeek >= 4) return PLANT_STAGES.strong;
  if (completedDaysInWeek >= 2) return PLANT_STAGES.sprout;
  return PLANT_STAGES.seed;
}

export const HABIT_AREA_META: Record<
  HabitArea,
  { emoji: string; label: string; defaultColor: HabitColor }
> = {
  Mañana: { emoji: "🌅", label: "Mañana", defaultColor: "emerald" },
  Trabajo: { emoji: "💻", label: "Trabajo", defaultColor: "indigo" },
  Aprendizaje: { emoji: "📚", label: "Aprendizaje", defaultColor: "sky" },
  Noche: { emoji: "🌙", label: "Noche", defaultColor: "amber" },
};

export const HABIT_KIND_META: Record<
  HabitKind,
  { emoji: string; label: string; hint: string }
> = {
  boolean: {
    emoji: "✓",
    label: "Sí / No",
    hint: "1 clic marca ✓",
  },
  counter: {
    emoji: "🔢",
    label: "Hechos (Contador)",
    hint: "Cada clic suma +1 bloque",
  },
  percent: {
    emoji: "◔",
    label: "Porcentaje (%)",
    hint: "Avanza en pasos de 25%",
  },
};

export const HABIT_COLOR_META: Record<
  HabitColor,
  {
    label: string;
    stroke: string;
    fillBg: string;
    ringCls: string;
    swatch: string;
    heat: [string, string, string, string];
  }
> = {
  emerald: {
    label: "Esmeralda",
    stroke: "#34d399",
    fillBg: "bg-emerald-500 text-white shadow-emerald-500/30",
    ringCls: "ring-emerald-400/40",
    swatch: "bg-emerald-400",
    heat: [
      "bg-emerald-500/20",
      "bg-emerald-500/45",
      "bg-emerald-500/70",
      "bg-emerald-400",
    ],
  },
  sky: {
    label: "Cielo",
    stroke: "#38bdf8",
    fillBg: "bg-sky-500 text-white shadow-sky-500/30",
    ringCls: "ring-sky-400/40",
    swatch: "bg-sky-400",
    heat: [
      "bg-sky-500/20",
      "bg-sky-500/45",
      "bg-sky-500/70",
      "bg-sky-400",
    ],
  },
  violet: {
    label: "Violeta",
    stroke: "#a78bfa",
    fillBg: "bg-violet-500 text-white shadow-violet-500/30",
    ringCls: "ring-violet-400/40",
    swatch: "bg-violet-400",
    heat: [
      "bg-violet-500/20",
      "bg-violet-500/45",
      "bg-violet-500/70",
      "bg-violet-400",
    ],
  },
  indigo: {
    label: "Índigo",
    stroke: "#818cf8",
    fillBg: "bg-indigo-500 text-white shadow-indigo-500/30",
    ringCls: "ring-indigo-400/40",
    swatch: "bg-indigo-400",
    heat: [
      "bg-indigo-500/20",
      "bg-indigo-500/45",
      "bg-indigo-500/70",
      "bg-indigo-400",
    ],
  },
  amber: {
    label: "Ámbar",
    stroke: "#fbbf24",
    fillBg: "bg-amber-500 text-stone-950 shadow-amber-500/30",
    ringCls: "ring-amber-400/40",
    swatch: "bg-amber-400",
    heat: [
      "bg-amber-500/20",
      "bg-amber-500/45",
      "bg-amber-500/70",
      "bg-amber-400",
    ],
  },
};

export function getNextHabitLogValue(
  habit: Pick<Habit, "kind" | "target_value">,
  currentValue: number
): number {
  const safe = Math.max(0, Math.round(currentValue || 0));
  if (habit.kind === "boolean") {
    return safe >= 1 ? 0 : 1;
  }
  if (habit.kind === "percent") {
    if (safe >= 100) return 0;
    const next = Math.min(100, Math.floor(safe / 25) * 25 + 25);
    return next;
  }
  const target = Math.max(1, habit.target_value || 1);
  return safe >= target ? 0 : safe + 1;
}

export function getHabitLogProgress(
  habit: Pick<Habit, "kind" | "target_value">,
  value: number
): number {
  const safe = Math.max(0, value || 0);
  if (habit.kind === "boolean") return safe >= 1 ? 1 : 0;
  if (habit.kind === "percent") return Math.min(1, safe / 100);
  const target = Math.max(1, habit.target_value || 1);
  return Math.min(1, safe / target);
}

export function isHabitLogCompleted(
  habit: Pick<Habit, "kind" | "target_value">,
  value: number
): boolean {
  return getHabitLogProgress(habit, value) >= 1;
}

export function formatHabitGoalMeta(habit: Habit): string {
  if (habit.kind === "boolean") {
    return habit.unit_label ? habit.unit_label : "Sí / No";
  }
  if (habit.kind === "counter") {
    return `${habit.target_value} ${habit.unit_label || "bloques"}`;
  }
  return habit.unit_label ? habit.unit_label : "0–100%";
}

/* ---------- Fechas de semana (Lunes – Domingo) ---------- */

const SHORT_DAYS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];
const SHORT_MONTHS = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

export function localTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftISODate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getMondayOfWeek(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  return shiftISODate(iso, diffToMonday);
}

export function shiftWeek(weekStartIso: string, deltaWeeks: number): string {
  return shiftISODate(weekStartIso, deltaWeeks * 7);
}

export interface WeekDayInfo {
  date: string;
  dayLabel: string;
  dayNum: number;
  isToday: boolean;
  isFuture: boolean;
}

export function getWeekDays(
  weekStartIso: string,
  todayIso: string
): WeekDayInfo[] {
  const days: WeekDayInfo[] = [];
  for (let i = 0; i < 7; i++) {
    const date = shiftISODate(weekStartIso, i);
    const dayNum = Number(date.slice(8, 10));
    days.push({
      date,
      dayLabel: SHORT_DAYS[i],
      dayNum,
      isToday: date === todayIso,
      isFuture: date > todayIso,
    });
  }
  return days;
}

export function formatWeekRangeLabel(
  weekStartIso: string,
  todayIso: string
): string {
  const weekEndIso = shiftISODate(weekStartIso, 6);
  const sDay = Number(weekStartIso.slice(8, 10));
  const eDay = Number(weekEndIso.slice(8, 10));
  const sMonth = SHORT_MONTHS[Number(weekStartIso.slice(5, 7)) - 1] ?? "";
  const eMonth = SHORT_MONTHS[Number(weekEndIso.slice(5, 7)) - 1] ?? "";
  const range =
    sMonth === eMonth
      ? `${sDay} – ${eDay} ${eMonth}`
      : `${sDay} ${sMonth} – ${eDay} ${eMonth}`;

  const currentMonday = getMondayOfWeek(todayIso);
  if (weekStartIso === currentMonday) {
    return `${range} · Esta semana`;
  }
  if (weekStartIso === shiftWeek(currentMonday, -1)) {
    return `${range} · Semana pasada`;
  }
  return range;
}

/* ---------- Rachas, resumen semanal y mapa de calor ---------- */

export function buildLogMap(logs: HabitLog[]): Map<string, HabitLog> {
  const map = new Map<string, HabitLog>();
  for (const log of logs) {
    map.set(`${log.habit_id}|${log.date}`, log);
  }
  return map;
}

export function computeHabitStreak(
  habitId: string,
  logMap: Map<string, HabitLog>,
  todayIso: string
): number {
  const todayLog = logMap.get(`${habitId}|${todayIso}`);
  let cursor = todayLog?.completed ? todayIso : shiftISODate(todayIso, -1);
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const entry = logMap.get(`${habitId}|${cursor}`);
    if (entry?.completed) {
      streak += 1;
      cursor = shiftISODate(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

export function computeGardenStreak(
  habits: Habit[],
  logMap: Map<string, HabitLog>,
  todayIso: string
): number {
  if (habits.length === 0) return 0;
  const hasAnyCompleted = (date: string) =>
    habits.some((h) => logMap.get(`${h.id}|${date}`)?.completed);

  let cursor = hasAnyCompleted(todayIso)
    ? todayIso
    : shiftISODate(todayIso, -1);
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    if (hasAnyCompleted(cursor)) {
      streak += 1;
      cursor = shiftISODate(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

export function computeHabitWeekStats(
  habit: Habit,
  weekDays: WeekDayInfo[],
  logMap: Map<string, HabitLog>
): { completedDays: number; avgPct: number; badgeLabel: string } {
  let completedDays = 0;
  let progressSum = 0;
  for (const day of weekDays) {
    const log = logMap.get(`${habit.id}|${day.date}`);
    const val = log?.value ?? 0;
    const progress = getHabitLogProgress(habit, val);
    progressSum += progress;
    if (log?.completed || progress >= 1) {
      completedDays += 1;
    }
  }
  const avgPct = Math.round((progressSum / 7) * 100);
  const badgeLabel =
    habit.kind === "percent" ? `${avgPct}%` : `${completedDays}/7`;
  return { completedDays, avgPct, badgeLabel };
}

export function getPulseMessage(pct: number, totalHabits: number): string {
  if (totalHabits === 0) {
    return "Planta tu primer hábito para dar vida a tu jardín.";
  }
  if (pct <= 0) {
    return "Nuevo día, vamos por tu primer hábito.";
  }
  if (pct >= 100) {
    return "✨ ¡Día perfecto! Todo tu jardín está al 100%.";
  }
  if (pct >= 60) {
    return "¡Excelente avance! Tus plantas están brillando hoy.";
  }
  return "¡Buen ritmo! Tus plantas están tomando fuerza.";
}

export interface HeatmapCell {
  date: string;
  label: string;
  progress: number;
  value: number;
  completed: boolean;
  isToday: boolean;
}

export function buildLast28Days(
  todayIso: string,
  habit: Habit,
  logMap: Map<string, HabitLog>
): HeatmapCell[] {
  const cells: HeatmapCell[] = [];
  for (let i = 27; i >= 0; i--) {
    const date = shiftISODate(todayIso, -i);
    const log = logMap.get(`${habit.id}|${date}`);
    const value = log?.value ?? 0;
    const progress = getHabitLogProgress(habit, value);
    const dayNum = Number(date.slice(8, 10));
    const monthName = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? "";
    cells.push({
      date,
      label: `${dayNum} ${monthName}`,
      progress,
      value,
      completed: Boolean(log?.completed || progress >= 1),
      isToday: date === todayIso,
    });
  }
  return cells;
}

/* ---------- Sincronización en vivo con el menú lateral ---------- */

const HABITS_CHANGED_EVENT = "crm:habits-changed";

export function notifyHabitsChanged(summary?: HabitsTodaySummary): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<HabitsTodaySummary | undefined>(HABITS_CHANGED_EVENT, {
      detail: summary,
    })
  );
}

export function onHabitsChanged(
  listener: (summary?: HabitsTodaySummary) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<HabitsTodaySummary | undefined>;
    listener(custom.detail);
  };
  window.addEventListener(HABITS_CHANGED_EVENT, handler);
  return () => window.removeEventListener(HABITS_CHANGED_EVENT, handler);
}
