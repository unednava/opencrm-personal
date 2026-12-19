import type { Circle } from "../../shared/types";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export const inputCls =
  "w-full min-w-0 max-w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-base text-stone-900 shadow-sm outline-none transition placeholder:text-stone-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-stone-50 disabled:text-stone-500 dark:border-white/[0.08] dark:bg-[#2A2723]/80 dark:text-[#F5F2ED] dark:shadow-none dark:placeholder:text-stone-500 dark:focus:border-indigo-400 dark:focus:ring-indigo-400/25 dark:disabled:bg-stone-800/40 dark:disabled:text-stone-500 sm:text-sm";

export const labelCls =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400";

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus-visible:ring-indigo-400/50 disabled:cursor-not-allowed disabled:opacity-60";

export const btnSecondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 shadow-sm transition hover:bg-stone-50 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-200 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-200 dark:shadow-none dark:hover:bg-[#34302B] dark:focus-visible:ring-stone-600 disabled:cursor-not-allowed disabled:opacity-60";

export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-200 dark:text-stone-300 dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2ED] dark:focus-visible:ring-stone-600 disabled:cursor-not-allowed disabled:opacity-60";

export const btnDanger =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 dark:bg-rose-500 dark:hover:bg-rose-400 dark:focus-visible:ring-rose-400/50 disabled:cursor-not-allowed disabled:opacity-60";

export const cardCls =
  "rounded-2xl border border-stone-200/75 bg-white/95 shadow-[0_1px_2px_rgba(68,44,20,0.04),0_10px_28px_-14px_rgba(68,44,20,0.12)] dark:border-white/[0.08] dark:bg-[#211F1C] dark:shadow-none";

interface CircleTheme {
  badge: string;
  dot: string;
  gradient: string;
  soft: string;
  text: string;
  bar: string;
  hover: string;
}

export const circleTheme: Record<Circle, CircleTheme> = {
  Familia: {
    badge:
      "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30",
    dot: "bg-rose-500",
    gradient: "from-rose-400 to-pink-600",
    soft: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
    text: "text-rose-600 dark:text-rose-300",
    bar: "bg-rose-500",
    hover:
      "hover:border-rose-200 hover:bg-rose-50/40 dark:hover:border-rose-400/40 dark:hover:bg-rose-500/10",
  },
  Amigos: {
    badge:
      "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/30",
    dot: "bg-violet-500",
    gradient: "from-violet-400 to-purple-600",
    soft: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
    text: "text-violet-600 dark:text-violet-300",
    bar: "bg-violet-500",
    hover:
      "hover:border-violet-200 hover:bg-violet-50/40 dark:hover:border-violet-400/40 dark:hover:bg-violet-500/10",
  },
  Conocidos: {
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
    dot: "bg-amber-500",
    gradient: "from-amber-400 to-orange-500",
    soft: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    text: "text-amber-600 dark:text-amber-300",
    bar: "bg-amber-500",
    hover:
      "hover:border-amber-200 hover:bg-amber-50/40 dark:hover:border-amber-400/40 dark:hover:bg-amber-500/10",
  },
  Trabajo: {
    badge:
      "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30",
    dot: "bg-sky-500",
    gradient: "from-sky-400 to-blue-600",
    soft: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300",
    text: "text-sky-600 dark:text-sky-300",
    bar: "bg-sky-500",
    hover:
      "hover:border-sky-200 hover:bg-sky-50/40 dark:hover:border-sky-400/40 dark:hover:bg-sky-500/10",
  },
};

export const giftStatusTheme: Record<
  "idea" | "planned" | "completed",
  { label: string; className: string }
> = {
  idea: {
    label: "Idea",
    className:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
  },
  planned: {
    label: "Planeado",
    className:
      "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30",
  },
  completed: {
    label: "Completado",
    className:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30",
  },
};

export const CHANNELS = [
  "En persona",
  "Llamada",
  "WhatsApp",
  "Video",
  "Mensaje",
  "Correo",
  "Otro",
] as const;
