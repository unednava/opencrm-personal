import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  CalendarClock,
  Coins,
  CreditCard,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  Search,
  Tag,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  Debt,
  FinanceCategory,
  FinanceMonthCurrencySummary,
  FinanceMonthData,
  FinanceTransaction,
  FinanceTransactionType,
  SavingsGoal,
  Subscription,
} from "../../shared/types";
import { FINANCE_TRANSACTION_TYPES } from "../../shared/types";
import { api } from "../lib/api";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  FINANCE_COLOR_OPTIONS,
  daysUntilDate,
  defaultDateForMonth,
  formatMoney,
  getFinanceColorStyle,
  summarizeDebtsByCurrency,
} from "../lib/finance";
import {
  PRIVACY_BLUR_CLS,
  buildDonutSegments,
  computeMonthHealth,
  getSubscriptionBrand,
  groupTransactionsByDate,
} from "../lib/neobank";
import { btnPrimary, btnSecondary, cardCls, cx, inputCls } from "../lib/ui";
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  Field,
  SkeletonCard,
} from "./primitives";
import { ConfirmDialog, Modal } from "./Modal";
import { CATEGORY_ICON_OPTIONS, FinanceIcon } from "./FinanceIcon";
import { useToast } from "../lib/toast";

type MonthlyView = "summary" | "transactions" | "categories";
type TxFilter = "all" | FinanceTransactionType;

const ICON_BTN =
  "grid h-7 w-7 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

const TX_FILTERS: { key: TxFilter; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "income", label: "Ingresos" },
  { key: "expense", label: "Gastos" },
];

/* ---------- Privacidad ---------- */

const PrivacyCtx = createContext(false);

function Blur({ children, className }: { children: ReactNode; className?: string }) {
  const privacy = useContext(PrivacyCtx);
  return (
    <span className={cx(className, privacy && PRIVACY_BLUR_CLS)}>{children}</span>
  );
}

function Money({
  amount,
  currency,
  className,
  sign,
}: {
  amount: number;
  currency: string;
  className?: string;
  sign?: boolean;
}) {
  const privacy = useContext(PrivacyCtx);
  const text = formatMoney(Math.abs(amount), currency);
  return (
    <span
      className={cx("tabular-nums", privacy && PRIVACY_BLUR_CLS, className)}
    >
      {sign && amount !== 0 ? (amount > 0 ? "+" : "−") : ""}
      {text}
    </span>
  );
}

function currencyCode(value: string | null | undefined): string {
  return (value || DEFAULT_CURRENCY).trim().toUpperCase() || DEFAULT_CURRENCY;
}

function signedMoney(amount: number, currency: string): string {
  const formatted = formatMoney(Math.abs(amount), currency);
  if (amount === 0) return formatted;
  return `${amount > 0 ? "+" : "−"}${formatted}`;
}

function emptySummary(currency: string): FinanceMonthCurrencySummary {
  return {
    currency,
    income_total: 0,
    expense_total: 0,
    balance: 0,
    expense_by_category: [],
    income_by_category: [],
  };
}

function dueText(days: number | null): string {
  if (days === null) return "Sin fecha";
  if (days < 0) return `Venció hace ${Math.abs(days)} d`;
  if (days === 0) return "Hoy";
  if (days === 1) return "En 1 día";
  return `En ${days} días`;
}

export function FinanceMonthlyView({
  view,
  monthKey,
  privacyMode,
  refreshKey,
  onDataChange,
  subscriptions,
  goals,
  debts,
  onNavigateTab,
  quickCreateRequest,
  onQuickHandled,
}: {
  view: MonthlyView;
  monthKey: string;
  privacyMode: boolean;
  refreshKey: number;
  onDataChange: () => void;
  subscriptions: Subscription[] | null;
  goals: SavingsGoal[] | null;
  debts: Debt[] | null;
  onNavigateTab: (tab: "goals" | "subscriptions" | "debts") => void;
  quickCreateRequest: { token: number; type: FinanceTransactionType } | null;
  onQuickHandled: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<FinanceMonthData | null>(null);
  const [categories, setCategories] = useState<FinanceCategory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [txFilter, setTxFilter] = useState<TxFilter>("all");
  const [txQuery, setTxQuery] = useState("");
  const [categoryType, setCategoryType] =
    useState<FinanceTransactionType>("expense");

  const [txModal, setTxModal] = useState<{
    tx: FinanceTransaction | null;
    type: FinanceTransactionType;
  } | null>(null);
  const [catModal, setCatModal] = useState<{
    category: FinanceCategory | null;
  } | null>(null);
  const [confirm, setConfirm] = useState<
    | { kind: "transaction"; id: string; title: string }
    | { kind: "category"; id: string; title: string }
    | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setError(null);
      try {
        const [month, cats] = await Promise.all([
          api.getFinanceMonth(monthKey),
          api.getFinanceCategories(),
        ]);
        if (cancelled) return;
        setData(month);
        setCategories(cats.categories);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "No se pudieron cargar los movimientos del mes"
          );
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [monthKey, refreshKey, reloadToken]);

  /* Pedido de registro rápido desde la cabecera */
  const handledQuick = useRef(0);
  useEffect(() => {
    if (!quickCreateRequest || quickCreateRequest.token === 0) return;
    if (quickCreateRequest.token === handledQuick.current) return;
    handledQuick.current = quickCreateRequest.token;
    setTxModal({ tx: null, type: quickCreateRequest.type });
    onQuickHandled();
  }, [quickCreateRequest, onQuickHandled]);

  const monthData = data && data.month === monthKey ? data : null;
  const categoriesList = categories ?? [];
  const summaries = monthData?.summary_by_currency ?? [];
  const activeCurrency = summaries.some((item) => item.currency === currency)
    ? currency
    : summaries[0]?.currency ?? currency;
  const summary =
    summaries.find((item) => item.currency === activeCurrency) ??
    emptySummary(activeCurrency);
  const health = computeMonthHealth(summary);

  const categoryColors = useMemo(() => {
    const map = new Map<string, string>();
    for (const category of categoriesList) map.set(category.id, category.color);
    return map;
  }, [categoriesList]);

  const monthTransactions = useMemo(
    () =>
      (monthData?.transactions ?? []).filter(
        (tx) => currencyCode(tx.currency) === activeCurrency
      ),
    [monthData, activeCurrency]
  );

  const filteredTransactions = useMemo(() => {
    const term = txQuery.trim().toLowerCase();
    return monthTransactions.filter((tx) => {
      if (txFilter !== "all" && tx.type !== txFilter) return false;
      if (!term) return true;
      return (
        tx.category_name.toLowerCase().includes(term) ||
        (tx.note ?? "").toLowerCase().includes(term)
      );
    });
  }, [monthTransactions, txFilter, txQuery]);

  const dayGroups = useMemo(
    () => groupTransactionsByDate(filteredTransactions),
    [filteredTransactions]
  );

  const visibleCategories = useMemo(
    () => categoriesList.filter((category) => category.type === categoryType),
    [categoriesList, categoryType]
  );

  const txCounts = useMemo(
    () => ({
      all: monthTransactions.length,
      income: monthTransactions.filter((tx) => tx.type === "income").length,
      expense: monthTransactions.filter((tx) => tx.type === "expense").length,
    }),
    [monthTransactions]
  );

  const categoryTotals = useMemo(() => {
    const rows =
      categoryType === "expense"
        ? summary.expense_by_category
        : summary.income_by_category;
    const map = new Map<string, { total: number; count: number }>();
    for (const row of rows) {
      map.set(row.category_id ?? row.category_name, {
        total: row.total,
        count: row.count,
      });
    }
    return map;
  }, [summary, categoryType]);

  const donutSegments = useMemo(
    () => buildDonutSegments(summary.expense_by_category, summary.expense_total),
    [summary]
  );

  function reload() {
    setReloadToken((token) => token + 1);
  }

  async function removeConfirmed() {
    if (!confirm) return;
    const { kind, id } = confirm;
    try {
      if (kind === "transaction") {
        await api.deleteFinanceTransaction(id);
        toast.success("Movimiento eliminado");
      } else {
        await api.deleteFinanceCategory(id);
        toast.success("Categoría eliminada");
      }
      setConfirm(null);
      reload();
      onDataChange();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo eliminar el registro"
      );
    }
  }

  function afterTransactionChange() {
    reload();
    onDataChange();
  }

  function afterCategoryChange() {
    reload();
    onDataChange();
  }

  function openQuick(type: FinanceTransactionType) {
    setTxModal({ tx: null, type });
  }

  const currencyPills =
    summaries.length > 1 ? (
      <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1">
        {summaries.map((item) => (
          <button
            key={item.currency}
            type="button"
            onClick={() => setCurrency(item.currency)}
            aria-pressed={item.currency === activeCurrency}
            className={cx(
              "shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition",
              item.currency === activeCurrency
                ? "bg-stone-800 text-white shadow-sm dark:bg-[#F5F2ED] dark:text-[#211F1C]"
                : "bg-stone-100 text-stone-500 hover:bg-stone-200/80 dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.1]"
            )}
          >
            {item.currency}
          </button>
        ))}
      </div>
    ) : null;

  return (
    <PrivacyCtx.Provider value={privacyMode}>
      <div className="space-y-4">
        {error && <ErrorBanner message={error} onRetry={reload} />}

        {view === "summary" && (
          <>
            {currencyPills}

            {!monthData ? (
              <div className="space-y-3">
                <SkeletonCard className="h-72" />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,60%)_minmax(0,40%)]">
                {/* ---------- Tarjeta principal ---------- */}
                <section
                  className={cx(
                    cardCls,
                    "relative overflow-hidden p-4 sm:p-5"
                  )}
                >
                  <div
                    aria-hidden="true"
                    className={cx(
                      "pointer-events-none absolute -left-24 -top-28 h-64 w-64 rounded-full blur-3xl",
                      summary.balance < 0
                        ? "bg-rose-400/[0.12] dark:bg-rose-500/15"
                        : "bg-emerald-400/[0.12] dark:bg-emerald-500/15"
                    )}
                  />

                  <div className="relative flex items-start justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-stone-400 dark:text-stone-500">
                      Balance del mes · {activeCurrency}
                    </p>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-stone-100/90 px-2 py-1 text-[10px] font-semibold text-stone-500 ring-1 ring-inset ring-stone-200/70 dark:bg-white/[0.06] dark:text-stone-300 dark:ring-white/[0.08]">
                      <CalendarClock className="h-3 w-3" />
                      Mes a mes · sin arrastre
                    </span>
                  </div>

                  <div className="relative mt-2 flex flex-wrap items-end gap-2">
                    <Money
                      amount={summary.balance}
                      currency={activeCurrency}
                      sign
                      className={cx(
                        "text-[34px] font-bold leading-none tracking-[-0.035em] sm:text-[40px]",
                        summary.balance < 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      )}
                    />
                    <span
                      className={cx(
                        "mb-1 inline-flex shrink-0 items-center rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset",
                        summary.balance < 0
                          ? "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25"
                          : "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25"
                      )}
                    >
                      <Blur>{health.badgeText}</Blur>
                    </span>
                  </div>

                  <div className="relative mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
                    <DonutRing
                      segments={donutSegments}
                      label="Gastos"
                      amount={summary.expense_total}
                      currency={activeCurrency}
                    />

                    <div className="min-w-0 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-2.5 py-2 dark:border-emerald-400/20 dark:bg-emerald-500/10">
                          <p className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-emerald-700 dark:text-emerald-300">
                            <ArrowUpRight className="h-3 w-3" />
                            Ingresos
                          </p>
                          <Money
                            amount={summary.income_total}
                            currency={activeCurrency}
                            className="mt-0.5 block truncate text-[15px] font-bold text-emerald-700 dark:text-emerald-300"
                          />
                        </div>
                        <div className="rounded-xl border border-rose-200/70 bg-rose-50/60 px-2.5 py-2 dark:border-rose-400/20 dark:bg-rose-500/10">
                          <p className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-rose-700 dark:text-rose-300">
                            <TrendingDown className="h-3 w-3" />
                            Gastos
                          </p>
                          <Money
                            amount={summary.expense_total}
                            currency={activeCurrency}
                            className="mt-0.5 block truncate text-[15px] font-bold text-rose-700 dark:text-rose-300"
                          />
                        </div>
                      </div>

                      {summary.expense_by_category.length === 0 ? (
                        <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-[11.5px] leading-5 text-stone-500 dark:bg-white/[0.04] dark:text-stone-400">
                          Aún no hay gastos este mes. Registra el primero y aquí
                          verás el desglose por categoría.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {summary.expense_by_category
                            .slice(0, 4)
                            .map((row, index) => (
                              <li key={row.category_id ?? row.category_name}>
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="min-w-0 truncate font-semibold text-stone-600 dark:text-stone-300">
                                    {row.category_name}
                                  </span>
                                  <span className="flex shrink-0 items-baseline gap-1.5">
                                    <Money
                                      amount={row.total}
                                      currency={activeCurrency}
                                      className="font-semibold text-stone-700 dark:text-stone-200"
                                    />
                                    <span className="w-7 text-right text-[10px] font-semibold text-stone-400 dark:text-stone-500">
                                      {Math.round(row.pct)}%
                                    </span>
                                  </span>
                                </div>
                                <div className="mt-1 h-1 overflow-hidden rounded-full bg-stone-100 dark:bg-white/[0.07]">
                                  <div
                                    className="h-full rounded-full transition-all duration-500 motion-reduce:transition-none"
                                    style={{
                                      width: `${Math.max(row.pct, 3)}%`,
                                      backgroundColor:
                                        donutSegments[index]?.color ?? "#a8a29e",
                                    }}
                                  />
                                </div>
                              </li>
                            ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="relative mt-4 grid grid-cols-2 gap-2 border-t border-stone-100 pt-3.5 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => openQuick("expense")}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200/80 bg-rose-50/70 px-2 py-2.5 text-[12px] font-bold text-rose-700 transition hover:bg-rose-100/80 active:scale-[0.99] dark:border-rose-400/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/15"
                    >
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-rose-500 text-white dark:bg-rose-400 dark:text-rose-950">
                        <TrendingDown className="h-3 w-3" />
                      </span>
                      Registrar gasto
                    </button>
                    <button
                      type="button"
                      onClick={() => openQuick("income")}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-2 py-2.5 text-[12px] font-bold text-emerald-700 transition hover:bg-emerald-100/80 active:scale-[0.99] dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
                    >
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-500 text-white dark:bg-emerald-400 dark:text-emerald-950">
                        <TrendingUp className="h-3 w-3" />
                      </span>
                      Registrar ingreso
                    </button>
                  </div>
                </section>

                {/* ---------- Mini-widgets conectados ---------- */}
                <div className="grid grid-cols-1 gap-3">
                  <NextChargeWidget
                    subscriptions={subscriptions}
                    onOpen={() => onNavigateTab("subscriptions")}
                  />
                  <GoalsWidget
                    goals={goals}
                    onOpen={() => onNavigateTab("goals")}
                  />
                  <DebtsWidget
                    debts={debts}
                    onOpen={() => onNavigateTab("debts")}
                  />
                </div>
              </div>
            )}
          </>
        )}

        {view === "transactions" && (
          <>
            {currencyPills}

            {!monthData ? (
              <div className="space-y-3">
                <SkeletonCard className="h-16" />
                <SkeletonCard className="h-20" />
                <SkeletonCard className="h-40" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div
                    className={cx(
                      cardCls,
                      "flex items-center justify-between gap-2 border-emerald-200/70 px-3 py-2.5 dark:border-emerald-400/20"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-emerald-700 dark:text-emerald-300">
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Ingresos
                        <span className="hidden sm:inline"> del mes</span>
                      </span>
                    </span>
                    <Money
                      amount={summary.income_total}
                      currency={activeCurrency}
                      className="shrink-0 text-[13px] font-bold text-emerald-700 dark:text-emerald-300"
                    />
                  </div>
                  <div
                    className={cx(
                      cardCls,
                      "flex items-center justify-between gap-2 border-rose-200/70 px-3 py-2.5 dark:border-rose-400/20"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-rose-700 dark:text-rose-300">
                      <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Gastos
                        <span className="hidden sm:inline"> del mes</span>
                      </span>
                    </span>
                    <Money
                      amount={summary.expense_total}
                      currency={activeCurrency}
                      className="shrink-0 text-[13px] font-bold text-rose-700 dark:text-rose-300"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                    <input
                      type="search"
                      value={txQuery}
                      onChange={(event) => setTxQuery(event.target.value)}
                      placeholder="Buscar por concepto, nota o categoría…"
                      aria-label="Buscar movimientos"
                      className={cx(inputCls, "pl-9 pr-9")}
                    />
                    {txQuery && (
                      <button
                        type="button"
                        onClick={() => setTxQuery("")}
                        aria-label="Limpiar búsqueda"
                        title="Limpiar búsqueda"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1">
                    {TX_FILTERS.map((filter) => (
                      <button
                        key={filter.key}
                        type="button"
                        onClick={() => setTxFilter(filter.key)}
                        aria-pressed={txFilter === filter.key}
                        className={cx(
                          "shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition",
                          txFilter === filter.key
                            ? "bg-stone-800 text-white shadow-sm dark:bg-[#F5F2ED] dark:text-[#211F1C]"
                            : "bg-stone-100 text-stone-500 hover:bg-stone-200/80 dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.1]"
                        )}
                      >
                        {filter.label}
                        <span
                          className={cx(
                            "ml-1.5 tabular-nums",
                            txFilter === filter.key
                              ? "text-white/70 dark:text-[#211F1C]/60"
                              : "text-stone-400 dark:text-stone-500"
                          )}
                        >
                          {txCounts[filter.key]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {monthTransactions.length === 0 ? (
                  <EmptyState
                    icon={Wallet}
                    title="Sin movimientos en este mes"
                    description="Cada mes empieza desde cero. Registra tu primer ingreso o gasto del mes."
                    action={
                      <button
                        type="button"
                        onClick={() => openQuick("expense")}
                        className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Registrar movimiento
                      </button>
                    }
                  />
                ) : dayGroups.length === 0 ? (
                  <EmptyState
                    icon={Search}
                    title="Sin movimientos con estos filtros"
                    description="Prueba con otro tipo o cambia la búsqueda."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {dayGroups.map((group) => (
                      <section
                        key={group.date}
                        className={cx(cardCls, "overflow-hidden")}
                      >
                        <header className="flex items-center justify-between gap-2 border-b border-stone-100 px-3 py-2 dark:border-white/[0.07] sm:px-4">
                          <p className="min-w-0 truncate text-[11px] font-bold text-stone-600 dark:text-stone-300">
                            {group.label}
                          </p>
                          <span
                            className={cx(
                              "shrink-0 text-[11px] font-bold",
                              group.net < 0
                                ? "text-rose-600 dark:text-rose-400"
                                : group.net > 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-stone-400 dark:text-stone-500"
                            )}
                          >
                            <Blur>
                              {signedMoney(group.net, group.currency)}
                            </Blur>
                          </span>
                        </header>
                        <ul className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                          {group.items.map((tx) => (
                            <TransactionRow
                              key={tx.id}
                              tx={tx}
                              color={categoryColors.get(tx.category_id ?? "")}
                              onEdit={() => setTxModal({ tx, type: tx.type })}
                              onDelete={() =>
                                setConfirm({
                                  kind: "transaction",
                                  id: tx.id,
                                  title: `${tx.category_name} · ${formatMoney(
                                    tx.amount,
                                    tx.currency
                                  )}`,
                                })
                              }
                            />
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {view === "categories" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex rounded-2xl bg-stone-100/80 p-1 dark:bg-white/[0.06]">
                {FINANCE_TRANSACTION_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setCategoryType(type)}
                    aria-pressed={categoryType === type}
                    className={cx(
                      "rounded-xl px-4 py-1.5 text-[12px] font-semibold transition",
                      categoryType === type
                        ? "bg-white text-stone-900 shadow-sm dark:bg-[#2A2723] dark:text-[#F5F2ED]"
                        : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                    )}
                  >
                    {type === "expense" ? "Gastos" : "Ingresos"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setCatModal({ category: null })}
                className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
              >
                <Plus className="h-3.5 w-3.5" />
                Nueva categoría
              </button>
            </div>

            <p className="text-[11.5px] leading-5 text-stone-500 dark:text-stone-400">
              Cada tarjeta muestra tu total acumulado este mes en esa categoría.
              Borrar una categoría no borra sus movimientos.
            </p>

            {categories === null ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                <SkeletonCard className="h-28" />
                <SkeletonCard className="h-28" />
                <SkeletonCard className="h-28" />
                <SkeletonCard className="h-28" />
              </div>
            ) : visibleCategories.length === 0 ? (
              <EmptyState
                icon={Tag}
                title={
                  categoryType === "expense"
                    ? "Sin categorías de gasto"
                    : "Sin categorías de ingreso"
                }
                description="Crea una categoría para clasificar tus movimientos del mes."
                action={
                  <button
                    type="button"
                    onClick={() => setCatModal({ category: null })}
                    className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nueva categoría
                  </button>
                }
              />
            ) : (
              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleCategories.map((category) => {
                  const style = getFinanceColorStyle(category.color);
                  const totals = categoryTotals.get(category.id);
                  return (
                    <li
                      key={category.id}
                      className={cx(
                        cardCls,
                        "group flex flex-col p-3 transition hover:border-stone-300/90 hover:shadow-md dark:hover:border-white/[0.15]"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={cx(
                            "grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1 ring-inset",
                            style.badge
                          )}
                        >
                          <FinanceIcon name={category.icon} className="h-4 w-4" />
                        </span>
                        <span className="shrink-0 text-[10px] font-semibold tabular-nums text-stone-400 dark:text-stone-500">
                          {totals?.count ?? 0} movs
                        </span>
                      </div>
                      <p className="mt-2.5 truncate text-[13px] font-bold text-stone-800 dark:text-stone-100">
                        {category.name}
                      </p>
                      <p
                        className={cx(
                          "mt-0.5 truncate text-[11.5px] font-semibold",
                          (totals?.total ?? 0) > 0
                            ? categoryType === "income"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                            : "text-stone-400 dark:text-stone-500"
                        )}
                      >
                        <Blur>
                          {formatMoney(totals?.total ?? 0, activeCurrency)} este
                          mes
                        </Blur>
                      </p>
                      <div className="mt-1.5 h-5">
                        <div className="flex h-full items-center justify-end gap-0.5 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => setCatModal({ category })}
                            aria-label={`Editar ${category.name}`}
                            title="Editar categoría"
                            className={ICON_BTN}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirm({
                                kind: "category",
                                id: category.id,
                                title: category.name,
                              })
                            }
                            aria-label={`Eliminar ${category.name}`}
                            title="Eliminar categoría"
                            className={cx(
                              ICON_BTN,
                              "hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                            )}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {txModal && (
          <TransactionModal
            transaction={txModal.tx}
            initialType={txModal.type}
            monthKey={monthKey}
            categories={categoriesList}
            onClose={() => setTxModal(null)}
            onSaved={afterTransactionChange}
          />
        )}

        {catModal && (
          <CategoryModal
            category={catModal.category}
            defaultType={categoryType}
            onClose={() => setCatModal(null)}
            onSaved={afterCategoryChange}
          />
        )}

        {confirm && (
          <ConfirmDialog
            title={
              confirm.kind === "transaction"
                ? "Eliminar movimiento"
                : "Eliminar categoría"
            }
            confirmLabel="Eliminar"
            description={
              confirm.kind === "transaction" ? (
                <>
                  Vas a eliminar <strong>{confirm.title}</strong>. Esta acción no
                  se puede deshacer.
                </>
              ) : (
                <>
                  Vas a eliminar la categoría <strong>{confirm.title}</strong>.
                  Sus movimientos se conservan, pero quedarán sin categoría.
                </>
              )
            }
            onClose={() => setConfirm(null)}
            onConfirm={removeConfirmed}
          />
        )}
      </div>
    </PrivacyCtx.Provider>
  );
}

/* ---------- Donut de gastos ---------- */

function DonutRing({
  segments,
  label,
  amount,
  currency,
}: {
  segments: ReturnType<typeof buildDonutSegments>;
  label: string;
  amount: number;
  currency: string;
}) {
  const privacy = useContext(PrivacyCtx);
  return (
    <div className="relative mx-auto h-[8.75rem] w-[8.75rem] shrink-0 sm:mx-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="13"
          className="stroke-stone-100 dark:stroke-white/[0.07]"
        />
        {segments.map((segment) => (
          <circle
            key={segment.key}
            cx="50"
            cy="50"
            r="42"
            fill="none"
            stroke={segment.color}
            strokeWidth="13"
            strokeDasharray={segment.dashArray}
            strokeDashoffset={segment.dashOffset}
          >
            <title>{`${segment.label} · ${segment.pct}%`}</title>
          </circle>
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center">
        <div className="min-w-0">
          <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
            {label}
          </p>
          <p
            className={cx(
              "mt-0.5 truncate text-[13px] font-bold text-stone-800 dark:text-stone-100",
              privacy && PRIVACY_BLUR_CLS
            )}
          >
            {formatMoney(amount, currency)}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ---------- Mini-widgets del resumen ---------- */

function WidgetShell({
  icon: Icon,
  title,
  linkLabel,
  onOpen,
  children,
}: {
  icon: typeof Wallet;
  title: string;
  linkLabel: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <section className={cx(cardCls, "p-3.5")}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{title}</span>
        </p>
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-1 py-0.5 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-700 dark:text-indigo-300 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
        >
          {linkLabel}
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function NextChargeWidget({
  subscriptions,
  onOpen,
}: {
  subscriptions: Subscription[] | null;
  onOpen: () => void;
}) {
  const next = useMemo(() => {
    const list = (subscriptions ?? [])
      .filter((sub) => sub.status === "active")
      .map((sub) => ({ sub, days: daysUntilDate(sub.next_billing_date) }))
      .filter(
        (item): item is { sub: Subscription; days: number } =>
          item.days !== null
      )
      .sort((a, b) => a.days - b.days);
    return list[0] ?? null;
  }, [subscriptions]);

  const brand = next ? getSubscriptionBrand(next.sub.name) : null;

  return (
    <WidgetShell
      icon={CreditCard}
      title="Próximo cobro"
      linkLabel="Suscripciones"
      onOpen={onOpen}
    >
      {next && brand ? (
        <div className="flex items-center gap-2.5">
          <span
            className={cx(
              "grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[14px] font-bold ring-1 ring-inset",
              brand.bgCls,
              brand.textCls,
              brand.ringCls
            )}
          >
            {brand.monogram}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold text-stone-800 dark:text-stone-100">
              {next.sub.name}
            </p>
            <p className="truncate text-[10.5px] text-stone-500 dark:text-stone-400">
              {dueText(next.days)}
              {next.sub.payment_method ? ` · ${next.sub.payment_method}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <Money
              amount={next.sub.amount}
              currency={next.sub.currency}
              className="block text-[13px] font-bold text-stone-800 dark:text-stone-100"
            />
          </div>
        </div>
      ) : (
        <p className="text-[11.5px] leading-5 text-stone-500 dark:text-stone-400">
          Sin cobros programados. Añade una suscripción para anticiparte.
        </p>
      )}
    </WidgetShell>
  );
}

function GoalsWidget({
  goals,
  onOpen,
}: {
  goals: SavingsGoal[] | null;
  onOpen: () => void;
}) {
  const active = useMemo(
    () => (goals ?? []).filter((goal) => goal.status === "active"),
    [goals]
  );
  const currency = active[0]?.currency ?? DEFAULT_CURRENCY;
  const sameCurrency = active.filter(
    (goal) => currencyCode(goal.currency) === currencyCode(currency)
  );
  const saved = sameCurrency.reduce((sum, goal) => sum + goal.current_amount, 0);
  const target = sameCurrency.reduce((sum, goal) => sum + goal.target_amount, 0);
  const pct = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;

  return (
    <WidgetShell
      icon={PiggyBank}
      title="Alcancías de ahorro"
      linkLabel="Ver bóvedas"
      onOpen={onOpen}
    >
      {sameCurrency.length === 0 ? (
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 text-[11.5px] leading-5 text-stone-500 dark:text-stone-400">
            Sin bóvedas activas aún. Activa una plantilla en 1 clic.
          </p>
          <button
            type="button"
            onClick={onOpen}
            className="shrink-0 rounded-lg px-1 py-0.5 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
          >
            Crear
          </button>
        </div>
      ) : (
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <Money
              amount={saved}
              currency={currency}
              className="text-[15px] font-bold text-stone-800 dark:text-stone-100"
            />
            <span className="shrink-0 text-[10.5px] font-semibold text-stone-400 dark:text-stone-500">
              de <Blur>{formatMoney(target, currency)}</Blur>
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-white/[0.07]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500 motion-reduce:transition-none dark:from-indigo-400 dark:to-violet-400"
              style={{ width: `${Math.max(pct, 2)}%` }}
            />
          </div>
          <p className="mt-1 text-[10.5px] text-stone-500 dark:text-stone-400">
            {pct}% · {sameCurrency.length}{" "}
            {sameCurrency.length === 1 ? "bóveda activa" : "bóvedas activas"}
          </p>
        </div>
      )}
    </WidgetShell>
  );
}

function DebtsWidget({
  debts,
  onOpen,
}: {
  debts: Debt[] | null;
  onOpen: () => void;
}) {
  const open = useMemo(
    () => (debts ?? []).filter((debt) => debt.status === "open"),
    [debts]
  );
  const summaries = useMemo(() => summarizeDebtsByCurrency(open), [open]);
  const summary = summaries[0] ?? null;
  const people = useMemo(() => {
    const seen = new Map<string, Debt["contact"]>();
    for (const debt of open) {
      const contact = debt.contact;
      if (!contact || seen.has(contact.id)) continue;
      seen.set(contact.id, contact);
    }
    return Array.from(seen.values()).slice(0, 3);
  }, [open]);

  return (
    <WidgetShell
      icon={Users}
      title="Deudas entre personas"
      linkLabel="Billetera"
      onOpen={onOpen}
    >
      {open.length === 0 ? (
        <p className="text-[11.5px] leading-5 text-stone-500 dark:text-stone-400">
          Todo en paz. Nadie te debe y no debes nada.
        </p>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 -space-x-2">
              {people.map((contact) =>
                contact ? (
                  <Avatar
                    key={contact.id}
                    name={contact.name}
                    avatar={contact.avatar}
                    circle={contact.circle}
                    size="xs"
                    className="ring-2 ring-white dark:ring-[#25221E]"
                  />
                ) : null
              )}
            </div>
            <span className="min-w-0 truncate text-[11.5px] font-semibold text-stone-600 dark:text-stone-300">
              {open.length} {open.length === 1 ? "pendiente" : "pendientes"}
            </span>
          </div>
          {summary && (
            <Money
              amount={summary.net}
              currency={summary.currency}
              sign
              className={cx(
                "shrink-0 text-[13px] font-bold",
                summary.net < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400"
              )}
            />
          )}
        </div>
      )}
    </WidgetShell>
  );
}

/* ---------- Fila de movimiento ---------- */

function TransactionRow({
  tx,
  color,
  onEdit,
  onDelete,
}: {
  tx: FinanceTransaction;
  color: string | undefined;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const style = getFinanceColorStyle(color);
  const income = tx.type === "income";
  const title = tx.note?.trim() || tx.category_name;

  return (
    <li className="group flex items-start gap-2.5 px-3 py-2.5 sm:px-4">
      <span
        className={cx(
          "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1 ring-inset",
          style.badge
        )}
      >
        <FinanceIcon name={tx.category_icon} className="h-4 w-4" />
      </span>

      <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-stone-800 dark:text-stone-100">
            {title}
          </p>
          {tx.note?.trim() && (
            <span
              className={cx(
                "mt-0.5 inline-flex max-w-full items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                style.badge
              )}
            >
              <span className="truncate">{tx.category_name}</span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span
            className={cx(
              "text-[13px] font-bold",
              income
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            )}
          >
            <Blur>
              {`${income ? "+" : "−"}${formatMoney(tx.amount, tx.currency)}`}
            </Blur>
          </span>
          <div className="flex items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Editar movimiento de ${tx.category_name}`}
              title="Editar movimiento"
              className={ICON_BTN}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Eliminar movimiento de ${tx.category_name}`}
              title="Eliminar movimiento"
              className={cx(
                ICON_BTN,
                "hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
              )}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

/* ---------- Modal de movimiento ---------- */

function TransactionModal({
  transaction,
  initialType,
  monthKey,
  categories,
  onClose,
  onSaved,
}: {
  transaction: FinanceTransaction | null;
  initialType: FinanceTransactionType;
  monthKey: string;
  categories: FinanceCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<FinanceTransactionType>(
    transaction?.type ?? initialType
  );
  const [amount, setAmount] = useState(
    transaction ? String(transaction.amount) : ""
  );
  const [currency, setCurrency] = useState(currencyCode(transaction?.currency));
  const [categoryId, setCategoryId] = useState(transaction?.category_id ?? "");
  const [date, setDate] = useState(
    transaction?.date ?? defaultDateForMonth(monthKey)
  );
  const [note, setNote] = useState(transaction?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options = useMemo(
    () => categories.filter((category) => category.type === type),
    [categories, type]
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const parsed = Number(amount.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Ingresa un monto mayor a 0");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("Elige una fecha válida");
      return;
    }

    const category =
      options.find((item) => item.id === categoryId) ?? options[0] ?? null;

    setSaving(true);
    setError(null);
    try {
      const payload = {
        type,
        amount: parsed,
        currency,
        category_id: category?.id ?? null,
        category_name:
          category?.name ?? (type === "income" ? "Otros ingresos" : "General"),
        category_icon: category?.icon ?? "tag",
        date,
        note: note.trim() ? note.trim() : null,
      };
      if (transaction) {
        await api.updateFinanceTransaction(transaction.id, payload);
        toast.success("Movimiento actualizado");
      } else {
        await api.createFinanceTransaction(payload);
        toast.success(
          type === "income" ? "Ingreso registrado" : "Gasto registrado"
        );
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar el movimiento"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={transaction ? "Editar movimiento" : "Nuevo movimiento"}
      subtitle="Se registra solo en este mes, sin arrastre."
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className={btnSecondary}
          >
            Cancelar
          </button>
          <button type="submit" disabled={saving} className={btnPrimary}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            {transaction ? "Guardar" : "Registrar"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <ErrorBanner message={error} />}

        <TypeToggle
          value={type}
          onChange={(next) => {
            setType(next);
            setCategoryId("");
          }}
        />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Monto">
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
              className={cx(inputCls, "tabular-nums")}
              autoFocus
            />
          </Field>
          <Field label="Moneda">
            <select
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className={inputCls}
            >
              {CURRENCIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div>
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Categoría de {type === "income" ? "ingreso" : "gasto"}
          </span>
          {options.length === 0 ? (
            <p className="rounded-xl bg-amber-50/80 px-3 py-2.5 text-[12px] leading-5 text-amber-800 ring-1 ring-inset ring-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/20">
              No hay categorías de {type === "income" ? "ingreso" : "gasto"}.
              Se guardará en{" "}
              {type === "income" ? "«Otros ingresos»" : "«General»"}. Puedes
              crear categorías en la pestaña Categorías.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {options.map((category) => {
                const style = getFinanceColorStyle(category.color);
                const selected = category.id === categoryId;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setCategoryId(category.id)}
                    aria-pressed={selected}
                    title={category.name}
                    className={cx(
                      "flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-1.5 py-2.5 text-center transition active:scale-[0.98]",
                      selected
                        ? "border-stone-300 bg-stone-50 ring-2 ring-stone-200/80 dark:border-white/[0.16] dark:bg-white/[0.06] dark:ring-white/[0.12]"
                        : "border-stone-200 bg-white hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723] dark:hover:bg-[#34302B]"
                    )}
                  >
                    <span
                      className={cx(
                        "grid h-8 w-8 place-items-center rounded-xl ring-1 ring-inset",
                        style.badge
                      )}
                    >
                      <FinanceIcon name={category.icon} className="h-4 w-4" />
                    </span>
                    <span className="w-full truncate text-[10px] font-semibold text-stone-600 dark:text-stone-300">
                      {category.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha">
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Nota (opcional)" className="min-w-0">
            <input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={400}
              placeholder="Ej. cena del viernes"
              className={inputCls}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Modal de categoría ---------- */

function CategoryModal({
  category,
  defaultType,
  onClose,
  onSaved,
}: {
  category: FinanceCategory | null;
  defaultType: FinanceTransactionType;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(category?.name ?? "");
  const [type, setType] = useState<FinanceTransactionType>(
    category?.type ?? defaultType
  );
  const [icon, setIcon] = useState(
    category?.icon ?? (defaultType === "income" ? "wallet" : "tag")
  );
  const [color, setColor] = useState(
    category?.color ?? (defaultType === "income" ? "emerald" : "stone")
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Ponle un nombre a la categoría");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (category) {
        await api.updateFinanceCategory(category.id, {
          name: trimmed,
          icon,
          color,
        });
        toast.success("Categoría actualizada");
      } else {
        await api.createFinanceCategory({
          name: trimmed,
          type,
          icon,
          color,
        });
        toast.success("Categoría creada");
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la categoría"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={category ? "Editar categoría" : "Nueva categoría"}
      subtitle="Un nombre claro y un ícono te ayudan a registrar rápido."
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className={btnSecondary}
          >
            Cancelar
          </button>
          <button type="submit" disabled={saving} className={btnPrimary}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Coins className="h-4 w-4" />
            )}
            {category ? "Guardar" : "Crear"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <ErrorBanner message={error} />}

        <Field label="Nombre">
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            placeholder="Ej. Mercado, Comida, Salario…"
            className={inputCls}
            autoFocus
          />
        </Field>

        {!category && <TypeToggle value={type} onChange={setType} />}

        <div>
          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Ícono
          </span>
          <div className="grid grid-cols-6 gap-1.5">
            {CATEGORY_ICON_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setIcon(option.key)}
                aria-pressed={icon === option.key}
                aria-label={option.label}
                title={option.label}
                className={cx(
                  "grid aspect-square place-items-center rounded-xl border transition active:scale-95",
                  icon === option.key
                    ? "border-indigo-300 bg-indigo-50 text-indigo-600 ring-2 ring-indigo-100 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/20"
                    : "border-stone-200 bg-white text-stone-500 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                )}
              >
                <FinanceIcon name={option.key} className="h-4 w-4" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Color
          </span>
          <div className="flex flex-wrap gap-2">
            {FINANCE_COLOR_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setColor(option.key)}
                aria-pressed={color === option.key}
                aria-label={option.label}
                title={option.label}
                className={cx(
                  "grid h-8 w-8 place-items-center rounded-full transition active:scale-95",
                  option.swatch,
                  color === option.key
                    ? "ring-2 ring-stone-900 ring-offset-2 ring-offset-white dark:ring-[#F5F2ED] dark:ring-offset-[#211F1C]"
                    : "opacity-80 hover:opacity-100"
                )}
              >
                {color === option.key && (
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                )}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-stone-400 dark:text-stone-500">
            {getFinanceColorStyle(color).label}
          </p>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Toggle Gasto / Ingreso ---------- */

function TypeToggle({
  value,
  onChange,
}: {
  value: FinanceTransactionType;
  onChange: (next: FinanceTransactionType) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-2xl bg-stone-100/80 p-1 dark:bg-white/[0.06]">
      {FINANCE_TRANSACTION_TYPES.map((type) => {
        const active = type === value;
        const income = type === "income";
        return (
          <button
            key={type}
            type="button"
            onClick={() => onChange(type)}
            aria-pressed={active}
            className={cx(
              "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-bold transition",
              active
                ? cx(
                    "bg-white shadow-sm dark:bg-[#2A2723]",
                    income
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  )
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            {income ? (
              <TrendingUp className="h-3.5 w-3.5" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5" />
            )}
            {income ? "Ingreso" : "Gasto"}
          </button>
        );
      })}
    </div>
  );
}
