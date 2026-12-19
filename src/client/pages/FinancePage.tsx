import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  Contact,
  Debt,
  DebtDirection,
  DebtStatus,
  FinanceTransactionType,
  SavingsGoal,
  Subscription,
  SubscriptionCycle,
  SubscriptionStatus,
} from "../../shared/types";
import {
  SUBSCRIPTION_CYCLES,
  SUBSCRIPTION_STATUSES,
} from "../../shared/types";
import { api } from "../lib/api";
import {
  crmQueryClient,
  crmQueryKeys,
  invalidateCrmQueries,
} from "../lib/queryClient";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_CYCLE_META,
  SUBSCRIPTION_STATUS_META,
  currentMonthKey,
  daysUntilDate,
  formatMonthLabel,
  formatMoney,
  monthlyEquivalent,
  shiftMonthKey,
  summarizeDebtsByCurrency,
  summarizeSubscriptionsByCurrency,
} from "../lib/finance";
import {
  PRIVACY_BLUR_CLS,
  computeMonthHealth,
  getSubscriptionBrand,
  readPrivacyPref,
  savePrivacyPref,
} from "../lib/neobank";
import {
  getDebtPaidAmount,
  getDebtRemaining,
} from "../lib/debtWallet";
import { formatDateShort, todayISO } from "../lib/format";
import { btnPrimary, btnSecondary, cardCls, cx, inputCls } from "../lib/ui";
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  Field,
} from "../components/primitives";
import { ConfirmDialog, Modal } from "../components/Modal";
import { ContactPicker } from "../components/ContactPicker";
import { FinanceMonthlyView } from "../components/FinanceMonthlyView";
import { SavingsGoalsView } from "../components/SavingsGoalsView";
import { useToast } from "../lib/toast";

type Tab =
  | "summary"
  | "transactions"
  | "categories"
  | "goals"
  | "subscriptions"
  | "debts";

const FINANCE_TABS: { key: Tab; label: string }[] = [
  { key: "summary", label: "Resumen" },
  { key: "transactions", label: "Movimientos" },
  { key: "categories", label: "Categorías" },
  { key: "goals", label: "Alcancías" },
  { key: "subscriptions", label: "Suscripciones" },
  { key: "debts", label: "Deudas" },
];

const MONTHLY_TABS: Tab[] = ["summary", "transactions", "categories"];

type SubStatusFilter = SubscriptionStatus | "all";
type DebtStatusFilter = DebtStatus | "all";

const SUB_STATUS_FILTERS: { key: SubStatusFilter; label: string }[] = [
  { key: "active", label: "Activas" },
  { key: "paused", label: "Pausadas" },
  { key: "cancelled", label: "Canceladas" },
  { key: "all", label: "Todas" },
];

const DEBT_STATUS_FILTERS: { key: DebtStatusFilter; label: string }[] = [
  { key: "open", label: "Pendientes" },
  { key: "settled", label: "Saldadas" },
  { key: "all", label: "Todas" },
];

const ICON_BTN =
  "grid h-7 w-7 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

const NAV_BTN =
  "grid h-7 w-7 place-items-center rounded-xl text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:text-stone-400 dark:hover:bg-white/[0.08] dark:hover:text-stone-100";

/* ---------- Privacidad ---------- */

const PrivacyCtx = createContext(false);

function Blur({ children, className }: { children: ReactNode; className?: string }) {
  const privacy = useContext(PrivacyCtx);
  return (
    <span className={cx(className, privacy && PRIVACY_BLUR_CLS)}>{children}</span>
  );
}

function currencyCode(value: string | null | undefined): string {
  return (value || DEFAULT_CURRENCY).trim().toUpperCase();
}

function dueLabel(days: number | null): string {
  if (days === null) return "Sin fecha";
  if (days < 0) return `Venció hace ${Math.abs(days)} d`;
  if (days === 0) return "Cobra hoy";
  if (days === 1) return "Mañana";
  return `En ${days} días`;
}

function shortDue(days: number | null): string {
  if (days === null) return "Sin fecha";
  if (days < 0) return `Venció · ${Math.abs(days)}d`;
  if (days === 0) return "Hoy";
  return `En ${days}d`;
}

const DEBT_SKINS: Record<
  "owed_by_me" | "owed_to_me" | "settled",
  { background: string; label: string }
> = {
  owed_by_me: {
    background:
      "linear-gradient(135deg, #7E2334 0%, #61192A 55%, #3C0F1A 100%)",
    label: "Le debo",
  },
  owed_to_me: {
    background:
      "linear-gradient(135deg, #0F5F4A 0%, #0B4B3B 55%, #06302A 100%)",
    label: "Me debe",
  },
  settled: {
    background:
      "linear-gradient(135deg, #2B2926 0%, #211F1C 55%, #17150F 100%)",
    label: "Saldada",
  },
};

export function FinancePage({
  refreshKey,
  onOpenContact,
  onDataChange,
}: {
  refreshKey: number;
  onOpenContact: (id: string) => void;
  onDataChange: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("summary");
  const [monthKey, setMonthKey] = useState<string>(currentMonthKey);
  const [privacyMode, setPrivacyMode] = useState<boolean>(() =>
    readPrivacyPref()
  );
  const [subscriptions, setSubscriptions] = useState<Subscription[] | null>(
    () =>
      crmQueryClient.getQueryData<Subscription[]>(
        crmQueryKeys.subscriptions()
      ) ?? null
  );
  const [goals, setGoals] = useState<SavingsGoal[] | null>(
    () =>
      crmQueryClient.getQueryData<SavingsGoal[]>(
        crmQueryKeys.finance("goals")
      ) ?? null
  );
  const [debts, setDebts] = useState<Debt[] | null>(
    () => crmQueryClient.getQueryData<Debt[]>(crmQueryKeys.debts()) ?? null
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [quickRequest, setQuickRequest] = useState<{
    token: number;
    type: FinanceTransactionType;
  } | null>(null);

  const [subQuery, setSubQuery] = useState("");
  const [subStatus, setSubStatus] = useState<SubStatusFilter>("active");
  const [subCurrency, setSubCurrency] = useState<string | null>(null);
  const [debtQuery, setDebtQuery] = useState("");
  const [debtStatus, setDebtStatus] = useState<DebtStatusFilter>("open");
  const [debtCurrency, setDebtCurrency] = useState<string | null>(null);

  const [subModal, setSubModal] = useState<{ sub: Subscription | null } | null>(
    null
  );
  const [debtModal, setDebtModal] = useState<{ debt: Debt | null } | null>(null);
  const [confirm, setConfirm] = useState<
    { kind: "subscription" | "debt"; id: string; title: string } | null
  >(null);

  /* ---------- Carga con caché instantánea ---------- */

  const monthQuery = useQuery({
    queryKey: crmQueryKeys.finance(monthKey),
    queryFn: () => api.getFinanceMonth(monthKey),
  });
  const subscriptionsQuery = useQuery({
    queryKey: crmQueryKeys.subscriptions(),
    queryFn: async () => (await api.getSubscriptions()).subscriptions,
  });
  const goalsQuery = useQuery({
    queryKey: crmQueryKeys.finance("goals"),
    queryFn: async () => (await api.getSavingsGoals()).goals,
  });
  const debtsQuery = useQuery({
    queryKey: crmQueryKeys.debts(),
    queryFn: async () => (await api.getDebts()).debts,
  });

  const month = monthQuery.data ?? null;

  useEffect(() => {
    if (subscriptionsQuery.data) setSubscriptions(subscriptionsQuery.data);
  }, [subscriptionsQuery.data]);

  useEffect(() => {
    if (goalsQuery.data) setGoals(goalsQuery.data);
  }, [goalsQuery.data]);

  useEffect(() => {
    if (debtsQuery.data) setDebts(debtsQuery.data);
  }, [debtsQuery.data]);

  useEffect(() => {
    if (refreshKey === 0) return;
    void invalidateCrmQueries();
  }, [refreshKey]);

  const queryError =
    monthQuery.error ??
    subscriptionsQuery.error ??
    goalsQuery.error ??
    debtsQuery.error;
  const visibleError =
    queryError instanceof Error
      ? queryError.message
      : queryError
        ? "No se pudieron cargar las finanzas"
        : null;

  /* ---------- Derivados ---------- */

  const subList = subscriptions ?? [];
  const debtList = debts ?? [];
  const goalList = goals ?? [];

  const activeSubCount = subList.filter((sub) => sub.status === "active").length;
  const pausedSubCount = subList.filter((sub) => sub.status === "paused").length;
  const cancelledSubCount = subList.filter(
    (sub) => sub.status === "cancelled"
  ).length;
  const openDebtCount = debtList.filter((debt) => debt.status === "open").length;
  const settledDebtCount = debtList.length - openDebtCount;
  const activeGoalCount = goalList.filter((goal) => goal.status === "active").length;
  const monthTxCount = month?.month === monthKey ? month.transactions.length : 0;

  const primarySummary =
    month?.month === monthKey ? month.summary_by_currency[0] ?? null : null;
  const health = computeMonthHealth(primarySummary);

  const subSummary = useMemo(
    () => summarizeSubscriptionsByCurrency(subList),
    [subList]
  );
  const debtSummary = useMemo(
    () => summarizeDebtsByCurrency(debtList),
    [debtList]
  );
  const selectedSubSummary =
    subSummary.find((item) => item.currency === subCurrency) ??
    subSummary[0] ??
    null;
  const selectedDebtSummary =
    debtSummary.find((item) => item.currency === debtCurrency) ??
    debtSummary[0] ??
    null;

  const upcomingSubs = useMemo(() => {
    return subList
      .filter((sub) => sub.status === "active" && sub.next_billing_date)
      .map((sub) => ({ sub, days: daysUntilDate(sub.next_billing_date) }))
      .filter(
        (item): item is { sub: Subscription; days: number } =>
          item.days !== null
      )
      .sort((a, b) => a.days - b.days);
  }, [subList]);

  const nextBilling = upcomingSubs[0] ?? null;

  const filteredSubs = useMemo(() => {
    const term = subQuery.trim().toLowerCase();
    return subList
      .filter((sub) => subStatus === "all" || sub.status === subStatus)
      .filter((sub) => {
        if (!term) return true;
        return [sub.name, sub.category, sub.payment_method, sub.notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => {
        if (a.status !== b.status) {
          if (a.status === "active") return -1;
          if (b.status === "active") return 1;
        }
        const aDays = daysUntilDate(a.next_billing_date);
        const bDays = daysUntilDate(b.next_billing_date);
        if (aDays === null && bDays === null) return a.name.localeCompare(b.name);
        if (aDays === null) return 1;
        if (bDays === null) return -1;
        return aDays - bDays;
      });
  }, [subList, subStatus, subQuery]);

  const filteredDebts = useMemo(() => {
    const term = debtQuery.trim().toLowerCase();
    return debtList
      .filter((debt) => debtStatus === "all" || debt.status === debtStatus)
      .filter((debt) => {
        if (!term) return true;
        return [
          debt.concept,
          debt.notes,
          debt.contact?.name,
          debt.contact?.nickname,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === "open" ? -1 : 1;
        if (a.status === "open") {
          const aDue = a.due_date ?? "9999-12-31";
          const bDue = b.due_date ?? "9999-12-31";
          if (aDue !== bDue) return aDue.localeCompare(bDue);
        }
        return b.date.localeCompare(a.date);
      });
  }, [debtList, debtStatus, debtQuery]);

  const debtTotals = selectedDebtSummary;

  /* ---------- Acciones ---------- */

  function bumpData() {
    void invalidateCrmQueries();
    onDataChange();
  }

  function togglePrivacy() {
    setPrivacyMode((current) => {
      const next = !current;
      savePrivacyPref(next);
      return next;
    });
  }

  function registerMovement() {
    if (!MONTHLY_TABS.includes(tab)) setTab("summary");
    setQuickRequest((current) => ({
      token: (current?.token ?? 0) + 1,
      type: "expense",
    }));
  }

  useEffect(() => {
    const onQuickNew = (event: Event) => {
      const detail = (event as CustomEvent<{ section?: string }>).detail;
      if (detail?.section === "finanzas") registerMovement();
    };
    window.addEventListener("crm:quick-new", onQuickNew);
    return () => window.removeEventListener("crm:quick-new", onQuickNew);
    // registerMovement usa la pestaña activa para volver al resumen mensual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function toggleSubscription(sub: Subscription) {
    if (busyId) return;
    const next: SubscriptionStatus = sub.status === "active" ? "paused" : "active";
    setBusyId(sub.id);
    setSubscriptions((current) =>
      current
        ? current.map((item) =>
            item.id === sub.id ? { ...item, status: next } : item
          )
        : current
    );
    try {
      const result = await api.updateSubscription(sub.id, { status: next });
      setSubscriptions((current) =>
        current
          ? current.map((item) =>
              item.id === sub.id ? result.subscription : item
            )
          : current
      );
      toast.success(
        next === "active" ? "Suscripción reactivada" : "Suscripción pausada"
      );
      bumpData();
    } catch (err) {
      setSubscriptions((current) =>
        current
          ? current.map((item) => (item.id === sub.id ? sub : item))
          : current
      );
      toast.error(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar la suscripción"
      );
    } finally {
      setBusyId(null);
    }
  }

  async function paySubscription(sub: Subscription) {
    if (busyId) return;
    setBusyId(sub.id);
    try {
      const result = await api.paySubscription(sub.id);
      setSubscriptions((current) =>
        current
          ? current.map((item) =>
              item.id === sub.id ? result.subscription : item
            )
          : current
      );
      toast.success(
        `${sub.name} marcada como pagada · Próximo cobro: ${formatDateShort(
          result.next_billing_date
        )}`
      );
      bumpData();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "No se pudo marcar la suscripción como pagada"
      );
    } finally {
      setBusyId(null);
    }
  }

  function replaceDebt(next: Debt) {
    setDebts((current) =>
      current
        ? current.map((item) => (item.id === next.id ? next : item))
        : current
    );
  }

  async function quickPayDebt(debt: Debt) {
    if (busyId) return;
    const remaining = getDebtRemaining(debt);
    if (remaining <= 0) return;
    const amount = Math.min(10, remaining);
    setBusyId(debt.id);
    try {
      const result = await api.payDebt(debt.id, { amount });
      replaceDebt(result.debt);
      toast.success(
        result.settled
          ? "Deuda saldada por completo"
          : `Abono de ${formatMoney(amount, debt.currency)} registrado`
      );
      bumpData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo registrar el abono"
      );
    } finally {
      setBusyId(null);
    }
  }

  async function toggleDebt(debt: Debt) {
    if (busyId) return;
    const next: DebtStatus = debt.status === "open" ? "settled" : "open";
    const optimistic: Debt = {
      ...debt,
      status: next,
      settled_at: next === "settled" ? todayISO() : null,
    };
    setBusyId(debt.id);
    replaceDebt(optimistic);
    try {
      const result = await api.updateDebt(debt.id, { status: next });
      replaceDebt(result.debt);
      toast.success(
        next === "settled" ? "Deuda marcada como saldada" : "Deuda reabierta"
      );
      bumpData();
    } catch (err) {
      replaceDebt(debt);
      toast.error(
        err instanceof Error ? err.message : "No se pudo actualizar la deuda"
      );
    } finally {
      setBusyId(null);
    }
  }

  function upsertSubscription(sub: Subscription) {
    setSubscriptions((current) => {
      if (!current) return [sub];
      return current.some((item) => item.id === sub.id)
        ? current.map((item) => (item.id === sub.id ? sub : item))
        : [...current, sub];
    });
    setSubModal(null);
    bumpData();
  }

  function upsertDebt(debt: Debt) {
    setDebts((current) => {
      if (!current) return [debt];
      return current.some((item) => item.id === debt.id)
        ? current.map((item) => (item.id === debt.id ? debt : item))
        : [...current, debt];
    });
    setDebtModal(null);
    bumpData();
  }

  async function removeConfirmed() {
    if (!confirm) return;
    const { kind, id } = confirm;
    try {
      if (kind === "subscription") {
        await api.deleteSubscription(id);
        setSubscriptions((current) =>
          current ? current.filter((item) => item.id !== id) : current
        );
        toast.success("Suscripción eliminada");
      } else {
        await api.deleteDebt(id);
        setDebts((current) =>
          current ? current.filter((item) => item.id !== id) : current
        );
        toast.success("Deuda eliminada");
      }
      setConfirm(null);
      bumpData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo eliminar el registro"
      );
    }
  }

  /* ---------- Render ---------- */

  const tabCounts: Partial<Record<Tab, number>> = {
    transactions: monthTxCount,
    goals: activeGoalCount,
    subscriptions: activeSubCount,
    debts: openDebtCount,
  };

  return (
    <PrivacyCtx.Provider value={privacyMode}>
      <div className="space-y-4">
        <header className="space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
                  Finanzas
                </p>
                <span
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ring-1 ring-inset",
                    health.tone === "negative"
                      ? "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25"
                      : health.tone === "positive"
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25"
                        : "bg-stone-100 text-stone-500 ring-stone-200/80 dark:bg-white/[0.06] dark:text-stone-300 dark:ring-white/[0.08]"
                  )}
                  title="Termómetro de salud del mes"
                >
                  <span
                    className={cx(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      health.tone === "negative"
                        ? "bg-rose-500 dark:bg-rose-400"
                        : health.tone === "positive"
                          ? "bg-emerald-500 dark:bg-emerald-400"
                          : "bg-stone-400 dark:bg-stone-500"
                    )}
                  />
                  <Blur className="tabular-nums">{health.pillText}</Blur>
                </span>
              </div>
              <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.02em] text-stone-900 sm:text-[32px] dark:text-[#F5F2ED]">
                Tu Neobanco Personal
              </h1>
              <p className="mt-1 max-w-xl text-sm text-stone-500 dark:text-stone-400">
                Resumen del mes, movimientos, alcancías, suscripciones y deudas
                en un solo lugar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-0.5 rounded-2xl border border-stone-200/80 bg-white/90 p-1 shadow-sm dark:border-white/[0.08] dark:bg-[#211F1C]">
                <button
                  type="button"
                  onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                  aria-label="Mes anterior"
                  title="Mes anterior"
                  className={NAV_BTN}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMonthKey(currentMonthKey())}
                  title="Volver al mes actual"
                  className="min-w-[7.5rem] px-1 text-center text-[13px] font-bold leading-none text-stone-800 transition hover:text-indigo-600 dark:text-[#F5F2ED] dark:hover:text-indigo-300"
                >
                  {formatMonthLabel(monthKey)}
                </button>
                <button
                  type="button"
                  onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                  aria-label="Mes siguiente"
                  title="Mes siguiente"
                  className={NAV_BTN}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={togglePrivacy}
                aria-pressed={privacyMode}
                title={
                  privacyMode
                    ? "Mostrar montos"
                    : "Ocultar montos de todas las pestañas"
                }
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-2xl border px-2.5 py-2 text-[12px] font-semibold shadow-sm transition active:scale-[0.99]",
                  privacyMode
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                    : "border-stone-200/80 bg-white/90 text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-300 dark:hover:bg-[#2A2723]"
                )}
              >
                {privacyMode ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Privacidad</span>
              </button>

              <button
                type="button"
                onClick={registerMovement}
                className={cx(btnPrimary, "flex-1 sm:flex-none")}
              >
                <Plus className="h-4 w-4" />
                Registrar
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Secciones de finanzas"
            className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto border-b border-stone-200/80 px-1 dark:border-white/[0.08]"
          >
            {FINANCE_TABS.map((item) => (
              <TabButton
                key={item.key}
                active={tab === item.key}
                label={item.label}
                count={tabCounts[item.key]}
                onClick={() => setTab(item.key)}
              />
            ))}
          </div>
        </header>

        {visibleError && (
          <ErrorBanner
            message={visibleError}
            onRetry={() => {
              void monthQuery.refetch();
              void subscriptionsQuery.refetch();
              void goalsQuery.refetch();
              void debtsQuery.refetch();
            }}
          />
        )}

        {MONTHLY_TABS.includes(tab) && (
          <FinanceMonthlyView
            view={tab as "summary" | "transactions" | "categories"}
            monthKey={monthKey}
            privacyMode={privacyMode}
            refreshKey={refreshKey}
            onDataChange={bumpData}
            subscriptions={subscriptions}
            goals={goals}
            debts={debts}
            onNavigateTab={(next) => setTab(next)}
            quickCreateRequest={quickRequest}
            onQuickHandled={() => setQuickRequest(null)}
          />
        )}

        {tab === "goals" && (
          <SavingsGoalsView
            refreshKey={refreshKey}
            onDataChange={bumpData}
            privacyMode={privacyMode}
          />
        )}

        {tab === "subscriptions" && (
          <>
            <CurrencyPills
              currencies={subSummary.map((item) => item.currency)}
              value={selectedSubSummary?.currency ?? DEFAULT_CURRENCY}
              onChange={setSubCurrency}
            />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <KpiCard
                icon={Wallet}
                tone="emerald"
                label="Gasto mensual estimado"
                value={
                  selectedSubSummary
                    ? formatMoney(
                        selectedSubSummary.monthlyTotal,
                        selectedSubSummary.currency
                      )
                    : formatMoney(0, DEFAULT_CURRENCY)
                }
                hint={
                  selectedSubSummary
                    ? `${selectedSubSummary.activeCount} activas · al año ${formatMoney(
                        selectedSubSummary.yearlyTotal,
                        selectedSubSummary.currency
                      )}`
                    : "Sin suscripciones activas"
                }
              />
              <KpiCard
                icon={TrendingUp}
                tone="indigo"
                label="Proyección anual"
                value={
                  selectedSubSummary
                    ? formatMoney(
                        selectedSubSummary.yearlyTotal,
                        selectedSubSummary.currency
                      )
                    : formatMoney(0, DEFAULT_CURRENCY)
                }
                hint={
                  selectedSubSummary
                    ? `≈ ${formatMoney(
                        selectedSubSummary.yearlyTotal / 12,
                        selectedSubSummary.currency
                      )} por mes`
                    : "12 meses de suscripciones"
                }
              />
              <KpiCard
                icon={CalendarClock}
                tone={
                  nextBilling
                    ? nextBilling.days < 0
                      ? "rose"
                      : nextBilling.days <= 3
                        ? "amber"
                        : "indigo"
                    : "indigo"
                }
                label="Próximo cobro"
                protect={false}
                value={
                  nextBilling ? (
                    <span className="truncate">
                      {nextBilling.sub.name} · {shortDue(nextBilling.days)}
                    </span>
                  ) : (
                    "Sin cobros"
                  )
                }
                hint={
                  nextBilling ? (
                    <>
                      {dueLabel(nextBilling.days)} ·{" "}
                      <Blur>
                        {formatMoney(
                          nextBilling.sub.amount,
                          nextBilling.sub.currency
                        )}
                      </Blur>
                    </>
                  ) : (
                    "Añade una suscripción para anticiparte"
                  )
                }
              />
            </div>

            <section className={cx(cardCls, "p-3.5")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
                  <span aria-hidden="true">🗓️</span>
                  <span className="truncate">Radar de próximos cobros</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setSubModal({ sub: null })}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nueva suscripción
                </button>
              </div>

              {upcomingSubs.length === 0 ? (
                <p className="mt-2.5 text-[11.5px] leading-5 text-stone-500 dark:text-stone-400">
                  Sin cobros programados. Registra tus servicios recurrentes para
                  ver aquí el calendario del mes.
                </p>
              ) : (
                <div className="scrollbar-none -mx-1 mt-2.5 flex gap-2 overflow-x-auto px-1 pb-1">
                  {upcomingSubs.map(({ sub, days }) => {
                    const brand = getSubscriptionBrand(sub.name);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setSubModal({ sub })}
                        title={`Editar ${sub.name}`}
                        className={cx(
                          "flex w-[9.75rem] shrink-0 items-center gap-2 rounded-xl border p-2 text-left transition hover:border-stone-300 hover:shadow-sm active:scale-[0.99] dark:hover:border-white/[0.16]",
                          days <= 3
                            ? "border-amber-200/80 bg-amber-50/50 dark:border-amber-400/25 dark:bg-amber-500/10"
                            : "border-stone-200/80 bg-white dark:border-white/[0.07] dark:bg-[#2A2723]"
                        )}
                      >
                        <span
                          className={cx(
                            "grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[12px] font-bold ring-1 ring-inset",
                            brand.bgCls,
                            brand.textCls,
                            brand.ringCls
                          )}
                          aria-hidden="true"
                        >
                          {brand.monogram}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[11px] font-bold text-stone-800 dark:text-stone-100">
                            {sub.name}
                          </span>
                          <span className="block truncate text-[10px] font-semibold text-stone-500 dark:text-stone-400">
                            {shortDue(days)} ·{" "}
                            <Blur>{formatMoney(sub.amount, sub.currency)}</Blur>
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                <input
                  type="search"
                  value={subQuery}
                  onChange={(event) => setSubQuery(event.target.value)}
                  placeholder="Buscar suscripción, categoría o método…"
                  aria-label="Buscar suscripciones"
                  className={cx(inputCls, "pl-9 pr-9")}
                />
                {subQuery && (
                  <button
                    type="button"
                    onClick={() => setSubQuery("")}
                    aria-label="Limpiar búsqueda"
                    title="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1">
                {SUB_STATUS_FILTERS.map((filter) => (
                  <FilterPill
                    key={filter.key}
                    label={filter.label}
                    count={
                      filter.key === "all"
                        ? subList.length
                        : filter.key === "active"
                          ? activeSubCount
                          : filter.key === "paused"
                            ? pausedSubCount
                            : cancelledSubCount
                    }
                    active={subStatus === filter.key}
                    onClick={() => setSubStatus(filter.key)}
                  />
                ))}
              </div>
            </div>

            {subList.length === 0 ? (
              <EmptyState
                icon={CreditCard}
                title="Sin suscripciones todavía"
                description="Añade tus servicios recurrentes (streaming, nube, internet…) para ver cuánto gastas al mes."
                action={
                  <button
                    type="button"
                    onClick={() => setSubModal({ sub: null })}
                    className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nueva suscripción
                  </button>
                }
              />
            ) : filteredSubs.length === 0 ? (
              <EmptyState
                icon={Search}
                title="Sin suscripciones con estos filtros"
                description="Prueba con otro estado o cambia la búsqueda."
              />
            ) : (
              <ul className="grid gap-2.5 lg:grid-cols-2">
                {filteredSubs.map((sub) => (
                  <SubscriptionCard
                    key={sub.id}
                    sub={sub}
                    busy={busyId === sub.id}
                    onToggle={() => void toggleSubscription(sub)}
                    onPay={() => void paySubscription(sub)}
                    onEdit={() => setSubModal({ sub })}
                    onDelete={() =>
                      setConfirm({
                        kind: "subscription",
                        id: sub.id,
                        title: sub.name,
                      })
                    }
                  />
                ))}
              </ul>
            )}
          </>
        )}

        {tab === "debts" && (
          <>
            <CurrencyPills
              currencies={debtSummary.map((item) => item.currency)}
              value={debtTotals?.currency ?? DEFAULT_CURRENCY}
              onChange={setDebtCurrency}
            />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <KpiCard
                icon={TrendingUp}
                tone="emerald"
                label="Me deben"
                value={formatMoney(
                  debtTotals?.owedToMe ?? 0,
                  debtTotals?.currency ?? DEFAULT_CURRENCY
                )}
                hint={
                  debtTotals
                    ? `${debtTotals.openCount} ${
                        debtTotals.openCount === 1 ? "pendiente" : "pendientes"
                      } en ${debtTotals.currency}`
                    : `${openDebtCount} ${openDebtCount === 1 ? "pendiente" : "pendientes"}`
                }
              />
              <KpiCard
                icon={TrendingDown}
                tone="rose"
                label="Debo"
                value={formatMoney(
                  debtTotals?.owedByMe ?? 0,
                  debtTotals?.currency ?? DEFAULT_CURRENCY
                )}
                hint="Lo que tienes que devolver"
              />
              <KpiCard
                icon={Wallet}
                tone={
                  debtTotals && debtTotals.net < 0 ? "rose" : "emerald"
                }
                label="Balance neto"
                value={`${(debtTotals?.net ?? 0) < 0 ? "−" : "+"}${formatMoney(
                  Math.abs(debtTotals?.net ?? 0),
                  debtTotals?.currency ?? DEFAULT_CURRENCY
                )}`}
                hint={
                  (debtTotals?.net ?? 0) < 0
                    ? "Debes más de lo que te deben"
                    : "Te deben más de lo que debes"
                }
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1">
                {DEBT_STATUS_FILTERS.map((filter) => (
                  <FilterPill
                    key={filter.key}
                    label={filter.label}
                    count={
                      filter.key === "all"
                        ? debtList.length
                        : filter.key === "open"
                          ? openDebtCount
                          : settledDebtCount
                    }
                    active={debtStatus === filter.key}
                    onClick={() => setDebtStatus(filter.key)}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="hidden min-w-0 flex-1 text-[10.5px] text-stone-400 dark:text-stone-500 sm:block">
                  Tarjetas sincronizadas con la ficha de cada persona
                </p>
                <button
                  type="button"
                  onClick={() => setDebtModal({ debt: null })}
                  className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nueva deuda
                </button>
              </div>
            </div>

            {debtList.length > 0 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                <input
                  type="search"
                  value={debtQuery}
                  onChange={(event) => setDebtQuery(event.target.value)}
                  placeholder="Buscar por persona, concepto o nota…"
                  aria-label="Buscar deudas"
                  className={cx(inputCls, "pl-9 pr-9")}
                />
                {debtQuery && (
                  <button
                    type="button"
                    onClick={() => setDebtQuery("")}
                    aria-label="Limpiar búsqueda"
                    title="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {debtList.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Sin deudas registradas"
                description="Apunta quién te debe algo o a quién le debes dinero y ve el balance al instante."
                action={
                  <button
                    type="button"
                    onClick={() => setDebtModal({ debt: null })}
                    className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nueva deuda
                  </button>
                }
              />
            ) : filteredDebts.length === 0 ? (
              <EmptyState
                icon={Search}
                title="Sin deudas con estos filtros"
                description="Prueba con otro estado o cambia la búsqueda."
              />
            ) : (
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {filteredDebts.map((debt) => (
                  <DebtWalletCard
                    key={debt.id}
                    debt={debt}
                    busy={busyId === debt.id}
                    onOpenContact={onOpenContact}
                    onQuickPay={() => void quickPayDebt(debt)}
                    onToggle={() => void toggleDebt(debt)}
                    onEdit={() => setDebtModal({ debt })}
                    onDelete={() =>
                      setConfirm({
                        kind: "debt",
                        id: debt.id,
                        title: debt.concept,
                      })
                    }
                  />
                ))}
              </ul>
            )}

            <p className="text-[10.5px] text-stone-400 dark:text-stone-500 sm:hidden">
              Tarjetas sincronizadas con la ficha de cada persona
            </p>
          </>
        )}

        {subModal && (
          <SubscriptionModal
            subscription={subModal.sub}
            onClose={() => setSubModal(null)}
            onSaved={upsertSubscription}
          />
        )}

        {debtModal && (
          <DebtModal
            debt={debtModal.debt}
            onClose={() => setDebtModal(null)}
            onSaved={upsertDebt}
          />
        )}

        {confirm && (
          <ConfirmDialog
            title={
              confirm.kind === "subscription"
                ? "Eliminar suscripción"
                : "Eliminar deuda"
            }
            confirmLabel="Eliminar"
            description={
              <>
                Vas a eliminar <strong>{confirm.title}</strong>. Esta acción no
                se puede deshacer.
              </>
            }
            onClose={() => setConfirm(null)}
            onConfirm={removeConfirmed}
          />
        )}
      </div>
    </PrivacyCtx.Provider>
  );
}

/* ---------- Cabecera de pestañas ---------- */

function TabButton({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cx(
        "relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 pb-2.5 pt-1 text-[12.5px] font-semibold transition",
        active
          ? "text-indigo-600 dark:text-indigo-300"
          : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
      )}
    >
      {label}
      {count !== undefined && (
        <span
          className={cx(
            "rounded-full px-1.5 text-[10px] font-bold tabular-nums",
            active
              ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
              : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-300"
          )}
        >
          {count}
        </span>
      )}
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-x-1.5 -bottom-px h-[2px] rounded-full bg-indigo-500 dark:bg-indigo-400"
        />
      )}
    </button>
  );
}

/* ---------- Tarjeta KPI ---------- */

function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  protect = true,
}: {
  icon: typeof Wallet;
  label: string;
  value: ReactNode;
  hint: ReactNode;
  tone: "indigo" | "violet" | "emerald" | "amber" | "rose";
  protect?: boolean;
}) {
  const tones = {
    indigo: {
      icon: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
      ring: "ring-indigo-100 dark:ring-indigo-400/20",
      value: "text-indigo-600 dark:text-indigo-300",
    },
    violet: {
      icon: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
      ring: "ring-violet-100 dark:ring-violet-400/20",
      value: "text-violet-600 dark:text-violet-300",
    },
    emerald: {
      icon: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
      ring: "ring-emerald-100 dark:ring-emerald-400/20",
      value: "text-emerald-600 dark:text-emerald-400",
    },
    amber: {
      icon: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
      ring: "ring-amber-100 dark:ring-amber-400/25",
      value: "text-amber-600 dark:text-amber-300",
    },
    rose: {
      icon: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
      ring: "ring-rose-100 dark:ring-rose-400/20",
      value: "text-rose-600 dark:text-rose-400",
    },
  } as const;
  const style = tones[tone];

  return (
    <div className={cx(cardCls, "p-3.5")}>
      <div className="flex items-center gap-2">
        <span
          className={cx(
            "grid h-8 w-8 shrink-0 place-items-center rounded-xl ring-1 ring-inset",
            style.icon,
            style.ring
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <p className="min-w-0 truncate text-[10.5px] font-bold uppercase tracking-[0.1em] text-stone-400 dark:text-stone-500">
          {label}
        </p>
      </div>
      <p
        className={cx(
          "mt-2 flex min-w-0 truncate text-[20px] font-bold leading-tight tracking-[-0.02em]",
          style.value
        )}
      >
        {protect ? (
          <Blur className="min-w-0 truncate">{value}</Blur>
        ) : (
          <span className="min-w-0 truncate">{value}</span>
        )}
      </p>
      <p className="mt-0.5 line-clamp-2 text-[11px] text-stone-500 dark:text-stone-400">
        {protect ? <Blur>{hint}</Blur> : hint}
      </p>
    </div>
  );
}

/* ---------- Suscripciones ---------- */

function SubscriptionCard({
  sub,
  busy,
  onToggle,
  onPay,
  onEdit,
  onDelete,
}: {
  sub: Subscription;
  busy: boolean;
  onToggle: () => void;
  onPay: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const status = SUBSCRIPTION_STATUS_META[sub.status];
  const cycle = SUBSCRIPTION_CYCLE_META[sub.billing_cycle];
  const days = daysUntilDate(sub.next_billing_date);
  const isActive = sub.status === "active";
  const brand = getSubscriptionBrand(sub.name);
  const monthly = monthlyEquivalent(sub.amount, sub.billing_cycle);
  const showEquivalent =
    sub.billing_cycle !== "monthly" && Math.abs(monthly - sub.amount) > 0.005;
  const urgent = isActive && days !== null && days >= 0 && days <= 3;
  const overdue = isActive && days !== null && days < 0;
  const muted = sub.status === "cancelled";

  return (
    <li
      className={cx(
        "group flex items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3 shadow-sm transition hover:border-stone-300/90 hover:shadow-md dark:border-white/[0.07] dark:bg-[#25221E] dark:hover:border-white/[0.15]",
        muted && "opacity-70 hover:opacity-100"
      )}
    >
      <span
        className={cx(
          "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[15px] font-bold ring-1 ring-inset",
          brand.bgCls,
          brand.textCls,
          brand.ringCls
        )}
        aria-hidden="true"
      >
        {brand.monogram}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p
            className={cx(
              "min-w-0 truncate text-[13px] font-bold",
              muted
                ? "text-stone-400 dark:text-stone-500"
                : "text-stone-900 dark:text-[#F5F2ED]"
            )}
            title={sub.name}
          >
            {sub.name}
          </p>
          <span
            className={cx(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ring-1 ring-inset",
              status.badge
            )}
          >
            <span className={cx("h-1.5 w-1.5 rounded-full", status.dot)} />
            {status.label}
          </span>
        </div>

        <p className="mt-0.5 truncate text-[10.5px] text-stone-500 dark:text-stone-400">
          {sub.category}
          {sub.next_billing_date ? ` · ${dueLabel(days)}` : ""}
          {sub.payment_method ? ` · ${sub.payment_method}` : ""}
        </p>

        <div className="mt-1 flex h-6 items-center justify-end gap-0.5 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          {isActive && (
            <button
              type="button"
              onClick={onPay}
              disabled={busy}
              aria-label={`Marcar ${sub.name} como pagada`}
              title="Marcar pagado (avanza el próximo cobro)"
              className={cx(
                ICON_BTN,
                "hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300"
              )}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          {sub.status !== "cancelled" && (
            <button
              type="button"
              onClick={onToggle}
              disabled={busy}
              aria-label={
                isActive ? "Pausar suscripción" : "Reactivar suscripción"
              }
              title={isActive ? "Pausar" : "Reactivar"}
              className={cx(
                ICON_BTN,
                isActive
                  ? "hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/15 dark:hover:text-amber-300"
                  : "hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300"
              )}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isActive ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            aria-label={`Editar ${sub.name}`}
            title="Editar"
            className={cx(
              ICON_BTN,
              "hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
            )}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            aria-label={`Eliminar ${sub.name}`}
            title="Eliminar"
            className={cx(
              ICON_BTN,
              "hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
            )}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="shrink-0 text-right">
        <p
          className={cx(
            "text-[13px] font-bold tabular-nums",
            muted
              ? "text-stone-400 dark:text-stone-500"
              : "text-stone-900 dark:text-[#F5F2ED]"
          )}
        >
          <Blur>{formatMoney(sub.amount, sub.currency)}</Blur>
        </p>
        <p className="text-[9.5px] font-semibold text-stone-400 dark:text-stone-500">
          {cycle.short}
        </p>
        {(urgent || overdue) && (
          <p
            className={cx(
              "mt-0.5 inline-flex items-center gap-0.5 text-[9.5px] font-bold",
              overdue
                ? "text-rose-600 dark:text-rose-300"
                : "text-amber-600 dark:text-amber-300"
            )}
          >
            <AlertTriangle className="h-2.5 w-2.5" />
            {overdue ? "Vencida" : "Pronto"}
          </p>
        )}
        {showEquivalent && !urgent && !overdue && (
          <p className="mt-0.5 text-[9px] text-stone-400 dark:text-stone-500">
            <Blur>≈ {formatMoney(monthly, sub.currency)}</Blur>
          </p>
        )}
      </div>
    </li>
  );
}

/* ---------- Deudas (billetera) ---------- */

function DebtWalletCard({
  debt,
  busy,
  onOpenContact,
  onQuickPay,
  onToggle,
  onEdit,
  onDelete,
}: {
  debt: Debt;
  busy: boolean;
  onOpenContact: (id: string) => void;
  onQuickPay: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const settled = debt.status === "settled";
  const owedToMe = debt.direction === "owed_to_me";
  const theme = settled ? "settled" : owedToMe ? "owed_to_me" : "owed_by_me";
  const skin = DEBT_SKINS[theme];
  const remaining = getDebtRemaining(debt);
  const paid = getDebtPaidAmount(debt);
  const progress =
    !settled && debt.amount > 0
      ? Math.min(100, Math.round((paid / debt.amount) * 100))
      : 0;
  const amount = settled ? debt.amount : remaining;
  const sign = owedToMe ? "+" : "−";
  const dueDays = daysUntilDate(debt.due_date);
  const contactName = debt.contact?.name ?? "Contacto";
  const quickAmount = Math.min(10, remaining);

  return (
    <li
      className={cx(
        "group relative overflow-hidden rounded-2xl p-3.5 shadow-sm ring-1 ring-inset ring-white/[0.12] transition hover:shadow-md",
        settled && "opacity-90 hover:opacity-100"
      )}
      style={{ background: skin.background }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-14 h-32 w-32 rounded-full bg-white/10 blur-2xl"
      />

      <div className="relative flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {debt.contact ? (
            <button
              type="button"
              onClick={() => onOpenContact(debt.contact!.id)}
              aria-label={`Abrir ficha de ${contactName}`}
              title="Abrir ficha del contacto"
              className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Avatar
                name={debt.contact.name}
                avatar={debt.contact.avatar}
                circle={debt.contact.circle}
                size="sm"
                className="ring-2 ring-white/30"
              />
            </button>
          ) : (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 text-white/80">
              <Users className="h-3.5 w-3.5" />
            </span>
          )}
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenContact(debt.contact_id)}
              className="block max-w-full truncate text-left text-[13px] font-bold text-white transition hover:text-white/80"
            >
              {contactName}
            </button>
            <p className="truncate text-[10px] text-white/65">
              {debt.concept}
              {debt.notes ? ` · ${debt.notes}` : ""}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[9.5px] font-bold text-white ring-1 ring-inset ring-white/20">
          {settled ? "✓ Saldada" : skin.label}
        </span>
      </div>

      <div className="relative mt-3">
        <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/55">
          {settled && debt.settled_at
            ? `Saldada el ${formatDateShort(debt.settled_at)}`
            : debt.due_date
              ? `Límite ${formatDateShort(debt.due_date).toUpperCase()}${
                  dueDays !== null && dueDays < 0 ? " · vencida" : ""
                }`
              : formatDateShort(debt.date)}
        </p>
        <p className="mt-0.5 text-[24px] font-bold leading-none tracking-[-0.02em] text-white tabular-nums">
          <Blur>
            {`${sign}${formatMoney(amount, debt.currency)}`}
          </Blur>
        </p>

        {!settled && paid > 0 && (
          <div className="mt-2">
            <div className="h-1 overflow-hidden rounded-full bg-black/25">
              <div
                className="h-full rounded-full bg-white/80 transition-all duration-500 motion-reduce:transition-none"
                style={{ width: `${Math.max(progress, 3)}%` }}
              />
            </div>
            <p className="mt-1 text-[9.5px] font-semibold text-white/70">
              <Blur>
                {formatMoney(paid, debt.currency)} abonado · {progress}%
              </Blur>
            </p>
          </div>
        )}
      </div>

      <div className="relative mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {!settled ? (
            <>
              <button
                type="button"
                onClick={onQuickPay}
                disabled={busy}
                title={`Abonar ${formatMoney(quickAmount, debt.currency)}`}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white ring-1 ring-inset ring-white/20 transition hover:bg-white/25 active:scale-[0.97] disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Banknote className="h-3 w-3" />
                )}
                <Blur>{`−${formatMoney(quickAmount, debt.currency)}`}</Blur>
              </button>
              <button
                type="button"
                onClick={onToggle}
                disabled={busy}
                title="Marcar como saldada"
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-emerald-400 active:scale-[0.97] disabled:opacity-60 dark:text-emerald-950"
              >
                <CheckCircle2 className="h-3 w-3" />
                Saldar
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggle}
              disabled={busy}
              title="Reabrir deuda"
              className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white ring-1 ring-inset ring-white/20 transition hover:bg-white/25 active:scale-[0.97] disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              Reabrir
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            aria-label={`Editar deuda: ${debt.concept}`}
            title="Editar"
            className="grid h-7 w-7 place-items-center rounded-lg text-white/60 transition hover:bg-white/15 hover:text-white disabled:opacity-40"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            aria-label={`Eliminar deuda: ${debt.concept}`}
            title="Eliminar"
            className="grid h-7 w-7 place-items-center rounded-lg text-white/60 transition hover:bg-rose-500/40 hover:text-white disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </li>
  );
}

/* ---------- Modal de suscripción ---------- */

function SubscriptionModal({
  subscription,
  onClose,
  onSaved,
}: {
  subscription: Subscription | null;
  onClose: () => void;
  onSaved: (sub: Subscription) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(subscription?.name ?? "");
  const [amount, setAmount] = useState(
    subscription ? String(subscription.amount) : ""
  );
  const [currency, setCurrency] = useState(
    currencyCode(subscription?.currency)
  );
  const [cycle, setCycle] = useState<SubscriptionCycle>(
    subscription?.billing_cycle ?? "monthly"
  );
  const [category, setCategory] = useState(
    subscription?.category ?? SUBSCRIPTION_CATEGORIES[0]
  );
  const [nextBilling, setNextBilling] = useState(
    subscription?.next_billing_date ?? ""
  );
  const [status, setStatus] = useState<SubscriptionStatus>(
    subscription?.status ?? "active"
  );
  const [paymentMethod, setPaymentMethod] = useState(
    subscription?.payment_method ?? ""
  );
  const [notes, setNotes] = useState(subscription?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const parsed = Number(amount.replace(",", "."));
    if (!name.trim()) {
      setError("Escribe un nombre para la suscripción.");
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("El monto debe ser un número mayor que 0.");
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      name: name.trim(),
      amount: parsed,
      currency,
      billing_cycle: cycle,
      category,
      next_billing_date: nextBilling || null,
      status,
      payment_method: paymentMethod.trim() || null,
      notes: notes.trim() || null,
    };
    try {
      const result = subscription
        ? await api.updateSubscription(subscription.id, payload)
        : await api.createSubscription(payload);
      toast.success(
        subscription ? "Suscripción actualizada" : "Suscripción creada"
      );
      onSaved(result.subscription);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo guardar la suscripción";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={subscription ? "Editar suscripción" : "Nueva suscripción"}
      subtitle="Controla tus pagos recurrentes y cuánto suman al mes"
      size="md"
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
              <CheckCircle2 className="h-4 w-4" />
            )}
            {subscription ? "Guardar cambios" : "Crear suscripción"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Nombre">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputCls}
            placeholder="Ej. Netflix, iCloud, Spotify"
            autoFocus
            maxLength={80}
          />
        </Field>

        <div className="flex gap-2">
          <Field label="Monto" className="min-w-0 flex-1">
            <input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className={inputCls}
              inputMode="decimal"
              placeholder="12.99"
              aria-label="Monto"
            />
          </Field>
          <Field label="Moneda" className="w-28 shrink-0">
            <select
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className={inputCls}
              aria-label="Moneda"
            >
              {CURRENCIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.code}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Ciclo de cobro">
            <select
              value={cycle}
              onChange={(event) =>
                setCycle(event.target.value as SubscriptionCycle)
              }
              className={inputCls}
              aria-label="Ciclo de cobro"
            >
              {SUBSCRIPTION_CYCLES.map((option) => (
                <option key={option} value={option}>
                  {SUBSCRIPTION_CYCLE_META[option].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Categoría">
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className={inputCls}
              aria-label="Categoría"
            >
              {SUBSCRIPTION_CATEGORIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Próximo cobro">
            <input
              type="date"
              value={nextBilling}
              onChange={(event) => setNextBilling(event.target.value)}
              className={inputCls}
              aria-label="Próximo cobro"
            />
          </Field>
          <Field label="Estado">
            <select
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as SubscriptionStatus)
              }
              className={inputCls}
              aria-label="Estado"
            >
              {SUBSCRIPTION_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {SUBSCRIPTION_STATUS_META[option].label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Método de pago" hint="Opcional">
          <input
            value={paymentMethod}
            onChange={(event) => setPaymentMethod(event.target.value)}
            className={inputCls}
            placeholder="Tarjeta Zinli, PayPal, Banesco…"
            maxLength={60}
          />
        </Field>

        <Field label="Notas" hint="Opcional">
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={cx(inputCls, "min-h-16 resize-y")}
            placeholder="Plan familiar, se comparte con…"
            maxLength={300}
          />
        </Field>

        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

/* ---------- Modal de deuda ---------- */

function DebtModal({
  debt,
  onClose,
  onSaved,
}: {
  debt: Debt | null;
  onClose: () => void;
  onSaved: (debt: Debt) => void;
}) {
  const toast = useToast();
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contactId, setContactId] = useState(debt?.contact_id ?? "");
  const [direction, setDirection] = useState<DebtDirection>(
    debt?.direction ?? "owed_to_me"
  );
  const [amount, setAmount] = useState(debt ? String(debt.amount) : "");
  const [currency, setCurrency] = useState(currencyCode(debt?.currency));
  const [concept, setConcept] = useState(debt?.concept ?? "");
  const [date, setDate] = useState(debt?.date ?? todayISO());
  const [dueDate, setDueDate] = useState(debt?.due_date ?? "");
  const [notes, setNotes] = useState(debt?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await api.getContacts();
        if (!cancelled) setContacts(result.contacts);
      } catch (err) {
        if (!cancelled) {
          setContacts([]);
          setLoadError(
            err instanceof Error ? err.message : "No se pudieron cargar los contactos"
          );
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const parsed = Number(amount.replace(",", "."));
    if (!contactId) {
      setError("Elige el contacto de la deuda.");
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("El monto debe ser un número mayor que 0.");
      return;
    }
    if (!concept.trim()) {
      setError("Escribe un concepto para la deuda.");
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      contact_id: contactId,
      direction,
      amount: parsed,
      currency,
      concept: concept.trim(),
      date,
      due_date: dueDate || null,
      notes: notes.trim() || null,
    };
    try {
      const result = debt
        ? await api.updateDebt(debt.id, payload)
        : await api.createDebt(payload);
      toast.success(debt ? "Deuda actualizada" : "Deuda registrada");
      onSaved(result.debt);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo guardar la deuda";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={debt ? "Editar deuda" : "Nueva deuda"}
      subtitle="Registra quién te debe o a quién le debes"
      size="md"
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
              <CheckCircle2 className="h-4 w-4" />
            )}
            {debt ? "Guardar cambios" : "Registrar deuda"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Contacto">
          <ContactPicker
            contacts={(contacts ?? []).filter((c) => !c.is_me)}
            value={contactId}
            onChange={setContactId}
            loading={contacts === null}
            disabled={Boolean(debt)}
            emptyLabel="Elige un contacto"
            ariaLabel="Contacto"
          />
          {loadError && (
            <p className="mt-1 text-[10px] text-rose-600 dark:text-rose-300">
              {loadError}
            </p>
          )}
        </Field>

        <div>
          <p className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            ¿Quién debe?
          </p>
          <div className="grid grid-cols-2 gap-2">
            <DirectionButton
              active={direction === "owed_to_me"}
              icon={<TrendingUp className="h-3.5 w-3.5" />}
              label="Me debe"
              hint="Te tiene que pagar"
              onClick={() => setDirection("owed_to_me")}
            />
            <DirectionButton
              active={direction === "owed_by_me"}
              icon={<TrendingDown className="h-3.5 w-3.5" />}
              label="Le debo"
              hint="Tú le pagas"
              onClick={() => setDirection("owed_by_me")}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <Field label="Monto" className="min-w-0 flex-1">
            <input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className={inputCls}
              inputMode="decimal"
              placeholder="20.00"
              aria-label="Monto"
            />
          </Field>
          <Field label="Moneda" className="w-28 shrink-0">
            <select
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className={inputCls}
              aria-label="Moneda"
            >
              {CURRENCIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.code}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Concepto">
          <input
            value={concept}
            onChange={(event) => setConcept(event.target.value)}
            className={inputCls}
            placeholder="Ej. Cena del sábado, préstamo, regalo compartido"
            maxLength={120}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Fecha">
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={inputCls}
              aria-label="Fecha"
            />
          </Field>
          <Field label="Fecha límite" hint="Opcional">
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className={inputCls}
              aria-label="Fecha límite"
            />
          </Field>
        </div>

        <Field label="Notas" hint="Opcional">
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={cx(inputCls, "min-h-16 resize-y")}
            placeholder="Acordamos pagar en dos partes…"
            maxLength={300}
          />
        </Field>

        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function DirectionButton({
  active,
  icon,
  label,
  hint,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "flex items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.99]",
        active
          ? "border-indigo-300 bg-indigo-50/70 ring-2 ring-indigo-200 dark:border-indigo-400/50 dark:bg-indigo-500/10 dark:ring-indigo-400/30"
          : "border-stone-200 bg-white hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:hover:bg-[#34302B]"
      )}
    >
      <span
        className={cx(
          "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg",
          active
            ? "bg-white text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
            : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-400"
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] font-bold text-stone-800 dark:text-stone-100">
          {label}
        </span>
        <span className="block text-[10px] text-stone-500 dark:text-stone-400">
          {hint}
        </span>
      </span>
    </button>
  );
}

/* ---------- Piezas pequeñas ---------- */

function CurrencyPills({
  currencies,
  value,
  onChange,
}: {
  currencies: string[];
  value: string;
  onChange: (currency: string) => void;
}) {
  if (currencies.length <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
        Moneda de los indicadores
      </p>
      <div
        role="group"
        aria-label="Moneda de los indicadores"
        className="inline-flex items-center gap-0.5 rounded-full border border-stone-200/80 bg-white/95 p-0.5 shadow-sm dark:border-white/[0.08] dark:bg-[#211F1C]"
      >
        {currencies.map((currency) => {
          const active = currency === value;
          return (
            <button
              key={currency}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(currency)}
              className={cx(
                "rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums transition active:scale-[0.98] motion-reduce:transition-none",
                active
                  ? "bg-stone-800 text-white shadow-sm dark:bg-[#F5F2ED] dark:text-stone-900"
                  : "text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-white/[0.08] dark:hover:text-stone-100"
              )}
            >
              {currency}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FilterPill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 ring-inset transition",
        active
          ? "bg-indigo-600 text-white ring-indigo-600 dark:bg-indigo-500 dark:ring-indigo-500"
          : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50 dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.1] dark:hover:bg-[#34302B]"
      )}
    >
      {label}
      <span
        className={cx(
          "rounded-full px-1 text-[10px] font-bold",
          active
            ? "bg-white/20 text-white"
            : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-300"
        )}
      >
        {count}
      </span>
    </button>
  );
}
