import type {
  FinanceCategoryBreakdown,
  FinanceMonthCurrencySummary,
  FinanceTransaction,
} from "../../shared/types";
import {
  DEFAULT_CURRENCY,
  formatMoney,
  formatTxDateFull,
} from "./finance";

/* ---------- Modo Privacidad ---------- */

export const FINANCE_PRIVACY_STORAGE_KEY = "crm.finance.privacy";

export const PRIVACY_BLUR_CLS =
  "blur-[6px] select-none transition-[filter] duration-200 motion-reduce:transition-none";

export function readPrivacyPref(): boolean {
  try {
    return localStorage.getItem(FINANCE_PRIVACY_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function savePrivacyPref(enabled: boolean): void {
  try {
    localStorage.setItem(FINANCE_PRIVACY_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Silencioso si localStorage no está disponible.
  }
}

/* ---------- Termómetro de Salud del Mes ---------- */

export interface MonthHealthStatus {
  tone: "positive" | "negative" | "neutral";
  pillText: string;
  badgeText: string;
  usedPct: number;
  freePct: number;
}

export function computeMonthHealth(
  summary: FinanceMonthCurrencySummary | null | undefined
): MonthHealthStatus {
  if (!summary || (summary.income_total <= 0 && summary.expense_total <= 0)) {
    return {
      tone: "neutral",
      pillText: "Sin movimientos este mes",
      badgeText: "Mes limpio",
      usedPct: 0,
      freePct: 100,
    };
  }

  const { income_total: inc, expense_total: exp, balance, currency } = summary;
  const usedPct = inc > 0 ? Math.round((exp / inc) * 100) : exp > 0 ? 100 : 0;
  const freePct = Math.max(0, 100 - usedPct);

  if (balance < -0.005) {
    const deficit = formatMoney(Math.abs(balance), currency);
    return {
      tone: "negative",
      pillText: `Excedido por ${deficit}`,
      badgeText: `En déficit · −${deficit}`,
      usedPct,
      freePct: 0,
    };
  }

  const freeAmount = formatMoney(balance, currency);
  return {
    tone: "positive",
    pillText: `${usedPct}% usado · +${freeAmount} libres`,
    badgeText: `A favor · ${freePct}% libre`,
    usedPct,
    freePct,
  };
}

/* ---------- Gráfico Donut de Gastos ---------- */

export interface DonutSegment {
  key: string;
  label: string;
  total: number;
  pct: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

const DONUT_PALETTE = [
  "#f43f5e", // rose
  "#818cf8", // indigo
  "#34d399", // emerald
  "#fbbf24", // amber
  "#38bdf8", // sky
  "#a78bfa", // violet
];

export function buildDonutSegments(
  breakdown: FinanceCategoryBreakdown[],
  total: number,
  radius: number = 42
): DonutSegment[] {
  if (total <= 0 || breakdown.length === 0) return [];
  const circumference = 2 * Math.PI * radius;

  const top = breakdown.slice(0, 5);
  const rest = breakdown.slice(5);
  const merged: Array<{ key: string; label: string; total: number; pct: number }> =
    top.map((item, idx) => ({
      key: `${item.category_id ?? item.category_name}-${idx}`,
      label: item.category_name,
      total: item.total,
      pct: item.pct,
    }));

  if (rest.length > 0) {
    const restTotal = Math.round(rest.reduce((acc, r) => acc + r.total, 0) * 100) / 100;
    const restPct = Math.round((restTotal / total) * 1000) / 10;
    merged.push({
      key: "__otros__",
      label: "Otros",
      total: restTotal,
      pct: restPct,
    });
  }

  let accumulated = 0;
  return merged.map((seg, index) => {
    const ratio = Math.max(0, seg.total / total);
    const length = ratio * circumference;
    const gap = merged.length > 1 ? Math.min(3, length * 0.15) : 0;
    const visibleLength = Math.max(0, length - gap);
    const dashOffset = -accumulated;
    accumulated += length;
    return {
      key: seg.key,
      label: seg.label,
      total: seg.total,
      pct: seg.pct,
      color: DONUT_PALETTE[index % DONUT_PALETTE.length],
      dashArray: `${visibleLength.toFixed(2)} ${(circumference - visibleLength).toFixed(2)}`,
      dashOffset: Number(dashOffset.toFixed(2)),
    };
  });
}

/* ---------- Extracto Agrupado por Día ---------- */

export interface DailyTransactionGroup {
  date: string;
  label: string;
  currency: string;
  net: number;
  items: FinanceTransaction[];
}

export function groupTransactionsByDate(
  transactions: FinanceTransaction[]
): DailyTransactionGroup[] {
  const map = new Map<string, FinanceTransaction[]>();
  for (const tx of transactions) {
    const list = map.get(tx.date) ?? [];
    list.push(tx);
    map.set(tx.date, list);
  }

  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => {
      const currency = (items[0]?.currency || DEFAULT_CURRENCY).toUpperCase();
      let net = 0;
      for (const tx of items) {
        if ((tx.currency || DEFAULT_CURRENCY).toUpperCase() !== currency) continue;
        net =
          Math.round((net + (tx.type === "income" ? tx.amount : -tx.amount)) * 100) /
          100;
      }
      const rawLabel = formatTxDateFull(date);
      const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
      return { date, label, currency, net, items };
    });
}

/* ---------- Plantillas de Alcancías (1 clic) ---------- */

export interface SavingsVaultTemplate {
  id: string;
  name: string;
  subtitle: string;
  emoji: string;
  icon: string;
  color: "sky" | "indigo" | "violet";
  target_amount: number;
  currency: string;
}

export const SAVINGS_VAULT_TEMPLATES: SavingsVaultTemplate[] = [
  {
    id: "emergency",
    name: "Fondo de emergencia",
    subtitle: "Tu colchón de tranquilidad",
    emoji: "🛡️",
    icon: "shield",
    color: "sky",
    target_amount: 500,
    currency: "USD",
  },
  {
    id: "trip",
    name: "Próximo viaje",
    subtitle: "Escapada o vacaciones",
    emoji: "✈️",
    icon: "plane",
    color: "indigo",
    target_amount: 300,
    currency: "USD",
  },
  {
    id: "upgrade",
    name: "Upgrade / Laptop",
    subtitle: "Equipo y herramientas",
    emoji: "💻",
    icon: "laptop",
    color: "violet",
    target_amount: 800,
    currency: "USD",
  },
];

/* ---------- Identidad de Marca para Suscripciones ---------- */

export interface SubscriptionBrandMeta {
  monogram: string;
  bgCls: string;
  textCls: string;
  ringCls: string;
}

const KNOWN_BRANDS: Array<{
  match: RegExp;
  brand: SubscriptionBrandMeta;
}> = [
  {
    match: /netflix/i,
    brand: {
      monogram: "N",
      bgCls: "bg-rose-500/15 dark:bg-rose-500/20",
      textCls: "text-rose-600 dark:text-rose-400",
      ringCls: "ring-rose-300/60 dark:ring-rose-500/30",
    },
  },
  {
    match: /amazon|prime/i,
    brand: {
      monogram: "a",
      bgCls: "bg-amber-500/15 dark:bg-amber-500/20",
      textCls: "text-amber-700 dark:text-amber-300",
      ringCls: "ring-amber-300/60 dark:ring-amber-500/30",
    },
  },
  {
    match: /google\s*ai|gemini/i,
    brand: {
      monogram: "✦",
      bgCls: "bg-indigo-500/15 dark:bg-indigo-500/20",
      textCls: "text-indigo-600 dark:text-indigo-300",
      ringCls: "ring-indigo-300/60 dark:ring-indigo-500/30",
    },
  },
  {
    match: /google\s*one/i,
    brand: {
      monogram: "1",
      bgCls: "bg-sky-500/15 dark:bg-sky-500/20",
      textCls: "text-sky-700 dark:text-sky-300",
      ringCls: "ring-sky-300/60 dark:ring-sky-500/30",
    },
  },
  {
    match: /spotify/i,
    brand: {
      monogram: "S",
      bgCls: "bg-emerald-500/15 dark:bg-emerald-500/20",
      textCls: "text-emerald-700 dark:text-emerald-300",
      ringCls: "ring-emerald-300/60 dark:ring-emerald-500/30",
    },
  },
  {
    match: /youtube/i,
    brand: {
      monogram: "▶",
      bgCls: "bg-rose-500/15 dark:bg-rose-500/20",
      textCls: "text-rose-600 dark:text-rose-400",
      ringCls: "ring-rose-300/60 dark:ring-rose-500/30",
    },
  },
  {
    match: /chatgpt|openai/i,
    brand: {
      monogram: "◎",
      bgCls: "bg-teal-500/15 dark:bg-teal-500/20",
      textCls: "text-teal-700 dark:text-teal-300",
      ringCls: "ring-teal-300/60 dark:ring-teal-500/30",
    },
  },
  {
    match: /claude|anthropic/i,
    brand: {
      monogram: "C",
      bgCls: "bg-orange-500/15 dark:bg-orange-500/20",
      textCls: "text-orange-700 dark:text-orange-300",
      ringCls: "ring-orange-300/60 dark:ring-orange-500/30",
    },
  },
  {
    match: /disney/i,
    brand: {
      monogram: "D",
      bgCls: "bg-sky-500/15 dark:bg-sky-500/20",
      textCls: "text-sky-700 dark:text-sky-300",
      ringCls: "ring-sky-300/60 dark:ring-sky-500/30",
    },
  },
  {
    match: /hbo|\bmax\b/i,
    brand: {
      monogram: "M",
      bgCls: "bg-violet-500/15 dark:bg-violet-500/20",
      textCls: "text-violet-700 dark:text-violet-300",
      ringCls: "ring-violet-300/60 dark:ring-violet-500/30",
    },
  },
  {
    match: /apple|icloud/i,
    brand: {
      monogram: "A",
      bgCls: "bg-stone-500/15 dark:bg-white/[0.1]",
      textCls: "text-stone-700 dark:text-stone-200",
      ringCls: "ring-stone-300/60 dark:ring-white/[0.18]",
    },
  },
];

const FALLBACK_BRAND_STYLES: Array<Omit<SubscriptionBrandMeta, "monogram">> = [
  {
    bgCls: "bg-indigo-500/15 dark:bg-indigo-500/20",
    textCls: "text-indigo-700 dark:text-indigo-300",
    ringCls: "ring-indigo-300/60 dark:ring-indigo-500/30",
  },
  {
    bgCls: "bg-emerald-500/15 dark:bg-emerald-500/20",
    textCls: "text-emerald-700 dark:text-emerald-300",
    ringCls: "ring-emerald-300/60 dark:ring-emerald-500/30",
  },
  {
    bgCls: "bg-violet-500/15 dark:bg-violet-500/20",
    textCls: "text-violet-700 dark:text-violet-300",
    ringCls: "ring-violet-300/60 dark:ring-violet-500/30",
  },
  {
    bgCls: "bg-sky-500/15 dark:bg-sky-500/20",
    textCls: "text-sky-700 dark:text-sky-300",
    ringCls: "ring-sky-300/60 dark:ring-sky-500/30",
  },
  {
    bgCls: "bg-amber-500/15 dark:bg-amber-500/20",
    textCls: "text-amber-700 dark:text-amber-300",
    ringCls: "ring-amber-300/60 dark:ring-amber-500/30",
  },
];

export function getSubscriptionBrand(name: string): SubscriptionBrandMeta {
  const trimmed = name.trim();
  for (const entry of KNOWN_BRANDS) {
    if (entry.match.test(trimmed)) return entry.brand;
  }
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) | 0;
  }
  const style = FALLBACK_BRAND_STYLES[Math.abs(hash) % FALLBACK_BRAND_STYLES.length];
  return {
    monogram: (trimmed[0] || "S").toUpperCase(),
    ...style,
  };
}
