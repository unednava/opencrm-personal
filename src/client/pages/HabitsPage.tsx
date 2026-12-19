import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Flame,
  LoaderCircle,
  Plus,
  Sparkles,
  Sprout,
} from "lucide-react";
import type {
  Contact,
  Habit,
  HabitArea,
  HabitColor,
  HabitKind,
  HabitLog,
  HabitsTodaySummary,
} from "../../shared/types";
import { HABIT_AREAS, HABIT_COLORS, HABIT_KINDS } from "../../shared/types";
import { api } from "../lib/api";
import { crmQueryKeys, invalidateCrmQueries } from "../lib/queryClient";
import {
  buildLast28Days,
  buildLogMap,
  computeGardenStreak,
  computeHabitStreak,
  computeHabitWeekStats,
  formatHabitGoalMeta,
  formatWeekRangeLabel,
  getHabitLogProgress,
  getMondayOfWeek,
  getNextHabitLogValue,
  getPlantStage,
  getPulseMessage,
  getWeekDays,
  HABIT_AREA_META,
  HABIT_COLOR_META,
  HABIT_KIND_META,
  isHabitLogCompleted,
  localTodayISO,
  notifyHabitsChanged,
  PLANT_STAGES,
  shiftISODate,
  shiftWeek,
} from "../lib/habits";
import { btnSecondary, cardCls, cx, inputCls, labelCls } from "../lib/ui";
import { Avatar, DeleteButton, ErrorBanner, Field } from "../components/primitives";
import { Modal } from "../components/Modal";
import { useToast } from "../lib/toast";

/* ------------------------------------------------------------------ */
/* Constantes                                                          */
/* ------------------------------------------------------------------ */

const GRID_ROW =
  "grid grid-cols-[minmax(9.25rem,1.45fr)_repeat(7,minmax(1.85rem,0.5fr))_3.1rem] items-center gap-x-0.5 sm:grid-cols-[minmax(9.5rem,1.45fr)_repeat(7,minmax(2rem,0.55fr))_4rem] sm:gap-x-1";

const NO_SCROLLBAR = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

type HabitsQueryData = Awaited<ReturnType<typeof api.getHabits>>;

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const CELL_RING_RADIUS = 15.5;
const CELL_RING_CIRCUMFERENCE = 2 * Math.PI * CELL_RING_RADIUS;

type AreaFilter = "all" | HabitArea;

const IDEA_PRESETS: Array<{
  name: string;
  area: HabitArea;
  kind: HabitKind;
  target_value: number;
  unit_label: string;
  color: HabitColor;
}> = [
  {
    name: "Rutina de despertar",
    area: "Mañana",
    kind: "boolean",
    target_value: 1,
    unit_label: "",
    color: "emerald",
  },
  {
    name: "Practicar inglés",
    area: "Aprendizaje",
    kind: "percent",
    target_value: 100,
    unit_label: "30 min",
    color: "sky",
  },
  {
    name: "Practicar programación",
    area: "Aprendizaje",
    kind: "counter",
    target_value: 3,
    unit_label: "bloques",
    color: "violet",
  },
];

/* ------------------------------------------------------------------ */
/* Utilidades locales                                                  */
/* ------------------------------------------------------------------ */

function todaySummary(
  habits: Habit[],
  logMap: Map<string, HabitLog>,
  todayIso: string
): HabitsTodaySummary {
  const completed = habits.filter((habit) => {
    const log = logMap.get(`${habit.id}|${todayIso}`);
    if (!log) return false;
    return log.completed || isHabitLogCompleted(habit, log.value);
  }).length;
  return { completed, total: habits.length };
}

function upsertLog(
  logs: HabitLog[],
  habit: Habit,
  date: string,
  value: number
): HabitLog[] {
  const rest = logs.filter(
    (log) => !(log.habit_id === habit.id && log.date === date)
  );
  if (value <= 0) return rest;
  return [
    ...rest,
    {
      id: `tmp-${habit.id}-${date}`,
      habit_id: habit.id,
      date,
      value,
      completed: isHabitLogCompleted(habit, value),
      updated_at: new Date().toISOString(),
    },
  ];
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ------------------------------------------------------------------ */
/* Cabecera viva: pulso + terrario                                     */
/* ------------------------------------------------------------------ */

function PulseRing({ pct }: { pct: number }) {
  const offset = RING_CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, pct)) / 100);
  return (
    <svg
      viewBox="0 0 100 100"
      className="absolute inset-0 h-full w-full -rotate-90"
      aria-hidden="true"
    >
      <circle
        cx="50"
        cy="50"
        r={RING_RADIUS}
        fill="none"
        strokeWidth="6"
        className="stroke-stone-200/90 dark:stroke-white/[0.09]"
      />
      <circle
        cx="50"
        cy="50"
        r={RING_RADIUS}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={RING_CIRCUMFERENCE}
        strokeDashoffset={offset}
        className="stroke-emerald-500 transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none dark:stroke-emerald-400"
      />
    </svg>
  );
}

function PulseHeader({
  me,
  pct,
  completedToday,
  totalHabits,
  gardenStreak,
}: {
  me?: Contact | null;
  pct: number;
  completedToday: number;
  totalHabits: number;
  gardenStreak: number;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex shrink-0 items-center gap-3 sm:block">
        <div className="relative grid h-[5.5rem] w-[5.5rem] shrink-0 place-items-center">
          <PulseRing pct={pct} />
          <Avatar
            name={me?.name ?? "Tú"}
            avatar={me?.avatar ?? null}
            circle={me?.circle ?? "Familia"}
            size="lg"
            className="!h-14 !w-14 rounded-2xl ring-2 ring-white dark:ring-[#1B1917]"
          />
        </div>
        <div className="sm:mt-2 sm:text-center">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
            {pct}%
          </span>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25">
            <Flame className="h-3 w-3" />
            {gardenStreak} {gardenStreak === 1 ? "día de racha" : "días de racha"}
          </span>
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-stone-600 dark:bg-white/[0.07] dark:text-stone-300">
            {completedToday} de {totalHabits} hoy
          </span>
        </div>
        <p className="mt-2 text-[13.5px] font-bold leading-snug text-stone-800 dark:text-stone-100">
          {getPulseMessage(pct, totalHabits)}
        </p>
        {totalHabits > 0 && (
          <p className="mt-1 flex items-start gap-1 text-[10.5px] leading-relaxed text-stone-400 dark:text-stone-500">
            <Droplets className="mt-px h-3 w-3 shrink-0" />
            Haz clic en cualquier círculo de la columna HOY para avanzar tu día.
          </p>
        )}
      </div>
    </div>
  );
}

function Terrarium({
  habits,
  statsById,
  expandedId,
  onSelect,
}: {
  habits: Habit[];
  statsById: Map<string, { completedDays: number; badgeLabel: string }>;
  expandedId: string | null;
  onSelect: (habitId: string) => void;
}) {
  const bloomed = habits.filter(
    (habit) => (statsById.get(habit.id)?.completedDays ?? 0) >= 6
  ).length;
  const growing = habits.length - bloomed;
  const terrariumLabel = `${bloomed} ${
    bloomed === 1 ? "florecida" : "florecidas"
  } · ${growing} creciendo`;

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.13em] text-emerald-700/90 dark:text-emerald-300/90">
          <Sprout className="h-3 w-3" />
          Terrario de esta semana
        </p>
        {habits.length > 0 && (
          <p className="shrink-0 text-[10px] font-semibold text-stone-500 dark:text-stone-400">
            {terrariumLabel}
          </p>
        )}
      </div>

      {habits.length === 0 ? (
        <p className="mt-2 text-[11.5px] text-stone-500 dark:text-stone-400">
          Tu terrario está esperando su primera semilla.
        </p>
      ) : (
        <div className={cx("-mx-0.5 mt-2 flex gap-1.5 overflow-x-auto px-0.5 pb-1", NO_SCROLLBAR)}>
          {habits.map((habit) => {
            const stat = statsById.get(habit.id);
            const stage = getPlantStage(stat?.completedDays ?? 0);
            const active = expandedId === habit.id;
            return (
              <button
                key={habit.id}
                type="button"
                onClick={() => onSelect(habit.id)}
                aria-pressed={active}
                title={`${habit.name} · ${stage.label} (${stat?.completedDays ?? 0}/7)`}
                className={cx(
                  "min-w-[6.4rem] shrink-0 rounded-xl border px-2 py-1.5 text-left transition active:scale-[0.98]",
                  active
                    ? "border-emerald-300 bg-emerald-50/70 ring-1 ring-emerald-200/70 dark:border-emerald-400/35 dark:bg-emerald-500/10 dark:ring-emerald-400/25"
                    : "border-stone-200/80 bg-white/70 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="text-[15px] leading-none">
                    {stage.emoji}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-stone-700 dark:text-stone-200">
                    {habit.name}
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-[9.5px] font-semibold text-stone-500 dark:text-stone-400">
                  {habit.kind === "percent"
                    ? stat?.badgeLabel ?? "0%"
                    : `${stat?.completedDays ?? 0}/7`}{" "}
                  · {stage.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Celda de un día                                                     */
/* ------------------------------------------------------------------ */

function DayCell({
  habit,
  date,
  value,
  isFuture,
  isToday,
  disabled,
  onToggle,
}: {
  habit: Habit;
  date: string;
  value: number;
  isFuture: boolean;
  isToday: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const color = HABIT_COLOR_META[habit.color];
  const progress = getHabitLogProgress(habit, value);
  const done = progress >= 1;
  const label = isFuture
    ? "Día futuro"
    : done
      ? "Completado"
      : value > 0
        ? `${Math.round(progress * 100)}%`
        : "Sin registrar";

  const base =
    "relative grid h-[1.55rem] w-[1.55rem] shrink-0 place-items-center rounded-full transition duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-white motion-reduce:transition-none dark:focus-visible:ring-offset-[#211F1C] sm:h-[1.75rem] sm:w-[1.75rem]";

  if (habit.kind === "boolean") {
    return (
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled}
        aria-label={`${habit.name} · ${date} · ${label}`}
        aria-pressed={done}
        title={label}
        className={cx(
          base,
          disabled && "cursor-not-allowed opacity-35",
          done
            ? cx("shadow-lg", color.fillBg, color.ringCls, "ring-1")
            : cx(
                "border-2 bg-transparent hover:scale-105",
                isToday
                  ? "border-emerald-400/70 dark:border-emerald-400/60"
                  : "border-stone-200 dark:border-white/[0.14]"
              )
        )}
      >
        {done ? (
          <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} />
        ) : (
          <span
            aria-hidden="true"
            className={cx("h-1.5 w-1.5 rounded-full", color.swatch, "opacity-45")}
          />
        )}
      </button>
    );
  }

  const innerLabel =
    value <= 0
      ? ""
      : done
        ? "✓"
        : habit.kind === "percent"
          ? `${value}%`
          : `${value}/${Math.max(1, habit.target_value)}`;

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-label={`${habit.name} · ${date} · ${label}`}
      aria-pressed={done}
      title={label}
      className={cx(
        base,
        disabled && "cursor-not-allowed opacity-35",
        "hover:scale-105"
      )}
    >
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <circle
          cx="18"
          cy="18"
          r={CELL_RING_RADIUS}
          fill="none"
          strokeWidth="3"
          className="stroke-stone-200 dark:stroke-white/[0.15]"
        />
        <circle
          cx="18"
          cy="18"
          r={CELL_RING_RADIUS}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          stroke={color.stroke}
          strokeDasharray={CELL_RING_CIRCUMFERENCE}
          strokeDashoffset={CELL_RING_CIRCUMFERENCE * (1 - progress)}
          transform="rotate(-90 18 18)"
          className="transition-[stroke-dashoffset] duration-300 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span
        aria-hidden="true"
        className={cx(
          "relative z-10 text-[8.5px] font-bold leading-none tabular-nums sm:text-[9.5px]",
          done
            ? "text-stone-800 dark:text-white"
            : value > 0
              ? "text-stone-700 dark:text-stone-200"
              : "text-stone-400 dark:text-stone-500"
        )}
      >
        {innerLabel}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Mapa de calor 28 días                                               */
/* ------------------------------------------------------------------ */

function HeatmapPanel({
  habit,
  cells,
  stageCompletedDays,
  onDelete,
}: {
  habit: Habit;
  cells: ReturnType<typeof buildLast28Days>;
  stageCompletedDays: number;
  onDelete: () => void;
}) {
  const color = HABIT_COLOR_META[habit.color];
  const stage = getPlantStage(stageCompletedDays);
  const doneCount = cells.filter((cell) => cell.completed).length;

  return (
    <div className="rounded-xl border border-stone-200/80 bg-stone-50/60 p-2.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400">
          Últimos 28 días
        </p>
        <div className="flex items-center gap-1.5">
          <p className="text-[10.5px] font-semibold text-stone-500 dark:text-stone-400">
            <span className="tabular-nums">{doneCount}</span> de 28 días completos
          </p>
          <DeleteButton
            label={`Eliminar el hábito ${habit.name}`}
            onDelete={onDelete}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
        <div className="w-[12.5rem] shrink-0 sm:w-[14rem]">
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const bucket =
                cell.progress <= 0
                  ? null
                  : Math.min(3, Math.ceil(cell.progress * 4) - 1);
              return (
                <span
                  key={cell.date}
                  title={`${cell.label} · ${cell.value}`}
                  className={cx(
                    "aspect-square rounded-[4px] transition-colors duration-300 motion-reduce:transition-none",
                    bucket === null
                      ? "bg-stone-200/70 dark:bg-white/[0.06]"
                      : color.heat[bucket],
                    cell.isToday &&
                      "ring-2 ring-inset ring-stone-400/60 dark:ring-white/40"
                  )}
                />
              );
            })}
          </div>
          <div className="mt-1.5 flex items-center justify-end gap-1">
            <span className="text-[9px] text-stone-400 dark:text-stone-500">Menos</span>
            {color.heat.map((tone, index) => (
              <span
                key={index}
                className={cx("h-2 w-2 rounded-[2px]", tone)}
                aria-hidden="true"
              />
            ))}
            <span className="text-[9px] text-stone-400 dark:text-stone-500">Más</span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cx(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ring-inset",
                stage.pillCls
              )}
            >
              <span aria-hidden="true">{stage.emoji}</span>
              {stage.label}
            </span>
            <span className="text-[10.5px] text-stone-500 dark:text-stone-400">
              {stage.description}
            </span>
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone-500 dark:text-stone-400">
            {HABIT_AREA_META[habit.area].emoji} {habit.area} ·{" "}
            {HABIT_KIND_META[habit.kind].label} · meta {formatHabitGoalMeta(habit)}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal: nuevo hábito                                                 */
/* ------------------------------------------------------------------ */

function NewHabitModal({
  preset,
  onClose,
}: {
  preset?: Partial<Habit> | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(preset?.name ?? "");
  const [area, setArea] = useState<HabitArea>(preset?.area ?? "Mañana");
  const [kind, setKind] = useState<HabitKind>(preset?.kind ?? "boolean");
  const [target, setTarget] = useState(
    preset?.target_value && preset.target_value > 1
      ? String(preset.target_value)
      : "3"
  );
  const [unit, setUnit] = useState(preset?.unit_label ?? "");
  const [color, setColor] = useState<HabitColor>(
    preset?.color ?? HABIT_AREA_META[preset?.area ?? "Mañana"].defaultColor
  );
  const [colorTouched, setColorTouched] = useState(Boolean(preset?.color));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  function pickArea(next: HabitArea) {
    setArea(next);
    if (!colorTouched) setColor(HABIT_AREA_META[next].defaultColor);
  }

  async function submit() {
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Ponle un nombre a tu hábito.");
      return;
    }
    const parsedTarget = Number(target);
    if (kind === "counter" && (!Number.isFinite(parsedTarget) || parsedTarget < 1)) {
      setError("La meta diaria debe ser 1 o más.");
      return;
    }
    setSaving(true);
    try {
      await api.createHabit({
        name: trimmed.slice(0, 80),
        area,
        kind,
        target_value:
          kind === "counter"
            ? Math.min(50, Math.max(1, Math.round(parsedTarget)))
            : kind === "percent"
              ? 100
              : 1,
        unit_label: unit.trim() ? unit.trim().slice(0, 24) : null,
        color,
      });
      toast.success(`🌱 «${trimmed.slice(0, 80)}» plantado en tu jardín`);
      void invalidateCrmQueries();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el hábito");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Nuevo hábito"
      subtitle="Planta una rutina y riégala cada día"
      size="md"
      onClose={() => {
        if (!saving) onClose();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className={cx(btnSecondary, "w-full sm:w-auto")}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:focus-visible:ring-emerald-400/50 sm:w-auto"
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Sprout className="h-4 w-4" />
            )}
            Plantar hábito
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        <Field label="Nombre del hábito">
          <input
            ref={nameRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            className={inputCls}
            placeholder="Ej. Practicar inglés"
          />
        </Field>

        <div>
          <span className={labelCls}>Momento del día</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {HABIT_AREAS.map((option) => {
              const meta = HABIT_AREA_META[option];
              const active = area === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => pickArea(option)}
                  aria-pressed={active}
                  className={cx(
                    "inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11.5px] font-bold transition active:scale-[0.98]",
                    active
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-200/70 dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/25"
                      : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                  )}
                >
                  <span aria-hidden="true">{meta.emoji}</span>
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className={labelCls}>Tipo de registro</span>
          <div className="space-y-1.5">
            {HABIT_KINDS.map((option) => {
              const meta = HABIT_KIND_META[option];
              const active = kind === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setKind(option)}
                  aria-pressed={active}
                  className={cx(
                    "flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.99]",
                    active
                      ? "border-emerald-300 bg-emerald-50/80 ring-2 ring-emerald-200/60 dark:border-emerald-400/40 dark:bg-emerald-500/10 dark:ring-emerald-400/20"
                      : "border-stone-200 bg-white hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723] dark:hover:bg-[#34302B]"
                  )}
                >
                  <span aria-hidden="true" className="text-[13px]">
                    {meta.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-bold text-stone-800 dark:text-stone-100">
                      {meta.label}
                    </span>
                    <span className="block text-[10px] text-stone-500 dark:text-stone-400">
                      {meta.hint}
                    </span>
                  </span>
                  {active && (
                    <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {kind === "counter" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Meta diaria">
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="50"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                className={cx(inputCls, "tabular-nums")}
                placeholder="3"
              />
            </Field>
            <Field label="Etiqueta (opcional)">
              <input
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
                maxLength={24}
                className={inputCls}
                placeholder="bloques, págs, series…"
              />
            </Field>
          </div>
        )}

        {kind === "percent" && (
          <Field label="Etiqueta (opcional)">
            <input
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              maxLength={24}
              className={inputCls}
              placeholder="30 min, 20 págs…"
            />
          </Field>
        )}

        {kind === "boolean" && (
          <Field label="Etiqueta (opcional)">
            <input
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              maxLength={24}
              className={inputCls}
              placeholder="Ej. antes de las 8:00"
            />
          </Field>
        )}

        <div>
          <span className={labelCls}>Color de acento</span>
          <div className="flex flex-wrap gap-1.5">
            {HABIT_COLORS.map((option) => {
              const meta = HABIT_COLOR_META[option];
              const active = color === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setColor(option);
                    setColorTouched(true);
                  }}
                  aria-pressed={active}
                  aria-label={`Color ${meta.label}`}
                  title={meta.label}
                  className={cx(
                    "grid h-8 w-8 place-items-center rounded-full transition active:scale-95",
                    active
                      ? "ring-2 ring-stone-800 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-[#211F1C]"
                      : "ring-1 ring-inset ring-stone-200 dark:ring-white/[0.12]"
                  )}
                >
                  <span
                    className={cx("h-5 w-5 rounded-full", meta.swatch)}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export function HabitsPage({ me = null }: { me?: Contact | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const todayIso = useMemo(() => localTodayISO(), []);
  const currentMonday = useMemo(() => getMondayOfWeek(todayIso), [todayIso]);

  const [weekStart, setWeekStart] = useState(currentMonday);
  const [areaFilter, setAreaFilter] = useState<AreaFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyCell, setBusyCell] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [preset, setPreset] = useState<Partial<Habit> | null>(null);

  const range = useMemo(() => {
    const back = shiftISODate(todayIso, -120);
    const from = weekStart < back ? weekStart : back;
    const weekEnd = shiftISODate(weekStart, 6);
    const to = weekEnd > todayIso ? weekEnd : todayIso;
    return { from, to };
  }, [weekStart, todayIso]);
  const habitsKey = useMemo(
    () => crmQueryKeys.habits(`${range.from}:${range.to}`),
    [range.from, range.to]
  );
  const habitsQuery = useQuery({
    queryKey: habitsKey,
    queryFn: () => api.getHabits({ from: range.from, to: range.to }),
  });
  const habits = habitsQuery.data?.habits ?? [];
  const logs = habitsQuery.data?.logs ?? [];
  const loading = habitsQuery.isPending;
  const error =
    habitsQuery.error instanceof Error
      ? habitsQuery.error.message
      : habitsQuery.isError
        ? "No se pudieron cargar los hábitos"
        : null;

  useEffect(() => {
    if (!habitsQuery.data) return;
    notifyHabitsChanged(
      todaySummary(
        habitsQuery.data.habits,
        buildLogMap(habitsQuery.data.logs),
        localTodayISO()
      )
    );
  }, [habitsQuery.data]);

  useEffect(() => {
    const onQuickNew = (event: Event) => {
      const detail = (event as CustomEvent<{ section?: string }>).detail;
      if (detail?.section === "habitos") {
        setPreset(null);
        setShowModal(true);
      }
    };
    window.addEventListener("crm:quick-new", onQuickNew);
    return () => window.removeEventListener("crm:quick-new", onQuickNew);
  }, []);

  const logMap = useMemo(() => buildLogMap(logs), [logs]);
  const weekDays = useMemo(
    () => getWeekDays(weekStart, todayIso),
    [weekStart, todayIso]
  );
  const visibleHabits = useMemo(
    () =>
      areaFilter === "all"
        ? habits
        : habits.filter((habit) => habit.area === areaFilter),
    [habits, areaFilter]
  );

  const statsById = useMemo(() => {
    const map = new Map<
      string,
      { completedDays: number; avgPct: number; badgeLabel: string }
    >();
    for (const habit of habits) {
      map.set(habit.id, computeHabitWeekStats(habit, weekDays, logMap));
    }
    return map;
  }, [habits, weekDays, logMap]);

  const summaryToday = useMemo(
    () => todaySummary(habits, logMap, todayIso),
    [habits, logMap, todayIso]
  );
  const todayPct = summaryToday.total
    ? Math.round((summaryToday.completed / summaryToday.total) * 100)
    : 0;
  const gardenStreak = useMemo(
    () => computeGardenStreak(habits, logMap, todayIso),
    [habits, logMap, todayIso]
  );

  /* ---------- acciones ---------- */

  const toggleCell = useCallback(
    async (habit: Habit, date: string) => {
      if (date > todayIso) return;
      const key = `${habit.id}|${date}`;
      if (busyCell === key) return;

      const cached = queryClient.getQueryData<HabitsQueryData>(habitsKey);
      const currentLogs = cached?.logs ?? logs;
      const currentValue = buildLogMap(currentLogs).get(key)?.value ?? 0;
      const nextValue = getNextHabitLogValue(habit, currentValue);
      const previousLogs = currentLogs;

      const beforeStage = getPlantStage(
        computeHabitWeekStats(habit, weekDays, logMap).completedDays
      );
      const nextLogs = upsertLog(currentLogs, habit, date, nextValue);
      const afterStage = getPlantStage(
        computeHabitWeekStats(habit, weekDays, buildLogMap(nextLogs)).completedDays
      );

      queryClient.setQueryData<HabitsQueryData>(habitsKey, (current) =>
        current ? { ...current, logs: nextLogs } : current
      );
      setBusyCell(key);

      try {
        const result = await api.setHabitLog(habit.id, date, nextValue);
        if (result?.log) {
          const serverValue = result.log.value;
          queryClient.setQueryData<HabitsQueryData>(habitsKey, (current) =>
            current
              ? {
                  ...current,
                  logs: upsertLog(current.logs, habit, date, serverValue),
                }
              : current
          );
        }
        const latestLogs =
          queryClient.getQueryData<HabitsQueryData>(habitsKey)?.logs ??
          nextLogs;
        const nextMap = buildLogMap(latestLogs);
        notifyHabitsChanged(todaySummary(habits, nextMap, todayIso));
        void invalidateCrmQueries();

        if (afterStage.level > beforeStage.level) {
          const verb =
            afterStage.key === "bloomed"
              ? "floreció"
              : afterStage.key === "strong"
                ? "se hizo fuerte"
                : "brotó";
          toast.success(
            `${afterStage.emoji} ¡«${habit.name}» ${verb} esta semana!`
          );
        }
      } catch (err) {
        queryClient.setQueryData<HabitsQueryData>(habitsKey, (current) =>
          current ? { ...current, logs: previousLogs } : current
        );
        toast.error(
          err instanceof Error ? err.message : "No se pudo guardar el día"
        );
      } finally {
        setBusyCell(null);
      }
    },
    [busyCell, habits, habitsKey, logMap, logs, queryClient, todayIso, toast, weekDays]
  );

  const deleteHabit = useCallback(
    async (habit: Habit) => {
      try {
        await api.deleteHabit(habit.id);
        queryClient.setQueryData<HabitsQueryData>(habitsKey, (current) => {
          if (!current) return current;
          const nextHabits = current.habits.filter(
            (item) => item.id !== habit.id
          );
          const nextLogs = current.logs.filter(
            (log) => log.habit_id !== habit.id
          );
          return { ...current, habits: nextHabits, logs: nextLogs };
        });
        const latest = queryClient.getQueryData<HabitsQueryData>(habitsKey);
        if (expandedId === habit.id) setExpandedId(null);
        if (latest) {
          notifyHabitsChanged(
            todaySummary(latest.habits, buildLogMap(latest.logs), todayIso)
          );
        }
        void invalidateCrmQueries();
        toast.success(`«${habit.name}» se retiró del jardín`);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "No se pudo eliminar el hábito"
        );
      }
    },
    [expandedId, habitsKey, queryClient, todayIso, toast]
  );

  function focusHabit(habitId: string) {
    setExpandedId((current) => (current === habitId ? null : habitId));
    const node = document.getElementById(`habit-row-${habitId}`);
    if (node) {
      node.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "center",
      });
    }
  }

  function openCreate(withPreset?: Partial<Habit> | null) {
    setPreset(withPreset ?? null);
    setShowModal(true);
  }

  const filters: { key: AreaFilter; emoji: string; label: string }[] = [
    { key: "all", emoji: "✨", label: "Todos" },
    ...HABIT_AREAS.map((area) => ({
      key: area as AreaFilter,
      emoji: HABIT_AREA_META[area].emoji,
      label: area,
    })),
  ];

  const isCurrentWeek = weekStart === currentMonday;

  /* ---------- render ---------- */

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3 sm:items-center">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
            Rutinas diarias
          </p>
          <h1 className="mt-0.5 text-[26px] font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED] sm:text-[29px]">
            El Jardín de Hábitos
          </h1>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-stone-500 dark:text-stone-400">
            {"Riega tus rutinas cada día: cada hábito florece a lo largo de la semana en 4 etapas (🌰 → 🌱 → 🪴 → 🌸)."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreate()}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[13px] font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:focus-visible:ring-emerald-400/50 sm:w-auto"
        >
          <Plus className="h-4 w-4" />
          Nuevo hábito
        </button>
      </header>

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => void habitsQuery.refetch()}
        />
      )}

      {/* A. Pulso + terrario */}
      <section className={cx(cardCls, "overflow-hidden")}>
        <div className="grid grid-cols-1 divide-y divide-stone-100 dark:divide-white/[0.06] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="p-3.5 sm:p-4">
            <PulseHeader
              me={me}
              pct={todayPct}
              completedToday={summaryToday.completed}
              totalHabits={summaryToday.total}
              gardenStreak={gardenStreak}
            />
          </div>
          <div className="p-3.5 sm:p-4">
            <Terrarium
              habits={visibleHabits}
              statsById={statsById}
              expandedId={expandedId}
              onSelect={focusHabit}
            />
          </div>
        </div>
      </section>

      {/* B. Filtros + semana */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div
          className={cx(
            "flex min-w-0 items-center gap-1 overflow-x-auto pb-0.5 sm:flex-1 sm:flex-wrap sm:overflow-visible sm:pb-0",
            NO_SCROLLBAR
          )}
          role="tablist"
          aria-label="Filtrar hábitos por momento del día"
        >
          {filters.map((item) => {
            const active = areaFilter === item.key;
            const count =
              item.key === "all"
                ? habits.length
                : habits.filter((habit) => habit.area === item.key).length;
            return (
              <button
                key={item.key}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setAreaFilter(item.key)}
                className={cx(
                  "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold transition active:scale-[0.97]",
                  active
                    ? "bg-stone-800 text-white shadow-sm dark:bg-white/[0.16] dark:text-white"
                    : "text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/[0.07]"
                )}
              >
                <span aria-hidden="true">{item.emoji}</span>
                {item.label}
                <span
                  className={cx(
                    "rounded-full px-1 text-[9.5px] font-bold tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-400"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 self-end rounded-full border border-stone-200 bg-white p-0.5 dark:border-white/[0.08] dark:bg-[#2A2723] sm:self-auto">
          <button
            type="button"
            onClick={() => setWeekStart((current) => shiftWeek(current, -1))}
            aria-label="Semana anterior"
            className="grid h-7 w-7 place-items-center rounded-full text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-white/[0.08] dark:hover:text-stone-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isCurrentWeek) setWeekStart(currentMonday);
            }}
            disabled={isCurrentWeek}
            title={isCurrentWeek ? "Estás viendo la semana actual" : "Volver a esta semana"}
            className={cx(
              "min-w-[8.5rem] px-1 text-center text-[11px] font-bold tabular-nums transition",
              isCurrentWeek
                ? "text-stone-600 dark:text-stone-300"
                : "text-emerald-700 hover:text-emerald-800 dark:text-emerald-300"
            )}
          >
            {formatWeekRangeLabel(weekStart, todayIso)}
          </button>
          <button
            type="button"
            onClick={() => setWeekStart((current) => shiftWeek(current, 1))}
            disabled={isCurrentWeek}
            aria-label="Semana siguiente"
            className="grid h-7 w-7 place-items-center rounded-full text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 disabled:cursor-not-allowed disabled:opacity-30 dark:text-stone-400 dark:hover:bg-white/[0.08] dark:hover:text-stone-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* C. Matriz semanal */}
      {loading ? (
        <div className={cx(cardCls, "space-y-2 p-4")}>
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-11 animate-pulse rounded-xl bg-stone-100 dark:bg-white/[0.04]"
            />
          ))}
        </div>
      ) : habits.length === 0 ? (
        <section className={cx(cardCls, "px-4 py-10 text-center sm:px-8 sm:py-14")}>
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-emerald-50 text-3xl dark:bg-emerald-500/10">
            🌱
          </div>
          <h2 className="mt-3 text-base font-bold text-stone-800 dark:text-stone-100">
            Tu jardín está listo para la primera semilla
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-[12.5px] leading-relaxed text-stone-500 dark:text-stone-400">
            Crea un hábito y verás cómo crece de 🌰 a 🌸 cada vez que marques un
            día.
          </p>
          <button
            type="button"
            onClick={() => openCreate()}
            className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] dark:bg-emerald-500 dark:hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Plantar mi primer hábito
          </button>
          <div className="mt-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
              Ideas para empezar
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              {IDEA_PRESETS.map((idea) => (
                <button
                  key={idea.name}
                  type="button"
                  onClick={() => openCreate(idea)}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-stone-600 transition hover:bg-stone-50 active:scale-[0.97] dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                >
                  {HABIT_AREA_META[idea.area].emoji} {idea.name}
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section className={cx(cardCls, "overflow-hidden")}>
          <div className={cx("min-w-0 overflow-x-auto", NO_SCROLLBAR)}>
            <div className="min-w-[29rem] px-2 py-2 sm:px-3">
              {/* cabecera */}
              <div
                className={cx(
                  GRID_ROW,
                  "border-b border-stone-100 pb-1.5 dark:border-white/[0.06]"
                )}
              >
                <p className="pl-1 text-[9px] font-bold uppercase tracking-[0.1em] text-stone-400 dark:text-stone-500">
                  Hábito y planta
                </p>
                {weekDays.map((day) => (
                  <div key={day.date} className="text-center">
                    <p
                      className={cx(
                        "text-[8.5px] font-bold uppercase tracking-[0.06em]",
                        day.isToday
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-stone-400 dark:text-stone-500"
                      )}
                    >
                      {day.dayLabel}
                    </p>
                    <p
                      className={cx(
                        "mt-0.5 text-[11px] font-bold tabular-nums",
                        day.isToday
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-stone-500 dark:text-stone-400"
                      )}
                    >
                      {day.dayNum}
                    </p>
                    {day.isToday && (
                      <p className="mt-0.5 text-[7.5px] font-bold uppercase tracking-[0.08em] text-emerald-600 dark:text-emerald-400">
                        Hoy
                      </p>
                    )}
                  </div>
                ))}
                <p className="text-center text-[9px] font-bold uppercase tracking-[0.08em] text-stone-400 dark:text-stone-500">
                  Semana
                </p>
              </div>

              {visibleHabits.length === 0 ? (
                <p className="px-2 py-8 text-center text-[12px] text-stone-500 dark:text-stone-400">
                  No hay hábitos en{" "}
                  {areaFilter === "all" ? "este jardín" : areaFilter.toLowerCase()}.
                </p>
              ) : (
                visibleHabits.map((habit) => {
                  const stat = statsById.get(habit.id);
                  const stage = getPlantStage(stat?.completedDays ?? 0);
                  const expanded = expandedId === habit.id;
                  const streak = computeHabitStreak(habit.id, logMap, todayIso);
                  const color = HABIT_COLOR_META[habit.color];

                  return (
                    <div
                      key={habit.id}
                      id={`habit-row-${habit.id}`}
                      className="border-b border-stone-100 last:border-0 dark:border-white/[0.05]"
                    >
                      <div className={cx(GRID_ROW, "py-1.5")}>
                        <button
                          type="button"
                          onClick={() => focusHabit(habit.id)}
                          aria-expanded={expanded}
                          className="flex min-w-0 items-center gap-1.5 rounded-lg px-1 py-1 text-left transition hover:bg-stone-50 dark:hover:bg-white/[0.04]"
                        >
                          <span
                            aria-hidden="true"
                            className="shrink-0 text-[17px] leading-none"
                          >
                            {stage.emoji}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-bold text-stone-800 dark:text-stone-100">
                              {habit.name}
                            </span>
                            <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[9.5px] font-medium text-stone-500 dark:text-stone-400">
                              <span
                                aria-hidden="true"
                                className={cx(
                                  "h-1.5 w-1.5 shrink-0 rounded-full",
                                  color.swatch
                                )}
                              />
                              <span className="truncate">
                                {habit.area} · {formatHabitGoalMeta(habit)}
                              </span>
                              {streak > 0 && (
                                <span className="shrink-0 font-bold text-amber-600 dark:text-amber-400">
                                  🔥 {streak}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>

                        {weekDays.map((day) => {
                          const key = `${habit.id}|${day.date}`;
                          const value = logMap.get(key)?.value ?? 0;
                          return (
                            <div key={day.date} className="flex justify-center py-0.5">
                              <span
                                className={cx(
                                  "grid place-items-center rounded-lg transition-colors motion-reduce:transition-none",
                                  day.isToday
                                    ? "bg-emerald-50/80 p-0.5 ring-1 ring-inset ring-emerald-200/60 dark:bg-emerald-500/[0.12] dark:ring-emerald-400/20"
                                    : ""
                                )}
                              >
                                <DayCell
                                  habit={habit}
                                  date={day.date}
                                  value={value}
                                  isFuture={day.isFuture}
                                  isToday={day.isToday}
                                  disabled={day.isFuture || busyCell === key}
                                  onToggle={() => void toggleCell(habit, day.date)}
                                />
                              </span>
                            </div>
                          );
                        })}

                        <div className="flex justify-center">
                          <span
                            className={cx(
                              "inline-flex min-w-[2.6rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ring-1 ring-inset",
                              stage.pillCls
                            )}
                            title={`${stage.label} · ${stage.description}`}
                          >
                            {stat?.badgeLabel ?? "0/7"}
                          </span>
                        </div>
                      </div>

                      {expanded && (
                        <div className="px-1 pb-2.5">
                          <HeatmapPanel
                            habit={habit}
                            cells={buildLast28Days(todayIso, habit, logMap)}
                            stageCompletedDays={stat?.completedDays ?? 0}
                            onDelete={() => void deleteHabit(habit)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 px-3 py-2 dark:border-white/[0.06]">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[9.5px] text-stone-400 dark:text-stone-500">
              <span className="inline-flex items-center gap-1">
                <Check className="h-2.5 w-2.5" /> Sí/No: 1 clic marca ✓
              </span>
              <span aria-hidden="true">·</span>
              <span>Hechos: cada clic suma +1 bloque</span>
              <span aria-hidden="true">·</span>
              <span>Porcentaje: avanza en pasos de 25%</span>
            </p>
            <p className="hidden text-[9.5px] text-stone-400 dark:text-stone-500 sm:block">
              Haz clic en el nombre de un hábito para ver su mapa del mes.
            </p>
          </div>
          <p className="px-3 pb-2 text-[9.5px] text-stone-400 dark:text-stone-500 sm:hidden">
            Haz clic en el nombre de un hábito para ver su mapa del mes.
          </p>
        </section>
      )}

      {/* Etapas */}
      {habits.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {Object.values(PLANT_STAGES).map((stage) => (
            <span
              key={stage.key}
              className={cx(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                stage.pillCls
              )}
            >
              <span aria-hidden="true">{stage.emoji}</span>
              {stage.label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1 text-[10px] text-stone-400 dark:text-stone-500">
            <Sparkles className="h-3 w-3" />
            Sin castigos: si fallas un día, tu planta solo espera riego.
          </span>
        </div>
      )}

      {showModal && (
        <NewHabitModal
          preset={preset}
          onClose={() => {
            setShowModal(false);
            setPreset(null);
          }}
        />
      )}
    </div>
  );
}
