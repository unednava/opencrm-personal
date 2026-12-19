import type { Debt } from "../../shared/types";
import {
  formatMoney,
  type DebtCurrencySummary,
} from "./finance";
import { formatDateShort } from "./format";

export type WalletCardTheme = "owed_by_me" | "owed_to_me" | "settled";

export interface DebtConceptPreset {
  label: string;
  emoji: string;
  keywords: string[];
}

export const DEBT_CONCEPT_PRESETS: DebtConceptPreset[] = [
  {
    label: "Préstamo",
    emoji: "💵",
    keywords: [
      "prestamo",
      "efectivo",
      "transferencia",
      "pago movil",
      "zelle",
      "dinero",
      "adelanto",
      "cuota",
    ],
  },
  {
    label: "Comida",
    emoji: "🍔",
    keywords: [
      "comida",
      "cena",
      "almuerzo",
      "desayuno",
      "cafe",
      "pizza",
      "hamburguesa",
      "restaurante",
      "delivery",
      "sushi",
      "helado",
      "bebida",
    ],
  },
  {
    label: "Transporte",
    emoji: "🚗",
    keywords: [
      "transporte",
      "uber",
      "ridery",
      "yummy",
      "taxi",
      "gasolina",
      "pasaje",
      "viaje",
      "estacionamiento",
      "peaje",
      "vuelo",
    ],
  },
  {
    label: "Entradas",
    emoji: "🎟️",
    keywords: [
      "entrada",
      "entradas",
      "cine",
      "concierto",
      "ticket",
      "boleto",
      "evento",
      "teatro",
      "partido",
      "show",
    ],
  },
  {
    label: "Compras",
    emoji: "🛍️",
    keywords: [
      "compra",
      "compras",
      "super",
      "mercado",
      "farmacia",
      "ropa",
      "regalo",
      "amazon",
      "tienda",
      "pedido",
    ],
  },
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function getDebtConceptEmoji(concept: string): string {
  const norm = normalizeText(concept);
  for (const preset of DEBT_CONCEPT_PRESETS) {
    if (preset.keywords.some((kw) => norm.includes(kw))) {
      return preset.emoji;
    }
  }
  return "💵";
}

export function getDebtPaidAmount(debt: Debt): number {
  if (debt.status === "settled") {
    return Math.round(debt.amount * 100) / 100;
  }
  const raw =
    typeof debt.paid_amount === "number" && Number.isFinite(debt.paid_amount)
      ? debt.paid_amount
      : 0;
  return Math.max(0, Math.min(debt.amount, Math.round(raw * 100) / 100));
}

export function getDebtRemaining(debt: Debt): number {
  if (debt.status === "settled") return 0;
  const paid = getDebtPaidAmount(debt);
  return Math.max(0, Math.round((debt.amount - paid) * 100) / 100);
}

export function getDebtProgressPct(debt: Debt): number {
  if (debt.status === "settled") return 100;
  if (!Number.isFinite(debt.amount) || debt.amount <= 0) return 0;
  const paid = getDebtPaidAmount(debt);
  if (paid <= 0) return 0;
  return Math.min(100, Math.max(1, Math.round((paid / debt.amount) * 100)));
}

export function getWalletCardTheme(net: number): WalletCardTheme {
  if (net < -0.005) return "owed_by_me";
  if (net > 0.005) return "owed_to_me";
  return "settled";
}

export function getNextDueDate(debts: Debt[]): string | null {
  let earliest: string | null = null;
  for (const debt of debts) {
    if (debt.status !== "open" || !debt.due_date) continue;
    if (!earliest || debt.due_date < earliest) {
      earliest = debt.due_date;
    }
  }
  return earliest;
}

export function formatSignedBalance(amount: number, currency: string): string {
  const abs = Math.abs(amount);
  const formatted = formatMoney(abs, currency);
  if (amount < -0.005) return `-${formatted}`;
  if (amount > 0.005) return `+${formatted}`;
  return formatMoney(0, currency);
}

export function getFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return "Contacto";
  return trimmed.split(/\s+/)[0] || trimmed;
}

export function buildWhatsAppBalanceText(
  contactName: string,
  summaries: DebtCurrencySummary[],
  openDebts: Debt[]
): string {
  const first = getFirstName(contactName);
  const activeSummaries = summaries.filter((s) => Math.abs(s.net) >= 0.005);

  if (openDebts.length === 0 || activeSummaries.length === 0) {
    return `¡Hola ${first}! 👋 Revisé nuestras cuentas y estamos completamente en paz ($0.00 pendiente). ✨`;
  }

  const lines: string[] = [`¡Hola ${first}! 👋 Te comparto el resumen de nuestra cuenta:`];

  for (const item of activeSummaries) {
    if (item.net > 0) {
      lines.push(`• Saldo a mi favor: ${formatMoney(item.net, item.currency)} (${item.currency})`);
    } else {
      lines.push(`• Saldo por pagarte: ${formatMoney(Math.abs(item.net), item.currency)} (${item.currency})`);
    }
  }

  if (openDebts.length > 0) {
    lines.push("");
    lines.push("Pendientes:");
    for (const debt of openDebts.slice(0, 6)) {
      const emoji = getDebtConceptEmoji(debt.concept);
      const remaining = getDebtRemaining(debt);
      const paid = getDebtPaidAmount(debt);
      const dir = debt.direction === "owed_to_me" ? "me debes" : "te debo";
      const partialNote =
        paid > 0 ? ` (faltan ${formatMoney(remaining, debt.currency)} de ${formatMoney(debt.amount, debt.currency)})` : "";
      const due = debt.due_date ? ` · vence ${formatDateShort(debt.due_date)}` : "";
      lines.push(
        `${emoji} ${debt.concept} (${dir}): ${formatMoney(remaining, debt.currency)}${partialNote}${due}`
      );
    }
    if (openDebts.length > 6) {
      lines.push(`…y ${openDebts.length - 6} movimiento(s) más.`);
    }
  }

  return lines.join("\n");
}

export function buildReceiptText(
  debt: Debt,
  ownerName: string,
  contactName: string
): string {
  const emoji = getDebtConceptEmoji(debt.concept);
  const dir =
    debt.direction === "owed_to_me"
      ? `${getFirstName(contactName)} te pagó`
      : `Le pagaste a ${getFirstName(contactName)}`;
  const lines = [
    `🧾 COMPROBANTE DE PAGO — PAGADO`,
    `${emoji} ${debt.concept}`,
    `Monto: ${formatMoney(debt.amount, debt.currency)} (${debt.currency})`,
    `Cuenta: ${getFirstName(ownerName)} ↔ ${getFirstName(contactName)}`,
    `Detalle: ${dir}`,
    `Fecha original: ${formatDateShort(debt.date)}`,
    `Fecha de pago: ${debt.settled_at ? formatDateShort(debt.settled_at) : "Hoy"}`,
  ];
  if (debt.notes) {
    lines.push(`Nota: ${debt.notes}`);
  }
  return lines.join("\n");
}
