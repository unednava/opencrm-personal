import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  Check,
  CheckCheck,
  LoaderCircle,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import type { Contact, ContactDetail, Debt, DebtDirection } from "../../shared/types";
import { api } from "../lib/api";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  daysUntilDate,
  formatMoney,
  summarizeDebtsByCurrency,
  type DebtCurrencySummary,
} from "../lib/finance";
import { formatDateShort, todayISO } from "../lib/format";
import { btnPrimary, btnSecondary, cardCls, cx, inputCls, labelCls } from "../lib/ui";
import {
  buildReceiptText,
  buildWhatsAppBalanceText,
  DEBT_CONCEPT_PRESETS,
  formatSignedBalance,
  getDebtConceptEmoji,
  getDebtPaidAmount,
  getDebtProgressPct,
  getDebtRemaining,
  getFirstName,
  getNextDueDate,
  getWalletCardTheme,
  type WalletCardTheme,
} from "../lib/debtWallet";
import { useToast } from "../lib/toast";
import { Avatar, DeleteButton, EmptyState, Field } from "./primitives";
import { ConfirmDialog, Modal } from "./Modal";

/* ------------------------------------------------------------------ */
/* Constantes visuales                                                 */
/* ------------------------------------------------------------------ */

const DEBT_DIR_META: Record<
  DebtDirection,
  {
    label: string;
    short: string;
    tone: string;
    amount: string;
    chip: string;
  }
> = {
  owed_to_me: {
    label: "Me debe",
    short: "A tu favor",
    tone: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
    amount: "text-emerald-600 dark:text-emerald-300",
    chip: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:bg-emerald-400/15 dark:text-emerald-300 dark:ring-emerald-400/25",
  },
  owed_by_me: {
    label: "Le debo",
    short: "Por pagar",
    tone: "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25",
    amount: "text-rose-600 dark:text-rose-300",
    chip: "bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:bg-rose-400/15 dark:text-rose-300 dark:ring-rose-400/25",
  },
};

interface WalletSkin {
  background: string;
  glow: string;
  sheen: string;
  shadow: string;
  border: string;
  label: string;
  amount: string;
  badge: string;
  dot: string;
  divider: string;
  footLabel: string;
  footValue: string;
  footRing: string;
}

const WALLET_SKINS: Record<WalletCardTheme, WalletSkin> = {
  /* Burdeos / coral oscuro metalizado — le debes dinero */
  owed_by_me: {
    background:
      "linear-gradient(135deg, #7E2334 0%, #61192A 46%, #3C0F1A 100%)",
    glow: "radial-gradient(130% 95% at 84% 4%, rgba(255,196,196,0.32), transparent 62%)",
    sheen:
      "linear-gradient(104deg, transparent 30%, rgba(255,255,255,0.15) 45%, transparent 58%)",
    shadow: "0 22px 48px -24px rgba(97,25,42,0.72), 0 2px 0 rgba(255,255,255,0.06) inset",
    border: "border-rose-200/25",
    label: "text-rose-100/75",
    amount: "text-rose-50",
    badge:
      "bg-white/10 text-rose-50 ring-1 ring-inset ring-rose-100/30 backdrop-blur-sm",
    dot: "bg-rose-300",
    divider: "bg-white/15",
    footLabel: "text-rose-100/55",
    footValue: "text-rose-50",
    footRing: "ring-rose-100/35",
  },
  /* Esmeralda metalizado — te debe dinero */
  owed_to_me: {
    background:
      "linear-gradient(135deg, #0F5F4A 0%, #0B4B3B 46%, #06302A 100%)",
    glow: "radial-gradient(130% 95% at 84% 4%, rgba(178,255,225,0.28), transparent 62%)",
    sheen:
      "linear-gradient(104deg, transparent 30%, rgba(255,255,255,0.15) 45%, transparent 58%)",
    shadow: "0 22px 48px -24px rgba(11,75,59,0.72), 0 2px 0 rgba(255,255,255,0.06) inset",
    border: "border-emerald-200/25",
    label: "text-emerald-100/75",
    amount: "text-emerald-50",
    badge:
      "bg-white/10 text-emerald-50 ring-1 ring-inset ring-emerald-100/30 backdrop-blur-sm",
    dot: "bg-emerald-300",
    divider: "bg-white/15",
    footLabel: "text-emerald-100/55",
    footValue: "text-emerald-50",
    footRing: "ring-emerald-100/35",
  },
  /* Obsidiana mate minimalista — en paz */
  settled: {
    background:
      "linear-gradient(135deg, #2B2926 0%, #211F1C 52%, #17150F 100%)",
    glow: "radial-gradient(130% 95% at 84% 4%, rgba(255,255,255,0.12), transparent 62%)",
    sheen:
      "linear-gradient(104deg, transparent 32%, rgba(255,255,255,0.09) 46%, transparent 60%)",
    shadow: "0 20px 44px -26px rgba(23,21,15,0.8), 0 2px 0 rgba(255,255,255,0.05) inset",
    border: "border-white/10",
    label: "text-stone-300/70",
    amount: "text-[#F5F2ED]",
    badge:
      "bg-white/[0.08] text-stone-100 ring-1 ring-inset ring-white/15 backdrop-blur-sm",
    dot: "bg-stone-300",
    divider: "bg-white/12",
    footLabel: "text-stone-400/80",
    footValue: "text-stone-100",
    footRing: "ring-white/20",
  },
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function foldText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function currencyCode(value: string | null | undefined): string {
  return (value || DEFAULT_CURRENCY).trim().toUpperCase() || DEFAULT_CURRENCY;
}

/** Prefijo de signo según la dirección (el monto siempre se ve en positivo). */
function directionSign(direction: DebtDirection): string {
  return direction === "owed_to_me" ? "+" : "−";
}

function signedAmount(debt: Debt, amount = debt.amount): string {
  return `${directionSign(debt.direction)}${formatMoney(amount, debt.currency)}`;
}

function sortDebts(debts: Debt[]): Debt[] {
  return [...debts].sort((a, b) => {
    if (a.status !== b.status) return a.status === "open" ? -1 : 1;
    if (a.status === "open") {
      const aDue = a.due_date ?? "9999-12-31";
      const bDue = b.due_date ?? "9999-12-31";
      if (aDue !== bDue) return aDue.localeCompare(bDue);
      return b.date.localeCompare(a.date);
    }
    const aSettled = a.settled_at ?? a.date;
    const bSettled = b.settled_at ?? b.date;
    if (aSettled !== bSettled) return bSettled.localeCompare(aSettled);
    return b.date.localeCompare(a.date);
  });
}

function dueLabel(debt: Debt): { text: string; tone: string } | null {
  if (debt.status !== "open" || !debt.due_date) return null;
  const days = daysUntilDate(debt.due_date);
  const base = `Vence ${formatDateShort(debt.due_date)}`;
  if (days === null) return { text: base, tone: "text-stone-500 dark:text-stone-400" };
  if (days < 0) {
    return {
      text: `${base} · ${Math.abs(days)}d de atraso`,
      tone: "text-rose-600 dark:text-rose-300 font-semibold",
    };
  }
  if (days === 0) {
    return { text: `${base} · hoy`, tone: "text-amber-600 dark:text-amber-300 font-semibold" };
  }
  if (days <= 7) {
    return {
      text: `${base} · en ${days}d`,
      tone: "text-amber-600 dark:text-amber-300 font-semibold",
    };
  }
  return { text: base, tone: "text-amber-600/90 dark:text-amber-300/90 font-medium" };
}

/* ------------------------------------------------------------------ */
/* Tarjeta Virtual Dinámica                                            */
/* ------------------------------------------------------------------ */

function MetalChip() {
  return (
    <span
      aria-hidden="true"
      className="relative grid h-[22px] w-7 shrink-0 place-items-center overflow-hidden rounded-[4px] ring-1 ring-inset ring-white/40"
      style={{
        backgroundImage:
          "linear-gradient(135deg, #F0DCA0 0%, #C8A75B 48%, #F4E6BC 100%)",
      }}
    >
      <span className="absolute inset-y-0 left-1/2 w-px bg-[#8A6A25]/45" />
      <span className="absolute inset-x-0 top-1/2 h-px bg-[#8A6A25]/45" />
      <span className="absolute inset-x-1 top-1/3 h-px bg-[#8A6A25]/25" />
    </span>
  );
}

function WalletCard({
  contact,
  me,
  summary,
  currencies,
  activeCurrency,
  onCurrencyChange,
  nextDue,
}: {
  contact: ContactDetail;
  me?: Contact | null;
  summary: DebtCurrencySummary;
  currencies: string[];
  activeCurrency: string;
  onCurrencyChange: (currency: string) => void;
  nextDue: string | null;
}) {
  const net = summary.net;
  const theme = getWalletCardTheme(net);
  const skin = WALLET_SKINS[theme];
  const contactFirst = getFirstName(contact.name);
  const meFirst = me ? getFirstName(me.name) : "Tú";

  const heading =
    theme === "owed_by_me"
      ? `Saldo por pagar a ${contactFirst}`
      : theme === "owed_to_me"
        ? `Saldo a tu favor con ${contactFirst}`
        : "Sin saldos pendientes";

  const openCountLabel = `${summary.openCount} ${
    summary.openCount === 1 ? "movimiento abierto" : "movimientos abiertos"
  } · moneda ${summary.currency}`;

  const badgeLabel =
    theme === "owed_by_me"
      ? "Por pagar"
      : theme === "owed_to_me"
        ? "A tu favor"
        : "En paz";

  return (
    <div className="space-y-2">
      {currencies.length > 1 && (
        <div
          className="flex flex-wrap items-center justify-end gap-1"
          role="group"
          aria-label="Moneda de la tarjeta"
        >
          {currencies.map((code) => {
            const active = code === activeCurrency;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onCurrencyChange(code)}
                aria-pressed={active}
                className={cx(
                  "rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] transition active:scale-[0.97]",
                  active
                    ? "bg-stone-800 text-white dark:bg-white/[0.14] dark:text-white"
                    : "text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/[0.07]"
                )}
              >
                {code}
              </button>
            );
          })}
        </div>
      )}

      <div
        className={cx(
          "relative isolate overflow-hidden rounded-[22px] border p-4 transition-all duration-500 motion-reduce:transition-none sm:p-5",
          skin.border
        )}
        style={{ backgroundImage: skin.background, boxShadow: skin.shadow }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-500 motion-reduce:transition-none"
          style={{ backgroundImage: skin.glow }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 opacity-70"
          style={{ backgroundImage: skin.sheen }}
        />

        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <MetalChip />
            <p
              className={cx(
                "truncate text-[10px] font-bold uppercase tracking-[0.14em]",
                skin.label
              )}
            >
              Cuenta personal
            </p>
          </div>
          <span
            className={cx(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
              skin.badge
            )}
          >
            <span className={cx("h-1.5 w-1.5 rounded-full", skin.dot)} />
            {badgeLabel}
          </span>
        </div>

        <p
          className={cx(
            "mt-4 text-[11.5px] font-semibold transition-colors duration-500 motion-reduce:transition-none",
            skin.label
          )}
        >
          {heading}
        </p>
        <p
          className={cx(
            "mt-0.5 break-words text-[clamp(1.7rem,7.2vw,2.4rem)] font-bold leading-none tracking-tight tabular-nums transition-colors duration-500 motion-reduce:transition-none",
            skin.amount
          )}
        >
          {theme === "settled"
            ? formatMoney(0, summary.currency)
            : formatSignedBalance(net, summary.currency)}
        </p>
        {theme !== "settled" && (
          <p className={cx("mt-1 text-[10.5px] font-medium", skin.label)}>
            {openCountLabel}
          </p>
        )}

        <div className={cx("my-3.5 h-px w-full", skin.divider)} />

        <div className="flex items-end justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="flex items-center -space-x-1.5">
              {me ? (
                <Avatar
                  name={me.name}
                  avatar={me.avatar}
                  circle={me.circle}
                  size="xs"
                  className={cx("h-7 w-7 ring-2", skin.footRing)}
                />
              ) : (
                <span
                  className={cx(
                    "grid h-7 w-7 place-items-center rounded-full bg-white/15 text-[10px] font-bold text-white ring-2",
                    skin.footRing
                  )}
                >
                  Tú
                </span>
              )}
              <Avatar
                name={contact.name}
                avatar={contact.avatar}
                circle={contact.circle}
                size="xs"
                className={cx("h-7 w-7 ring-2", skin.footRing)}
              />
            </span>
            <p
              className={cx(
                "min-w-0 truncate text-[11px] font-semibold",
                skin.footValue
              )}
            >
              {meFirst} ↔ {contactFirst}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p
              className={cx(
                "text-[8.5px] font-bold uppercase tracking-[0.12em]",
                skin.footLabel
              )}
            >
              Próximo corte
            </p>
            <p className={cx("text-[11.5px] font-bold tabular-nums", skin.footValue)}>
              {nextDue ? formatDateShort(nextDue) : "Sin vencimiento"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Acciones rápidas + mini resumen                                     */
/* ------------------------------------------------------------------ */

function QuickActions({
  hasOpen,
  settlingAll,
  onNew,
  onSettleAll,
  onWhatsApp,
}: {
  hasOpen: boolean;
  settlingAll: boolean;
  onNew: () => void;
  onSettleAll: () => void;
  onWhatsApp: () => void;
}) {
  const base =
    "flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-3 text-[11.5px] font-bold transition active:scale-[0.98] focus:outline-none focus-visible:ring-2";
  return (
    <div className="grid grid-cols-3 gap-2">
      <button
        type="button"
        onClick={onNew}
        className={cx(
          base,
          "border-transparent bg-indigo-600 text-white shadow-[0_10px_24px_-14px_rgba(79,70,229,0.9)] hover:bg-indigo-700 focus-visible:ring-indigo-300 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus-visible:ring-indigo-400/50"
        )}
      >
        <Plus className="h-4 w-4" />
        Movimiento
      </button>
      <button
        type="button"
        onClick={onSettleAll}
        disabled={!hasOpen || settlingAll}
        className={cx(
          base,
          "border-stone-200 bg-white text-stone-700 hover:bg-stone-50 focus-visible:ring-stone-200 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-200 dark:hover:bg-[#34302B] dark:focus-visible:ring-stone-600"
        )}
      >
        {settlingAll ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <CheckCheck className="h-4 w-4" />
        )}
        Saldar todo
      </button>
      <button
        type="button"
        onClick={onWhatsApp}
        className={cx(
          base,
          "border-stone-200 bg-white text-stone-700 hover:bg-stone-50 focus-visible:ring-stone-200 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-200 dark:hover:bg-[#34302B] dark:focus-visible:ring-stone-600"
        )}
      >
        <ArrowUpRight className="h-4 w-4" />
        WhatsApp
      </button>
    </div>
  );
}

function TrustSummary({
  pending,
  settled,
  receipts,
}: {
  pending: number;
  settled: number;
  receipts: number;
}) {
  const neutral = "text-stone-400 dark:text-stone-500";
  const cells = [
    {
      label: "Pendientes",
      value: pending,
      tone: pending > 0 ? "text-amber-600 dark:text-amber-300" : neutral,
    },
    {
      label: "Saldados",
      value: settled,
      tone: settled > 0 ? "text-emerald-600 dark:text-emerald-300" : neutral,
    },
    {
      label: "Recibos",
      value: receipts,
      tone: receipts > 0 ? "text-stone-700 dark:text-stone-200" : neutral,
    },
  ];
  return (
    <div className={cx(cardCls, "grid grid-cols-3 divide-x divide-stone-200/70 dark:divide-white/[0.07]")}>
      {cells.map((cell) => (
        <div key={cell.label} className="px-2 py-2.5 text-center">
          <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-stone-400 dark:text-stone-500">
            {cell.label}
          </p>
          <p className={cx("mt-0.5 text-base font-bold tabular-nums", cell.tone)}>
            {cell.label === "Recibos" ? `🧾 ${cell.value}` : cell.value}
          </p>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Fila del estado de cuenta                                           */
/* ------------------------------------------------------------------ */

function StatementRow({
  debt,
  busy,
  onPay,
  onSettle,
  onReopen,
  onReceipt,
  onDelete,
}: {
  debt: Debt;
  busy: boolean;
  onPay: () => void;
  onSettle: () => void;
  onReopen: () => void;
  onReceipt: () => void;
  onDelete: () => void;
}) {
  const settled = debt.status === "settled";
  const dir = DEBT_DIR_META[debt.direction];
  const paid = getDebtPaidAmount(debt);
  const remaining = getDebtRemaining(debt);
  const pct = getDebtProgressPct(debt);
  const partial = !settled && paid > 0;
  const due = dueLabel(debt);
  const emoji = getDebtConceptEmoji(debt.concept);

  const actionBtn =
    "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition focus:outline-none focus-visible:ring-2 disabled:opacity-50";

  return (
    <li
      className={cx(
        "rounded-xl px-1 py-2.5 transition-colors sm:px-2",
        "hover:bg-stone-50/80 dark:hover:bg-white/[0.025]",
        settled && "opacity-[0.82]"
      )}
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className={cx(
            "mt-0.5 grid h-7 w-7 shrink-0 place-items-center text-[17px] leading-none",
            settled && "opacity-55"
          )}
        >
          {emoji}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <p
              className={cx(
                "min-w-0 break-words text-[13px] font-bold leading-snug text-stone-800 dark:text-stone-100",
                settled && "text-stone-500 line-through dark:text-stone-400"
              )}
            >
              {debt.concept}
            </p>
            <span
              className={cx(
                "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.05em] ring-1 ring-inset",
                dir.chip
              )}
            >
              {dir.label}
            </span>
            {settled && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.05em] text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
                <Check className="h-2.5 w-2.5" />
                Pagado
              </span>
            )}
          </div>

          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-stone-500 dark:text-stone-400">
            <span className="tabular-nums">{formatDateShort(debt.date)}</span>
            {settled && debt.settled_at && (
              <>
                <span className="text-stone-300 dark:text-stone-600">·</span>
                <span className="tabular-nums">
                  Saldada el {formatDateShort(debt.settled_at)}
                </span>
              </>
            )}
            {due && (
              <>
                <span className="text-stone-300 dark:text-stone-600">·</span>
                <span className={cx("tabular-nums", due.tone)}>{due.text}</span>
              </>
            )}
            {debt.notes && (
              <>
                <span className="text-stone-300 dark:text-stone-600">·</span>
                <span className="min-w-0 break-words">{debt.notes}</span>
              </>
            )}
          </p>

          {partial && (
            <div className="mt-1.5 max-w-[16rem]">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-200/90 dark:bg-white/[0.09]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-500 motion-reduce:transition-none"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-1 text-[10px] font-medium text-stone-500 dark:text-stone-400">
                <span className="tabular-nums">
                  {formatMoney(paid, debt.currency)} abonado
                </span>
                <span className="text-stone-300 dark:text-stone-600">·</span>
                <span className="tabular-nums">{pct}%</span>
                <span className="text-stone-300 dark:text-stone-600">·</span>
                <span className="font-semibold text-amber-600 tabular-nums dark:text-amber-300">
                  Faltan {formatMoney(remaining, debt.currency)}
                </span>
              </p>
            </div>
          )}
        </div>

        <div className="shrink-0 text-right">
          <p
            className={cx(
              "text-[13px] font-bold tabular-nums",
              settled ? "text-stone-400 line-through dark:text-stone-500" : dir.amount
            )}
          >
            {signedAmount(debt)}
          </p>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1">
        {settled ? (
          <>
            <button
              type="button"
              onClick={onReceipt}
              className={cx(
                actionBtn,
                "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.07]"
              )}
            >
              <Receipt className="h-3.5 w-3.5" />
              Ver recibo
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onReopen}
              aria-label={`Reabrir ${debt.concept}`}
              className={cx(
                actionBtn,
                "text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/[0.07]"
              )}
            >
              {busy ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Reabrir
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={onPay}
              className={cx(
                actionBtn,
                "text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
              )}
            >
              <Banknote className="h-3.5 w-3.5" />
              Abonar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onSettle}
              className={cx(
                actionBtn,
                "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
              )}
            >
              {busy ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Saldar
            </button>
          </>
        )}
        <DeleteButton label="Eliminar movimiento" onDelete={onDelete} />
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Modal: nuevo movimiento                                             */
/* ------------------------------------------------------------------ */

function NewMovementModal({
  contact,
  defaultCurrency,
  onClose,
  onCreated,
}: {
  contact: ContactDetail;
  defaultCurrency: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [direction, setDirection] = useState<DebtDirection>("owed_to_me");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [concept, setConcept] = useState("");
  const [date, setDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const contactFirst = getFirstName(contact.name);

  async function submit() {
    setError(null);
    const parsed = Number(amount);
    if (!concept.trim()) {
      setError("Escribe un concepto para el movimiento.");
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("El monto debe ser mayor que 0.");
      return;
    }
    setSaving(true);
    try {
      await api.createDebt({
        contact_id: contact.id,
        direction,
        amount: parsed,
        currency,
        concept: concept.trim(),
        date: date || todayISO(),
        due_date: dueDate || null,
        notes: notes.trim() || null,
      });
      toast.success("Movimiento registrado");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo registrar el movimiento"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Nuevo movimiento"
      subtitle={`Con ${contactFirst}`}
      size="md"
      onClose={onClose}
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
            className={cx(btnPrimary, "w-full sm:w-auto")}
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Guardar movimiento
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        <div>
          <span className={labelCls}>Dirección</span>
          <div className="grid grid-cols-2 gap-2">
            {(["owed_to_me", "owed_by_me"] as const).map((option) => {
              const active = direction === option;
              const meta = DEBT_DIR_META[option];
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDirection(option)}
                  aria-pressed={active}
                  className={cx(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-[12.5px] font-bold transition active:scale-[0.98]",
                    active
                      ? cx(
                          "ring-2",
                          option === "owed_to_me"
                            ? "border-emerald-300 ring-emerald-200/70 dark:border-emerald-400/40 dark:ring-emerald-400/25"
                            : "border-rose-300 ring-rose-200/70 dark:border-rose-400/40 dark:ring-rose-400/25",
                          meta.tone
                        )
                      : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                  )}
                >
                  {option === "owed_to_me" ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                  )}
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7.5rem]">
          <Field label="Monto *">
            <input
              ref={amountRef}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              className={cx(inputCls, "text-lg font-bold tabular-nums sm:text-lg")}
              placeholder="0.00"
            />
          </Field>
          <Field label="Moneda">
            <select
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className={inputCls}
            >
              {CURRENCIES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div>
          <span className={labelCls}>Concepto</span>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {DEBT_CONCEPT_PRESETS.map((preset) => {
              const active = concept.trim() === preset.label;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setConcept(preset.label);
                    amountRef.current?.focus();
                  }}
                  aria-pressed={active}
                  className={cx(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset transition active:scale-[0.97]",
                    active
                      ? "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-400/30"
                      : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50 dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.08] dark:hover:bg-[#34302B]"
                  )}
                >
                  <span aria-hidden="true">{preset.emoji}</span>
                  {preset.label}
                </button>
              );
            })}
          </div>
          <input
            value={concept}
            onChange={(event) => setConcept(event.target.value)}
            className={inputCls}
            placeholder="Almuerzo, préstamo, entradas…"
            aria-label="Concepto del movimiento"
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Fecha">
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Fecha límite">
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className={inputCls}
            />
          </Field>
        </div>

        <Field label="Nota">
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={inputCls}
            placeholder="Detalle opcional"
          />
        </Field>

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
/* Modal: abono parcial                                                */
/* ------------------------------------------------------------------ */

function PayDebtModal({
  debt,
  onClose,
  onPaid,
}: {
  debt: Debt;
  onClose: () => void;
  onPaid: (result: {
    debt: Debt;
    settled: boolean;
    applied_amount: number;
    remaining: number;
  }) => void;
}) {
  const toast = useToast();
  const remaining = getDebtRemaining(debt);
  const paid = getDebtPaidAmount(debt);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const parsed = Number(amount);
  const valid = Number.isFinite(parsed) && parsed > 0;
  const overpay = valid && parsed > remaining + 0.001;

  const chips = [
    { label: "25%", value: Math.round(remaining * 0.25 * 100) / 100 },
    { label: "50%", value: Math.round(remaining * 0.5 * 100) / 100 },
    { label: "Restante", value: remaining },
  ];

  async function submit() {
    setError(null);
    if (!valid) {
      setError("Escribe un monto mayor que 0.");
      return;
    }
    setSaving(true);
    try {
      const result = await api.payDebt(debt.id, {
        amount: Math.min(parsed, remaining),
        note: note.trim() || null,
        date: todayISO(),
      });
      toast.success(
        result.settled
          ? "¡Cuenta saldada!"
          : `Abono registrado · faltan ${formatMoney(result.remaining, debt.currency)}`
      );
      onPaid(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el abono");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Abonar"
      subtitle={`${debt.concept} · ${formatMoney(remaining, debt.currency)} por cubrir`}
      size="sm"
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
            disabled={saving || !valid}
            className={cx(btnPrimary, "w-full sm:w-auto")}
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Banknote className="h-4 w-4" />
            )}
            Abonar
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 dark:border-white/[0.07] dark:bg-white/[0.03]">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            <span>Total del movimiento</span>
            <span className="tabular-nums text-stone-700 dark:text-stone-200">
              {formatMoney(debt.amount, debt.currency)}
            </span>
          </div>
          {paid > 0 && (
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
              <span>Ya abonado</span>
              <span className="tabular-nums text-emerald-600 dark:text-emerald-300">
                {formatMoney(paid, debt.currency)}
              </span>
            </div>
          )}
          <div className="mt-1 flex items-center justify-between gap-2 text-[12px] font-bold text-stone-800 dark:text-stone-100">
            <span>Falta por cubrir</span>
            <span className="tabular-nums">{formatMoney(remaining, debt.currency)}</span>
          </div>
        </div>

        <Field label="Monto del abono">
          <input
            ref={inputRef}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            className={cx(inputCls, "text-lg font-bold tabular-nums sm:text-lg")}
            placeholder="0.00"
          />
        </Field>

        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => setAmount(String(chip.value))}
              className="rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-stone-600 ring-1 ring-inset ring-stone-200 transition hover:bg-stone-50 active:scale-[0.97] dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.08] dark:hover:bg-[#34302B]"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {overpay && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11.5px] font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            Se aplicará solo {formatMoney(remaining, debt.currency)} y el movimiento
            quedará saldado.
          </p>
        )}

        <Field label="Nota (opcional)">
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className={inputCls}
            placeholder="Pago Móvil, efectivo, Zelle…"
          />
        </Field>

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
/* Modal: comprobante digital con sello PAGADO                         */
/* ------------------------------------------------------------------ */

function ReceiptModal({
  debt,
  ownerName,
  contactName,
  fresh,
  onClose,
}: {
  debt: Debt;
  ownerName: string;
  contactName: string;
  fresh: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [stamped, setStamped] = useState(!fresh);

  useEffect(() => {
    if (!fresh) return;
    const id = window.setTimeout(() => setStamped(true), 90);
    return () => window.clearTimeout(id);
  }, [fresh]);

  const emoji = getDebtConceptEmoji(debt.concept);
  const dir = DEBT_DIR_META[debt.direction];
  const detail =
    debt.direction === "owed_to_me"
      ? `${getFirstName(contactName)} te pagó`
      : `Le pagaste a ${getFirstName(contactName)}`;

  const rows: { label: string; value: string }[] = [
    {
      label: "Cuenta",
      value: `${getFirstName(ownerName)} ↔ ${getFirstName(contactName)}`,
    },
    { label: "Detalle", value: detail },
    { label: "Fecha original", value: formatDateShort(debt.date) },
    {
      label: "Fecha de pago",
      value: debt.settled_at ? formatDateShort(debt.settled_at) : "Hoy",
    },
  ];
  if (debt.notes) rows.push({ label: "Nota", value: debt.notes });

  return (
    <Modal
      title="Recibo de pago"
      subtitle="Comprobante digital"
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className={cx(btnSecondary, "w-full sm:w-auto")}
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  buildReceiptText(debt, ownerName, contactName)
                );
                toast.success("Recibo copiado");
              } catch {
                toast.error("No se pudo copiar el recibo");
              }
            }}
            className={cx(btnPrimary, "w-full sm:w-auto")}
          >
            <Receipt className="h-4 w-4" />
            Copiar recibo
          </button>
        </div>
      }
    >
      <div className="relative overflow-hidden rounded-2xl border border-stone-200/80 bg-[linear-gradient(180deg,#FFFDF8_0%,#FBF7F0_100%)] p-4 dark:border-white/[0.08] dark:bg-[linear-gradient(180deg,#26231F_0%,#201E1A_100%)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-stone-400 dark:text-stone-500">
              Comprobante de pago
            </p>
            <div className="mt-1 flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="text-[17px]">
                {emoji}
              </span>
              <p className="min-w-0 break-words text-[13.5px] font-bold text-stone-800 dark:text-stone-100">
                {debt.concept}
              </p>
            </div>
          </div>
          <span
            className={cx(
              "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.05em] ring-1 ring-inset",
              dir.chip
            )}
          >
            {dir.label}
          </span>
        </div>

        <div className="mt-2.5 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[26px] font-bold leading-none tracking-tight text-stone-900 tabular-nums dark:text-[#F5F2ED]">
              {formatMoney(debt.amount, debt.currency)}
            </p>
            <p className="mt-1 text-[10.5px] font-medium text-stone-500 dark:text-stone-400">
              {debt.currency}
              {getDebtPaidAmount(debt) > 0 && getDebtPaidAmount(debt) < debt.amount
                ? ` · abonado ${formatMoney(getDebtPaidAmount(debt), debt.currency)}`
                : ""}
            </p>
          </div>
          <span
            aria-hidden="true"
            className={cx(
              "grid h-14 w-14 shrink-0 place-items-center rounded-full border-[2.5px] border-emerald-600/70 text-center text-[9px] font-black uppercase leading-none tracking-[0.08em] text-emerald-700/85 transition-all duration-500 ease-out motion-reduce:transition-none dark:border-emerald-400/60 dark:text-emerald-300/85",
              stamped
                ? "rotate-[-14deg] scale-100 opacity-100"
                : "rotate-[-2deg] scale-[2.1] opacity-0"
            )}
          >
            <span className="block px-1">
              Pagado
              <span className="mt-0.5 block text-[8px] font-bold tracking-[0.06em] opacity-80">
                ✓
              </span>
            </span>
          </span>
        </div>

        <div className="my-3 flex items-center gap-1.5" aria-hidden="true">
          <span className="h-px flex-1 bg-stone-200 dark:bg-white/10" />
          <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-stone-300 dark:text-stone-600">
            pagado
          </span>
          <span className="h-px flex-1 bg-stone-200 dark:bg-white/10" />
        </div>

        <dl className="space-y-1.5">
          {rows.map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-stone-400 dark:text-stone-500">
                {row.label}
              </dt>
              <dd className="min-w-0 break-words text-right text-[11.5px] font-semibold text-stone-700 dark:text-stone-200">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

      </div>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[10.5px] text-stone-400 dark:text-stone-500">
        <Sparkles className="h-3 w-3" />
        Cuenta al día entre {getFirstName(ownerName)} y {getFirstName(contactName)}
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Vista principal                                                     */
/* ------------------------------------------------------------------ */

type FilterKey = "all" | "open" | "settled";

export function ContactDebtsView({
  contact,
  me = null,
  onRefresh,
}: {
  contact: ContactDetail;
  me?: Contact | null;
  onRefresh: () => void;
}) {
  const toast = useToast();
  const debts = useMemo(() => contact.debts ?? [], [contact.debts]);
  const summaries = useMemo(() => summarizeDebtsByCurrency(debts), [debts]);

  const currencies = useMemo(() => {
    const list = summaries.map((item) => item.currency);
    if (list.length === 0) {
      const seen = new Set<string>();
      for (const debt of debts) seen.add(currencyCode(debt.currency));
      return Array.from(seen);
    }
    return list;
  }, [summaries, debts]);

  const [activeCurrency, setActiveCurrency] = useState<string>(
    () => currencies[0] ?? DEFAULT_CURRENCY
  );

  useEffect(() => {
    if (currencies.length === 0) return;
    if (!currencies.includes(activeCurrency)) {
      setActiveCurrency(currencies[0]);
    }
  }, [currencies, activeCurrency]);

  const activeSummary: DebtCurrencySummary = useMemo(() => {
    const found = summaries.find((item) => item.currency === activeCurrency);
    return (
      found ?? {
        currency: activeCurrency || DEFAULT_CURRENCY,
        owedToMe: 0,
        owedByMe: 0,
        net: 0,
        openCount: 0,
      }
    );
  }, [summaries, activeCurrency]);

  const openDebts = useMemo(
    () => debts.filter((debt) => debt.status === "open"),
    [debts]
  );
  const settledDebts = useMemo(
    () => debts.filter((debt) => debt.status === "settled"),
    [debts]
  );

  const nextDue = useMemo(
    () =>
      getNextDueDate(
        openDebts.filter((debt) => currencyCode(debt.currency) === activeCurrency)
      ) ?? getNextDueDate(openDebts),
    [openDebts, activeCurrency]
  );

  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [settlingAll, setSettlingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showNew, setShowNew] = useState(false);
  const [payTarget, setPayTarget] = useState<Debt | null>(null);
  const [receipt, setReceipt] = useState<{ debt: Debt; fresh: boolean } | null>(
    null
  );
  const [confirmSettleAll, setConfirmSettleAll] = useState(false);

  const sorted = useMemo(() => sortDebts(debts), [debts]);

  const counts = {
    all: sorted.length,
    open: openDebts.length,
    settled: settledDebts.length,
  };

  const visible = useMemo(() => {
    const needle = foldText(query);
    return sorted.filter((debt) => {
      if (filter === "open" && debt.status !== "open") return false;
      if (filter === "settled" && debt.status !== "settled") return false;
      if (!needle) return true;
      return foldText(`${debt.concept} ${debt.notes ?? ""}`).includes(needle);
    });
  }, [sorted, filter, query]);

  const ownerName = me?.name ?? "Tú";

  /* ---------- acciones ---------- */

  async function settleDebt(debt: Debt) {
    setError(null);
    setBusyId(debt.id);
    try {
      const result = await api.updateDebt(debt.id, { status: "settled" });
      toast.success("Movimiento saldado");
      onRefresh();
      setReceipt({ debt: result.debt, fresh: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo saldar");
    } finally {
      setBusyId(null);
    }
  }

  async function reopenDebt(debt: Debt) {
    setError(null);
    setBusyId(debt.id);
    try {
      await api.updateDebt(debt.id, { status: "open" });
      toast.success("Movimiento reabierto");
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo reabrir");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteDebt(debtId: string) {
    setError(null);
    try {
      await api.deleteDebt(debtId);
      toast.success("Movimiento eliminado");
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  }

  async function settleAll() {
    setError(null);
    setSettlingAll(true);
    try {
      const result = await api.settleAllContactDebts(contact.id);
      toast.success(
        result.settled_count === 1
          ? "1 movimiento saldado"
          : `${result.settled_count} movimientos saldados`
      );
      onRefresh();
      if (result.settled_count === 1 && result.debts[0]) {
        setReceipt({ debt: result.debts[0], fresh: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo saldar todo");
    } finally {
      setSettlingAll(false);
    }
  }

  function requestSettleAll() {
    if (openDebts.length === 0) return;
    if (openDebts.length === 1) {
      void settleDebt(openDebts[0]);
      return;
    }
    setConfirmSettleAll(true);
  }

  async function copyWhatsApp() {
    try {
      await navigator.clipboard.writeText(
        buildWhatsAppBalanceText(contact.name, summaries, openDebts)
      );
      toast.success("Resumen copiado para WhatsApp");
    } catch {
      toast.error("No se pudo copiar el resumen");
    }
  }

  const filters: { key: FilterKey; label: string; count: number }[] = [
    { key: "all", label: "Todos", count: counts.all },
    { key: "open", label: "Pendientes", count: counts.open },
    { key: "settled", label: "Saldados", count: counts.settled },
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,42%)_minmax(0,58%)]">
      {/* ---------- Columna izquierda ---------- */}
      <div className="min-w-0 space-y-3">
        <WalletCard
          contact={contact}
          me={me}
          summary={activeSummary}
          currencies={currencies}
          activeCurrency={activeCurrency}
          onCurrencyChange={setActiveCurrency}
          nextDue={nextDue}
        />

        <QuickActions
          hasOpen={openDebts.length > 0}
          settlingAll={settlingAll}
          onNew={() => setShowNew(true)}
          onSettleAll={requestSettleAll}
          onWhatsApp={() => void copyWhatsApp()}
        />

        <TrustSummary
          pending={counts.open}
          settled={counts.settled}
          receipts={counts.settled}
        />

        {footerNote(contact, activeSummary)}
      </div>

      {/* ---------- Columna derecha ---------- */}
      <section className={cx(cardCls, "min-w-0 p-3 sm:p-4")}>
        <div className="flex flex-col gap-2 border-b border-stone-100 pb-3 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex min-w-0 flex-wrap items-center gap-1"
            role="tablist"
            aria-label="Filtrar movimientos"
          >
            {filters.map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setFilter(item.key)}
                  className={cx(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold transition active:scale-[0.97]",
                    active
                      ? "bg-stone-800 text-white shadow-sm dark:bg-white/[0.16] dark:text-white"
                      : "text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/[0.07]"
                  )}
                >
                  {item.label}
                  <span
                    className={cx(
                      "rounded-full px-1 text-[10px] font-bold tabular-nums",
                      active
                        ? "bg-white/20 text-white"
                        : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-400"
                    )}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full min-w-0 sm:w-44 sm:shrink-0">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar concepto…"
              aria-label="Buscar movimiento por concepto o nota"
              className="w-full min-w-0 rounded-full border border-stone-200 bg-white py-1.5 pl-8 pr-7 text-base text-stone-800 placeholder:text-stone-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-100 dark:placeholder:text-stone-500 dark:focus:ring-indigo-400/25 sm:text-[12px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-start gap-1.5 px-1 pt-2.5">
          <Wallet className="mt-px h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" />
          <h2 className="min-w-0 text-[12.5px] font-bold text-stone-800 dark:text-stone-100">
            Movimientos de la cuenta
          </h2>
          <p className="ml-auto hidden shrink-0 text-[10px] text-stone-400 dark:text-stone-500 sm:block">
            Toca 🧾 en un pago saldado para ver su recibo
          </p>
        </div>

        {error && (
          <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </p>
        )}

        {sorted.length === 0 ? (
          <div className="mt-2">
            <EmptyState
              icon={Wallet}
              title="Sin movimientos todavía"
              description="Registra lo que te deben o lo que debes y la tarjeta se ajustará sola."
            />
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setShowNew(true)}
                className={cx(btnPrimary, "w-full sm:w-auto")}
              >
                <Plus className="h-4 w-4" />
                Nuevo movimiento
              </button>
            </div>
          </div>
        ) : visible.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-stone-200 px-3 py-6 text-center dark:border-white/[0.08]">
            <p className="text-[12.5px] font-semibold text-stone-600 dark:text-stone-300">
              Nada por aquí
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
              {query
                ? "Ningún movimiento coincide con la búsqueda."
                : filter === "open"
                  ? "No hay movimientos pendientes."
                  : "Todavía no hay movimientos saldados."}
            </p>
          </div>
        ) : (
          <ul className="mt-1 divide-y divide-stone-100 dark:divide-white/[0.05]">
            {visible.map((debt) => (
              <StatementRow
                key={debt.id}
                debt={debt}
                busy={busyId === debt.id}
                onPay={() => setPayTarget(debt)}
                onSettle={() => void settleDebt(debt)}
                onReopen={() => void reopenDebt(debt)}
                onReceipt={() => setReceipt({ debt, fresh: false })}
                onDelete={() => void deleteDebt(debt.id)}
              />
            ))}
          </ul>
        )}

        {counts.settled > 0 && (
          <p className="mt-2 px-1 text-center text-[10px] text-stone-400 dark:text-stone-500 sm:hidden">
            Toca 🧾 en un pago saldado para ver su recibo
          </p>
        )}
      </section>

      {/* ---------- Modales ---------- */}
      {showNew && (
        <NewMovementModal
          contact={contact}
          defaultCurrency={activeCurrency || DEFAULT_CURRENCY}
          onClose={() => setShowNew(false)}
          onCreated={onRefresh}
        />
      )}

      {payTarget && (
        <PayDebtModal
          debt={payTarget}
          onClose={() => setPayTarget(null)}
          onPaid={(result) => {
            setPayTarget(null);
            onRefresh();
            if (result.settled) {
              setReceipt({ debt: result.debt, fresh: true });
            }
          }}
        />
      )}

      {receipt && (
        <ReceiptModal
          debt={receipt.debt}
          ownerName={ownerName}
          contactName={contact.name}
          fresh={receipt.fresh}
          onClose={() => setReceipt(null)}
        />
      )}

      {confirmSettleAll && (
        <ConfirmDialog
          title={`¿Saldar todo con ${getFirstName(contact.name)}?`}
          description={
            <span>
              Se marcarán como pagados los{" "}
              <strong>{openDebts.length} movimientos</strong> pendientes. Podrás
              reabrir cualquiera si hubo un error.
            </span>
          }
          confirmLabel="Saldar todo"
          onClose={() => setConfirmSettleAll(false)}
          onConfirm={async () => {
            await settleAll();
            setConfirmSettleAll(false);
          }}
        />
      )}
    </div>
  );
}

function footerNote(contact: ContactDetail, summary: DebtCurrencySummary) {
  if (contact.is_me) {
    return (
      <p className="px-1 text-center text-[10px] leading-relaxed text-stone-400 dark:text-stone-500">
        Cuenta personal de {getFirstName(contact.name)}. Los movimientos se
        reflejan en el saldo global de Finanzas.
      </p>
    );
  }
  if (summary.openCount === 0) {
    return (
      <p className="flex items-center justify-center gap-1.5 px-1 text-center text-[10px] text-stone-400 dark:text-stone-500">
        <Sparkles className="h-3 w-3" />
        Sin nada pendiente con {getFirstName(contact.name)}.
      </p>
    );
  }
  return (
    <p className="flex items-center justify-center gap-1.5 px-1 text-center text-[10px] text-stone-400 dark:text-stone-500">
      <CalendarClock className="h-3 w-3" />
      Los abonos parciales actualizan el saldo neto al instante.
    </p>
  );
}
