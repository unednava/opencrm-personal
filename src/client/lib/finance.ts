import type {
  Debt,
  Subscription,
  SubscriptionCycle,
  SubscriptionStatus,
} from "../../shared/types";
import { parseISODate } from "./format";

export const CURRENCIES = [
  { code: "USD", label: "USD ($)", symbol: "$" },
  { code: "VES", label: "VES (Bs.)", symbol: "Bs." },
  { code: "EUR", label: "EUR (€)", symbol: "€" },
  { code: "MXN", label: "MXN ($)", symbol: "MX$" },
  { code: "COP", label: "COP ($)", symbol: "COP$" },
  { code: "ARS", label: "ARS ($)", symbol: "AR$" },
  { code: "CLP", label: "CLP ($)", symbol: "CLP$" },
  { code: "PEN", label: "PEN (S/)", symbol: "S/" },
] as const;

export const DEFAULT_CURRENCY = "USD";

export const SUBSCRIPTION_CATEGORIES = [
  "Streaming",
  "Software / IA",
  "Nube",
  "Música",
  "Internet / Móvil",
  "Salud / Gym",
  "Educación",
  "Juegos",
  "Otros",
] as const;

export const SUBSCRIPTION_CYCLE_META: Record<
  SubscriptionCycle,
  { label: string; short: string }
> = {
  weekly: { label: "Semanal", short: "/sem" },
  monthly: { label: "Mensual", short: "/mes" },
  yearly: { label: "Anual", short: "/año" },
};

export const SUBSCRIPTION_STATUS_META: Record<
  SubscriptionStatus,
  { label: string; badge: string; dot: string }
> = {
  active: {
    label: "Activa",
    badge:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
    dot: "bg-emerald-500",
  },
  paused: {
    label: "Pausada",
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
    dot: "bg-amber-500",
  },
  cancelled: {
    label: "Cancelada",
    badge:
      "bg-stone-100 text-stone-600 ring-stone-200 dark:bg-white/[0.08] dark:text-stone-400 dark:ring-white/[0.12]",
    dot: "bg-stone-400",
  },
};

export function formatMoney(
  amount: number,
  currency: string = DEFAULT_CURRENCY
): string {
  const code = (currency || DEFAULT_CURRENCY).trim().toUpperCase();
  const rounded = Number.isFinite(amount) ? amount : 0;
  if (code === "VES") {
    return `Bs. ${new Intl.NumberFormat("es-VE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(rounded)}`;
  }
  try {
    return new Intl.NumberFormat("es-ES", {
      style: "currency",
      currency: code,
      minimumFractionDigits: rounded % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(rounded);
  } catch {
    return `${code} ${rounded.toFixed(2)}`;
  }
}

export function monthlyEquivalent(
  amount: number,
  cycle: SubscriptionCycle
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (cycle === "yearly") return amount / 12;
  if (cycle === "weekly") return (amount * 52) / 12;
  return amount;
}

export function yearlyEquivalent(
  amount: number,
  cycle: SubscriptionCycle
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (cycle === "yearly") return amount;
  if (cycle === "weekly") return amount * 52;
  return amount * 12;
}

export interface SubscriptionCurrencySummary {
  currency: string;
  monthlyTotal: number;
  yearlyTotal: number;
  activeCount: number;
}

export function summarizeSubscriptionsByCurrency(
  subs: Subscription[]
): SubscriptionCurrencySummary[] {
  const map = new Map<string, SubscriptionCurrencySummary>();
  for (const sub of subs) {
    if (sub.status !== "active") continue;
    const currency = (sub.currency || DEFAULT_CURRENCY).toUpperCase();
    const entry = map.get(currency) ?? {
      currency,
      monthlyTotal: 0,
      yearlyTotal: 0,
      activeCount: 0,
    };
    entry.monthlyTotal += monthlyEquivalent(sub.amount, sub.billing_cycle);
    entry.yearlyTotal += yearlyEquivalent(sub.amount, sub.billing_cycle);
    entry.activeCount += 1;
    map.set(currency, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.monthlyTotal - a.monthlyTotal);
}

export interface DebtCurrencySummary {
  currency: string;
  owedToMe: number;
  owedByMe: number;
  net: number;
  openCount: number;
}

export function summarizeDebtsByCurrency(
  debts: Debt[]
): DebtCurrencySummary[] {
  const map = new Map<string, DebtCurrencySummary>();
  for (const debt of debts) {
    if (debt.status !== "open") continue;
    const paid =
      typeof debt.paid_amount === "number" && Number.isFinite(debt.paid_amount)
        ? Math.max(0, Math.min(debt.amount, debt.paid_amount))
        : 0;
    const remaining = Math.max(0, Math.round((debt.amount - paid) * 100) / 100);
    const currency = (debt.currency || DEFAULT_CURRENCY).toUpperCase();
    const entry = map.get(currency) ?? {
      currency,
      owedToMe: 0,
      owedByMe: 0,
      net: 0,
      openCount: 0,
    };
    if (debt.direction === "owed_to_me") {
      entry.owedToMe = Math.round((entry.owedToMe + remaining) * 100) / 100;
      entry.net = Math.round((entry.net + remaining) * 100) / 100;
    } else {
      entry.owedByMe = Math.round((entry.owedByMe + remaining) * 100) / 100;
      entry.net = Math.round((entry.net - remaining) * 100) / 100;
    }
    entry.openCount += 1;
    map.set(currency, entry);
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      b.owedToMe + b.owedByMe - (a.owedToMe + a.owedByMe)
  );
}

export function daysUntilDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const date = parseISODate(value);
  if (!date) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date.getTime() - today.getTime()) / 86_400_000);
}

export function currentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return currentMonthKey();
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const d = new Date(year, monthIdx + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  const formatted = new Intl.DateTimeFormat("es-ES", {
    month: "long",
    year: "numeric",
  }).format(d);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatTxDateFull(isoDate: string): string {
  const d = parseISODate(isoDate);
  if (!d) return isoDate;
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function defaultDateForMonth(monthKey: string): string {
  const now = new Date();
  const currKey = currentMonthKey();
  if (monthKey === currKey) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
  }
  return `${monthKey}-01`;
}

export type FinanceColorKey =
  | "emerald"
  | "rose"
  | "amber"
  | "sky"
  | "violet"
  | "orange"
  | "teal"
  | "pink"
  | "stone";

export const FINANCE_COLOR_OPTIONS: {
  key: FinanceColorKey;
  label: string;
  swatch: string;
  badge: string;
  bar: string;
}[] = [
  {
    key: "emerald",
    label: "Esmeralda",
    swatch: "bg-emerald-500",
    badge:
      "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
    bar: "bg-emerald-500 dark:bg-emerald-400",
  },
  {
    key: "rose",
    label: "Rosa",
    swatch: "bg-rose-500",
    badge:
      "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25",
    bar: "bg-rose-500 dark:bg-rose-400",
  },
  {
    key: "amber",
    label: "Ámbar",
    swatch: "bg-amber-500",
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
    bar: "bg-amber-500 dark:bg-amber-400",
  },
  {
    key: "sky",
    label: "Cielo",
    swatch: "bg-sky-500",
    badge:
      "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/25",
    bar: "bg-sky-500 dark:bg-sky-400",
  },
  {
    key: "violet",
    label: "Violeta",
    swatch: "bg-violet-500",
    badge:
      "bg-violet-50 text-violet-700 ring-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/25",
    bar: "bg-violet-500 dark:bg-violet-400",
  },
  {
    key: "orange",
    label: "Naranja",
    swatch: "bg-orange-500",
    badge:
      "bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-400/25",
    bar: "bg-orange-500 dark:bg-orange-400",
  },
  {
    key: "teal",
    label: "Turquesa",
    swatch: "bg-teal-500",
    badge:
      "bg-teal-50 text-teal-700 ring-teal-200/80 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-400/25",
    bar: "bg-teal-500 dark:bg-teal-400",
  },
  {
    key: "pink",
    label: "Fucsia",
    swatch: "bg-pink-500",
    badge:
      "bg-pink-50 text-pink-700 ring-pink-200/80 dark:bg-pink-500/15 dark:text-pink-300 dark:ring-pink-400/25",
    bar: "bg-pink-500 dark:bg-pink-400",
  },
  {
    key: "stone",
    label: "Piedra",
    swatch: "bg-stone-500",
    badge:
      "bg-stone-100 text-stone-700 ring-stone-200/80 dark:bg-white/[0.08] dark:text-stone-300 dark:ring-white/[0.12]",
    bar: "bg-stone-500 dark:bg-stone-400",
  },
];

export function getFinanceColorStyle(color: string | null | undefined) {
  return (
    FINANCE_COLOR_OPTIONS.find((c) => c.key === color) ??
    FINANCE_COLOR_OPTIONS[FINANCE_COLOR_OPTIONS.length - 1]
  );
}
