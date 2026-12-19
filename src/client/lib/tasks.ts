import type {
  Task,
  TaskArea,
  TaskPriority,
  TaskStatus,
} from "../../shared/types";
import { formatDateShort, todayISO } from "./format";

export const TASK_STATUS_META: Record<
  TaskStatus,
  {
    label: string;
    badge: string;
    dot: string;
    soft: string;
    text: string;
  }
> = {
  todo: {
    label: "Por hacer",
    badge:
      "bg-stone-100 text-stone-600 ring-stone-200 dark:bg-white/[0.07] dark:text-stone-300 dark:ring-white/[0.1]",
    dot: "bg-stone-400 dark:bg-stone-500",
    soft: "bg-stone-100 text-stone-600 dark:bg-white/[0.07] dark:text-stone-300",
    text: "text-stone-600 dark:text-stone-300",
  },
  in_progress: {
    label: "En curso",
    badge:
      "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/30",
    dot: "bg-indigo-500",
    soft: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
    text: "text-indigo-600 dark:text-indigo-300",
  },
  waiting: {
    label: "En espera",
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
    dot: "bg-amber-500",
    soft: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
    text: "text-amber-600 dark:text-amber-300",
  },
  done: {
    label: "Hecho",
    badge:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30",
    dot: "bg-emerald-500",
    soft: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
    text: "text-emerald-600 dark:text-emerald-300",
  },
};

export const TASK_AREA_META: Record<
  TaskArea,
  { label: string; badge: string; dot: string }
> = {
  Trabajo: {
    label: "Trabajo",
    badge:
      "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30",
    dot: "bg-sky-500",
  },
  Personal: {
    label: "Personal",
    badge:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30",
    dot: "bg-emerald-500",
  },
  Proyectos: {
    label: "Proyectos",
    badge:
      "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/30",
    dot: "bg-violet-500",
  },
};

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  { label: string; badge: string; dot: string }
> = {
  alta: {
    label: "Alta",
    badge:
      "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30",
    dot: "bg-rose-500",
  },
  media: {
    label: "Media",
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
    dot: "bg-amber-500",
  },
  baja: {
    label: "Baja",
    badge:
      "bg-stone-100 text-stone-500 ring-stone-200 dark:bg-white/[0.07] dark:text-stone-400 dark:ring-white/[0.1]",
    dot: "bg-stone-400 dark:bg-stone-500",
  },
};

/** Acento fino del borde izquierdo de cada tarjeta según su prioridad. */
export const TASK_PRIORITY_ACCENT: Record<TaskPriority, string> = {
  alta: "border-l-rose-400 dark:border-l-rose-400/80",
  media: "border-l-amber-400 dark:border-l-amber-400/80",
  baja: "border-l-stone-300 dark:border-l-white/20",
};

export function isTaskOverdue(
  task: Pick<Task, "due_date" | "status">
): boolean {
  if (!task.due_date || task.status === "done") return false;
  return task.due_date < todayISO();
}

export function taskDueText(
  dueDate: string | null | undefined
): string | null {
  if (!dueDate) return null;
  if (dueDate === todayISO()) return "Hoy";
  return formatDateShort(dueDate);
}
