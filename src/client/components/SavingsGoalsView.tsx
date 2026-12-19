import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  History,
  Loader2,
  Minus,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  Target,
  Trash2,
} from "lucide-react";
import type {
  SavingsGoal,
  SavingsGoalEntry,
  SavingsGoalStatus,
} from "../../shared/types";
import { api } from "../lib/api";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  FINANCE_COLOR_OPTIONS,
  daysUntilDate,
  formatMoney,
  getFinanceColorStyle,
} from "../lib/finance";
import { formatDateShort, todayISO } from "../lib/format";
import { btnGhost, btnPrimary, btnSecondary, cardCls, cx, inputCls } from "../lib/ui";
import {
  EmptyState,
  ErrorBanner,
  Field,
  SkeletonCard,
} from "./primitives";
import { ConfirmDialog, Modal } from "./Modal";
import { FinanceIcon, GOAL_ICON_OPTIONS } from "./FinanceIcon";
import { useToast } from "../lib/toast";
import {
  PRIVACY_BLUR_CLS,
  SAVINGS_VAULT_TEMPLATES,
  type SavingsVaultTemplate,
} from "../lib/neobank";

type StatusFilter = SavingsGoalStatus | "all";
type MoveMode = "deposit" | "withdraw";

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "active", label: "Activas" },
  { key: "completed", label: "Completadas" },
  { key: "archived", label: "Archivadas" },
  { key: "all", label: "Todas" },
];

const ICON_BTN =
  "grid h-7 w-7 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

const CHIP_BASE =
  "rounded-full border px-2.5 py-1 text-xs font-semibold transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200 dark:focus-visible:ring-indigo-400/40";

function currencyCode(value: string | null | undefined): string {
  return (value || DEFAULT_CURRENCY).trim().toUpperCase();
}

function goalPercent(goal: SavingsGoal): number {
  if (!Number.isFinite(goal.target_amount) || goal.target_amount <= 0) return 0;
  return Math.round((goal.current_amount / goal.target_amount) * 100);
}

function remainingFor(goal: SavingsGoal): number {
  return Math.max(0, Math.round((goal.target_amount - goal.current_amount) * 100) / 100);
}

function parseAmount(value: string): number {
  const normalized = value.replace(/\s/g, "").replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : NaN;
}

function deadlineMeta(
  goal: SavingsGoal
): { text: string; tone: string } | null {
  if (!goal.deadline) return null;
  const days = daysUntilDate(goal.deadline);
  if (days === null) return null;
  const dateLabel = formatDateShort(goal.deadline);

  if (goal.status === "completed") {
    return {
      text: `Meta para el ${dateLabel}`,
      tone: "text-stone-400 dark:text-stone-500",
    };
  }
  if (days < 0) {
    return {
      text: `Venció el ${dateLabel}`,
      tone: "text-rose-600 dark:text-rose-300",
    };
  }
  if (days === 0) {
    return {
      text: `Vence hoy · ${dateLabel}`,
      tone: "text-amber-600 dark:text-amber-300",
    };
  }
  if (days <= 7) {
    return {
      text: `Quedan ${days} día${days === 1 ? "" : "s"} · ${dateLabel}`,
      tone: "text-amber-600 dark:text-amber-300",
    };
  }
  return {
    text: `Quedan ${days} días · ${dateLabel}`,
    tone: "text-stone-500 dark:text-stone-400",
  };
}

/* ---------------- Main view ---------------- */

export function SavingsGoalsView({
  refreshKey,
  onDataChange,
  privacyMode = false,
}: {
  refreshKey: number;
  onDataChange: () => void;
  /** Difumina los montos al instante (modo privacidad de Finanzas). */
  privacyMode?: boolean;
}) {
  const toast = useToast();
  const amountCls = privacyMode ? PRIVACY_BLUR_CLS : undefined;

  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("active");

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<SavingsGoal | null>(null);
  const [moving, setMoving] = useState<{ goal: SavingsGoal; mode: MoveMode } | null>(
    null
  );
  const [historyGoal, setHistoryGoal] = useState<SavingsGoal | null>(null);
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null);
  const [reactivating, setReactivating] = useState<string | null>(null);
  const [quickKey, setQuickKey] = useState<string | null>(null);
  const [activatingTemplate, setActivatingTemplate] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.getSavingsGoals();
      setGoals(res.goals);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar las alcancías"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const upsertGoal = useCallback(
    (goal: SavingsGoal) => {
      setGoals((current) => {
        const exists = current.some((item) => item.id === goal.id);
        if (!exists) return [goal, ...current];
        return current.map((item) => (item.id === goal.id ? goal : item));
      });
      onDataChange();
    },
    [onDataChange]
  );

  const totals = useMemo(() => {
    const map = new Map<
      string,
      { currency: string; saved: number; target: number; count: number }
    >();
    let activeCount = 0;
    let completedCount = 0;

    for (const goal of goals) {
      if (goal.status === "active") activeCount += 1;
      if (goal.status === "completed") completedCount += 1;
      if (goal.status === "archived") continue;

      const currency = currencyCode(goal.currency);
      const entry = map.get(currency) ?? {
        currency,
        saved: 0,
        target: 0,
        count: 0,
      };
      entry.saved += goal.current_amount;
      entry.target += goal.target_amount;
      entry.count += 1;
      map.set(currency, entry);
    }

    return {
      byCurrency: Array.from(map.values()).sort((a, b) => b.saved - a.saved),
      activeCount,
      completedCount,
    };
  }, [goals]);

  const visibleGoals = useMemo(
    () =>
      filter === "all"
        ? goals
        : goals.filter((goal) => goal.status === filter),
    [goals, filter]
  );

  const counts = useMemo(
    () => ({
      active: goals.filter((goal) => goal.status === "active").length,
      completed: goals.filter((goal) => goal.status === "completed").length,
      archived: goals.filter((goal) => goal.status === "archived").length,
      all: goals.length,
    }),
    [goals]
  );

  const handleReactivate = async (goal: SavingsGoal) => {
    if (reactivating) return;
    setReactivating(goal.id);
    try {
      const res = await api.updateSavingsGoal(goal.id, { status: "active" });
      upsertGoal(res.goal);
      toast.success(`«${goal.name}» vuelve a estar activa`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo reactivar la alcancía"
      );
    } finally {
      setReactivating(null);
    }
  };

  /** Aporte rápido de un clic desde la tarjeta de la bóveda. */
  const handleQuickAdd = async (goal: SavingsGoal, amount: number) => {
    if (quickKey) return;
    setQuickKey(`${goal.id}:${amount}`);
    try {
      const res = await api.addSavingsGoalEntry(goal.id, {
        amount,
        date: todayISO(),
        note: "Aporte rápido",
      });
      upsertGoal(res.goal);
      toast.success(
        `+${formatMoney(amount, goal.currency)} en «${goal.name}»`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo registrar el aporte"
      );
    } finally {
      setQuickKey(null);
    }
  };

  /** Activa una plantilla de bóveda en un solo clic. */
  const handleActivateTemplate = async (template: SavingsVaultTemplate) => {
    if (activatingTemplate) return;
    setActivatingTemplate(template.id);
    try {
      const res = await api.createSavingsGoal({
        name: template.name,
        target_amount: template.target_amount,
        current_amount: 0,
        currency: template.currency,
        icon: template.icon,
        color: templateColorKey(template),
      });
      upsertGoal(res.goal);
      toast.success(
        `${template.emoji} Bóveda «${template.name}» activada`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo activar la plantilla"
      );
    } finally {
      setActivatingTemplate(null);
    }
  };

  const summaryCurrencies =
    totals.byCurrency.length > 0
      ? totals.byCurrency
      : [
          {
            currency: DEFAULT_CURRENCY,
            saved: 0,
            target: 0,
            count: 0,
          },
        ];

  return (
    <div className="space-y-4">
      {/* Cabecera de bóvedas */}
      <div className={cx(cardCls, "relative overflow-hidden p-4 sm:p-5")}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-44 w-44 rounded-full bg-emerald-300/20 blur-3xl dark:bg-emerald-500/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-10 h-40 w-40 rounded-full bg-sky-300/20 blur-3xl dark:bg-sky-500/10"
        />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-emerald-600/90 dark:text-emerald-300/90">
              Total ahorrado en bóvedas
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              {summaryCurrencies.map((item) => (
                <span
                  key={item.currency}
                  title={privacyMode ? "Montos ocultos" : undefined}
                  className={cx(
                    "text-2xl font-bold tracking-tight text-stone-900 tabular-nums dark:text-[#F5F2ED] sm:text-[27px]",
                    amountCls
                  )}
                >
                  {formatMoney(item.saved, item.currency)}
                  <span className="ml-1.5 align-middle text-[11px] font-medium uppercase tracking-wide text-stone-400 dark:text-stone-500">
                    {item.currency}
                  </span>
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">
              <span className="font-semibold text-stone-700 dark:text-stone-200">
                {totals.activeCount}
              </span>{" "}
              {totals.activeCount === 1 ? "activa" : "activas"}
              <span aria-hidden="true"> · </span>
              <span className="font-semibold text-stone-700 dark:text-stone-200">
                {totals.completedCount}
              </span>{" "}
              {totals.completedCount === 1 ? "completada" : "completadas"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className={cx(
              btnPrimary,
              "w-full shrink-0 justify-center gap-1.5 sm:w-auto"
            )}
          >
            <Plus className="h-4 w-4" />
            Nueva alcancía
          </button>
        </div>

        {goals.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((option) => {
            const isActive = filter === option.key;
            const count = counts[option.key];
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => setFilter(option.key)}
                aria-pressed={isActive}
                className={cx(
                  CHIP_BASE,
                  isActive
                    ? "border-stone-900/10 bg-stone-900 text-white shadow-sm dark:border-white/10 dark:bg-[#F5F2ED] dark:text-stone-900"
                    : "border-stone-200 bg-white/70 text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:text-stone-300 dark:hover:bg-[#34302B]"
                )}
              >
                {option.label}
                <span
                  className={cx(
                    "ml-1 tabular-nums",
                    isActive
                      ? "text-white/60 dark:text-stone-900/50"
                      : "text-stone-400 dark:text-stone-500"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {/* Contenido */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : visibleGoals.length === 0 ? (
        (filter === "active" || filter === "all") && totals.activeCount === 0 ? (
          <VaultTemplates
            activatingId={activatingTemplate}
            onActivate={(template) => void handleActivateTemplate(template)}
            onCreate={() => setCreating(true)}
          />
        ) : (
          <EmptyState
            icon={PiggyBank}
            title={
              filter === "archived"
                ? "No hay alcancías archivadas"
                : filter === "completed"
                  ? "Aún no completas ninguna alcancía"
                  : filter === "all"
                    ? "Todavía no tienes alcancías"
                    : "No hay alcancías activas"
            }
            description={
              filter === "active"
                ? "Crea una alcancía para tu fondo de emergencia, un viaje o esa laptop nueva, y registra cada aporte hasta llegar a la meta."
                : "Cuando tengas alcancías en este estado aparecerán aquí."
            }
            action={
              <button
                type="button"
                onClick={() => setCreating(true)}
                className={cx(btnPrimary, "gap-1.5")}
              >
                <Plus className="h-4 w-4" />
                Nueva alcancía
              </button>
            }
          />
        )
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleGoals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              amountCls={amountCls}
              quickKey={quickKey}
              reactivating={reactivating === goal.id}
              onQuickAdd={(amount) => void handleQuickAdd(goal, amount)}
              onDeposit={() => setMoving({ goal, mode: "deposit" })}
              onWithdraw={() => setMoving({ goal, mode: "withdraw" })}
              onHistory={() => setHistoryGoal(goal)}
              onEdit={() => setEditing(goal)}
              onDelete={() => setDeleting(goal)}
              onReactivate={() => void handleReactivate(goal)}
            />
          ))}
        </div>
      )}

      {(creating || editing) && (
        <GoalFormModal
          goal={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={(goal, isNew) => {
            upsertGoal(goal);
            toast.success(
              isNew ? `Alcancía «${goal.name}» creada` : `Alcancía «${goal.name}» actualizada`
            );
            setCreating(false);
            setEditing(null);
          }}
        />
      )}

      {moving && (
        <MoveModal
          goal={moving.goal}
          initialMode={moving.mode}
          onClose={() => setMoving(null)}
          onSaved={(goal) => {
            upsertGoal(goal);
            setMoving(null);
          }}
        />
      )}

      {historyGoal && (
        <HistoryModal
          goal={historyGoal}
          onClose={() => setHistoryGoal(null)}
          onGoalUpdated={(goal) => {
            upsertGoal(goal);
            setHistoryGoal(goal);
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Eliminar alcancía"
          description={
            <span>
              Se eliminará <strong>«{deleting.name}»</strong> junto con su
              historial de aportes y retiros. Esta acción no se puede deshacer.
            </span>
          }
          confirmLabel="Eliminar alcancía"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.deleteSavingsGoal(deleting.id);
            setGoals((current) => current.filter((goal) => goal.id !== deleting.id));
            setDeleting(null);
            toast.success(`Alcancía «${deleting.name}» eliminada`);
            onDataChange();
          }}
        />
      )}
    </div>
  );
}

/* ---------------- Tarjeta ---------------- */

const QUICK_AMOUNTS = [10, 25, 50];

/** Halo de color de la barra de progreso, uno por tono de Finanzas. */
const BAR_GLOW: Record<string, string> = {
  emerald: "shadow-[0_0_10px_rgba(16,185,129,0.5)]",
  rose: "shadow-[0_0_10px_rgba(244,63,94,0.45)]",
  amber: "shadow-[0_0_10px_rgba(245,158,11,0.45)]",
  sky: "shadow-[0_0_10px_rgba(14,165,233,0.45)]",
  violet: "shadow-[0_0_10px_rgba(139,92,246,0.45)]",
  orange: "shadow-[0_0_10px_rgba(249,115,22,0.45)]",
  teal: "shadow-[0_0_10px_rgba(20,184,166,0.45)]",
  pink: "shadow-[0_0_10px_rgba(236,72,153,0.45)]",
  stone: "shadow-[0_0_8px_rgba(120,113,108,0.35)]",
};

function GoalCard({
  goal,
  amountCls,
  quickKey,
  reactivating,
  onQuickAdd,
  onDeposit,
  onWithdraw,
  onHistory,
  onEdit,
  onDelete,
  onReactivate,
}: {
  goal: SavingsGoal;
  /** Clase de difuminado cuando el modo privacidad está activo. */
  amountCls?: string;
  /** Clave `${goalId}:${monto}` del aporte rápido en curso. */
  quickKey: string | null;
  reactivating: boolean;
  onQuickAdd: (amount: number) => void;
  onDeposit: () => void;
  onWithdraw: () => void;
  onHistory: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReactivate: () => void;
}) {
  const colorStyle = getFinanceColorStyle(goal.color);
  const percent = goalPercent(goal);
  const cappedPercent = Math.min(100, Math.max(0, percent));
  const remaining = remainingFor(goal);
  const reached = goal.current_amount >= goal.target_amount;
  const deadline = deadlineMeta(goal);
  const entriesCount = goal.entries_count ?? 0;
  const isArchived = goal.status === "archived";

  return (
    <div
      className={cx(
        cardCls,
        "flex flex-col gap-3 p-4 transition hover:border-stone-300/80 dark:hover:border-white/[0.14]",
        isArchived && "opacity-80"
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cx(
            "grid h-10 w-10 shrink-0 place-items-center rounded-2xl ring-1",
            colorStyle.badge
          )}
        >
          <FinanceIcon name={goal.icon} className="h-5 w-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 break-words text-sm font-semibold text-stone-900 dark:text-[#F5F2ED]">
              {goal.name}
            </h3>
            {goal.status === "completed" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
                <CheckCircle2 className="h-3 w-3" />
                Completada
              </span>
            )}
            {isArchived && (
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600 ring-1 ring-stone-200 dark:bg-white/[0.08] dark:text-stone-400 dark:ring-white/[0.12]">
                Archivada
              </span>
            )}
          </div>
          {deadline && (
            <p
              className={cx(
                "mt-1 inline-flex items-center gap-1 text-[11px] font-medium",
                deadline.tone
              )}
            >
              <CalendarClock className="h-3 w-3 shrink-0" />
              <span className="break-words">{deadline.text}</span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onEdit}
            title="Editar alcancía"
            aria-label={`Editar ${goal.name}`}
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
            title="Eliminar alcancía"
            aria-label={`Eliminar ${goal.name}`}
            className={cx(
              ICON_BTN,
              "hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
            )}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Progreso */}
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <p
            className={cx(
              "min-w-0 text-sm font-semibold text-stone-900 tabular-nums dark:text-[#F5F2ED]",
              amountCls
            )}
          >
            {formatMoney(goal.current_amount, goal.currency)}
            <span className="ml-1 text-xs font-normal text-stone-400 dark:text-stone-500">
              de {formatMoney(goal.target_amount, goal.currency)}
            </span>
          </p>
          <span className="shrink-0 text-xs font-semibold text-stone-500 tabular-nums dark:text-stone-400">
            {percent}%
          </span>
        </div>

        <div
          className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-white/[0.08]"
          role="progressbar"
          aria-valuenow={cappedPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Progreso de ${goal.name}`}
        >
          <div
            className={cx(
              "h-full rounded-full transition-all duration-700 motion-reduce:transition-none",
              colorStyle.bar,
              BAR_GLOW[colorStyle.key] ?? BAR_GLOW.stone
            )}
            style={{ width: `${cappedPercent}%` }}
          />
        </div>

        <p className="mt-1.5 text-[11px] font-medium">
          {reached ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              ¡Meta alcanzada!
            </span>
          ) : (
            <span className={cx("text-stone-500 dark:text-stone-400", amountCls)}>
              Faltan {formatMoney(remaining, goal.currency)}
            </span>
          )}
        </p>
      </div>

      {goal.notes && (
        <p className="line-clamp-3 break-words rounded-xl bg-stone-50 px-3 py-2 text-[11px] leading-4 text-stone-600 dark:bg-white/[0.04] dark:text-stone-400">
          {goal.notes}
        </p>
      )}

      {/* Aportes rápidos en un clic */}
      {!isArchived && (
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_AMOUNTS.map((amount) => {
            const busy = quickKey === `${goal.id}:${amount}`;
            return (
              <button
                key={amount}
                type="button"
                onClick={() => onQuickAdd(amount)}
                disabled={Boolean(quickKey)}
                aria-label={`Aportar ${amount} ${goal.currency} a ${goal.name}`}
                className="flex h-8 items-center justify-center gap-1 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-1 text-[11.5px] font-bold tabular-nums text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-50 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3 w-3" />
                )}
                ${amount}
              </button>
            );
          })}
        </div>
      )}

      {/* Acciones */}
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
        {isArchived ? (
          <button
            type="button"
            onClick={onReactivate}
            disabled={reactivating}
            className={cx(btnSecondary, "h-8 flex-1 gap-1 px-2.5 text-xs sm:flex-none")}
          >
            {reactivating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            Reactivar
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onDeposit}
              className={cx(btnPrimary, "h-8 flex-1 gap-1 px-2.5 text-xs sm:flex-none")}
            >
              <Plus className="h-3.5 w-3.5" />
              Aportar
            </button>
            <button
              type="button"
              onClick={onWithdraw}
              disabled={goal.current_amount <= 0}
              title={
                goal.current_amount <= 0
                  ? "No hay saldo disponible para retirar"
                  : "Registrar un retiro"
              }
              className={cx(btnSecondary, "h-8 flex-1 gap-1 px-2.5 text-xs sm:flex-none")}
            >
              <Minus className="h-3.5 w-3.5" />
              Retirar
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onHistory}
          className={cx(btnGhost, "h-8 gap-1 px-2 text-xs")}
        >
          <History className="h-3.5 w-3.5" />
          Historial
          {entriesCount > 0 && (
            <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-stone-600 dark:bg-white/[0.08] dark:text-stone-300">
              {entriesCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Plantillas en 1 clic ---------------- */

const TEMPLATE_TONES: Record<
  string,
  { box: string; accent: string; ring: string }
> = {
  sky: {
    box: "bg-sky-50 text-sky-600 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/25",
    accent: "text-sky-700 dark:text-sky-300",
    ring: "hover:border-sky-300/80 dark:hover:border-sky-400/30",
  },
  indigo: {
    box: "bg-indigo-50 text-indigo-600 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/25",
    accent: "text-indigo-700 dark:text-indigo-300",
    ring: "hover:border-indigo-300/80 dark:hover:border-indigo-400/30",
  },
  violet: {
    box: "bg-violet-50 text-violet-600 ring-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/25",
    accent: "text-violet-700 dark:text-violet-300",
    ring: "hover:border-violet-300/80 dark:hover:border-violet-400/30",
  },
};

/** La paleta de Finanzas no incluye índigo: se guarda como violeta. */
function templateColorKey(template: SavingsVaultTemplate): string {
  if (template.color === "indigo") return "violet";
  if (template.color === "sky" || template.color === "violet") {
    return template.color;
  }
  return "stone";
}

function VaultTemplates({
  activatingId,
  onActivate,
  onCreate,
}: {
  activatingId: string | null;
  onActivate: (template: SavingsVaultTemplate) => void;
  onCreate: () => void;
}) {
  return (
    <div className={cx(cardCls, "p-4 sm:p-5")}>
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
          <PiggyBank className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className="text-[13px] font-semibold text-stone-800 dark:text-[#F5F2ED]">
          Empieza con una plantilla en 1 clic:
        </p>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        {SAVINGS_VAULT_TEMPLATES.map((template) => {
          const tone = TEMPLATE_TONES[template.color] ?? TEMPLATE_TONES.sky;
          const busy = activatingId === template.id;
          return (
            <article
              key={template.id}
              className={cx(
                "flex flex-col gap-3 rounded-2xl border border-stone-200/80 bg-white/80 p-3.5 transition dark:border-white/[0.08] dark:bg-white/[0.03]",
                tone.ring
              )}
            >
              <div className="flex items-start gap-2.5">
                <span
                  className={cx(
                    "grid h-10 w-10 shrink-0 place-items-center rounded-2xl ring-1",
                    tone.box
                  )}
                >
                  <FinanceIcon name={template.icon} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[13px] font-bold leading-tight text-stone-900 dark:text-[#F5F2ED]">
                    <span aria-hidden="true" className="mr-1">
                      {template.emoji}
                    </span>
                    {template.name}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-stone-500 dark:text-stone-400">
                    {template.subtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onActivate(template)}
                disabled={Boolean(activatingId)}
                aria-label={`Activar meta ${template.name} de ${template.target_amount} ${template.currency}`}
                className={cx(
                  "mt-auto inline-flex items-center gap-1 self-start rounded-full px-1 py-1 text-[11.5px] font-bold transition hover:gap-1.5 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none",
                  tone.accent
                )}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Activar meta ({formatMoney(template.target_amount, template.currency)})
              </button>
            </article>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-stone-500 dark:text-stone-400">
          ¿Prefieres algo a tu medida?
        </span>
        <button
          type="button"
          onClick={onCreate}
          className={cx(btnGhost, "h-7 gap-1 px-2 text-[11.5px]")}
        >
          <Plus className="h-3.5 w-3.5" />
          Crear alcancía personalizada
        </button>
      </div>
    </div>
  );
}

/* ---------------- Modal crear / editar ---------------- */

function GoalFormModal({
  goal,
  onClose,
  onSaved,
}: {
  goal: SavingsGoal | null;
  onClose: () => void;
  onSaved: (goal: SavingsGoal, isNew: boolean) => void;
}) {
  const isNew = !goal;
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(
    goal ? String(goal.target_amount) : ""
  );
  const [initial, setInitial] = useState("");
  const [currency, setCurrency] = useState(goal?.currency ?? DEFAULT_CURRENCY);
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [icon, setIcon] = useState(goal?.icon ?? GOAL_ICON_OPTIONS[0].key);
  const [color, setColor] = useState(goal?.color ?? FINANCE_COLOR_OPTIONS[0].key);
  const [notes, setNotes] = useState(goal?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Ponle un nombre a la alcancía");
      return;
    }

    const targetAmount = parseAmount(target);
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      setError("La meta debe ser un monto mayor a 0");
      return;
    }

    let initialAmount = 0;
    if (isNew && initial.trim()) {
      const parsed = parseAmount(initial);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setError("El ahorro inicial debe ser 0 o mayor");
        return;
      }
      initialAmount = parsed;
    }

    setSaving(true);
    setError(null);
    try {
      if (isNew) {
        const res = await api.createSavingsGoal({
          name: trimmedName,
          target_amount: targetAmount,
          current_amount: initialAmount,
          currency,
          icon,
          color,
          deadline: deadline || null,
          notes: notes.trim() ? notes.trim() : null,
        });
        onSaved(res.goal, true);
      } else {
        const res = await api.updateSavingsGoal(goal.id, {
          name: trimmedName,
          target_amount: targetAmount,
          currency,
          icon,
          color,
          deadline: deadline || null,
          notes: notes.trim() ? notes.trim() : null,
        });
        onSaved(res.goal, false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la alcancía"
      );
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isNew ? "Nueva alcancía" : "Editar alcancía"}
      subtitle={
        isNew
          ? "Define la meta y ve sumando aportes cuando quieras."
          : goal.name
      }
      onClose={onClose}
      onSubmit={submit}
      size="md"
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
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {isNew ? "Crear alcancía" : "Guardar cambios"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </p>
        )}

        <Field label="Nombre">
          <input
            className={inputCls}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Fondo de emergencia, Viaje, Laptop nueva…"
            maxLength={80}
            autoFocus
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Meta">
            <input
              className={inputCls}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              inputMode="decimal"
              placeholder="500"
            />
          </Field>
          <Field label="Moneda">
            <select
              className={inputCls}
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {CURRENCIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {isNew && (
          <Field
            label="Ahorro inicial (opcional)"
            hint="Si ya tienes algo ahorrado, lo registramos como primer aporte."
          >
            <input
              className={inputCls}
              value={initial}
              onChange={(event) => setInitial(event.target.value)}
              inputMode="decimal"
              placeholder="0"
            />
          </Field>
        )}

        <Field label="Fecha límite (opcional)">
          <input
            type="date"
            className={inputCls}
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
          />
        </Field>

        <div>
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Ícono
          </span>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {GOAL_ICON_OPTIONS.map((option) => {
              const selected = icon === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setIcon(option.key)}
                  aria-pressed={selected}
                  aria-label={option.label}
                  title={option.label}
                  className={cx(
                    "flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[10px] transition active:scale-[0.98]",
                    selected
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "border-stone-200 bg-white text-stone-500 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:text-stone-400 dark:hover:bg-[#34302B]"
                  )}
                >
                  <FinanceIcon name={option.key} className="h-4 w-4" />
                  <span className="w-full truncate text-center leading-tight">
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Color
          </span>
          <div className="flex flex-wrap gap-2">
            {FINANCE_COLOR_OPTIONS.map((option) => {
              const selected = color === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setColor(option.key)}
                  aria-pressed={selected}
                  aria-label={option.label}
                  title={option.label}
                  className={cx(
                    "h-8 w-8 rounded-full transition active:scale-95",
                    option.swatch,
                    selected
                      ? "ring-2 ring-stone-900 ring-offset-2 dark:ring-[#F5F2ED] dark:ring-offset-[#211F1C]"
                      : "ring-1 ring-black/5 hover:brightness-110 dark:ring-white/10"
                  )}
                />
              );
            })}
          </div>
        </div>

        <Field label="Notas (opcional)">
          <textarea
            className={cx(inputCls, "min-h-[72px] resize-y")}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            placeholder="Para qué es esta alcancía, cuánto piensas aportar cada mes…"
          />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------------- Modal aportar / retirar ---------------- */

function MoveModal({
  goal,
  initialMode,
  onClose,
  onSaved,
}: {
  goal: SavingsGoal;
  initialMode: MoveMode;
  onClose: () => void;
  onSaved: (goal: SavingsGoal) => void;
}) {
  const toast = useToast();
  const [mode, setMode] = useState<MoveMode>(initialMode);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const remaining = remainingFor(goal);
  const maxWithdraw = goal.current_amount;
  const quickAmounts = [10, 25, 50, 100];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const parsed = parseAmount(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Escribe un monto mayor a 0");
      return;
    }
    if (mode === "withdraw" && parsed > maxWithdraw + 0.005) {
      setError(
        `Solo tienes ${formatMoney(maxWithdraw, goal.currency)} disponible en esta alcancía`
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await api.addSavingsGoalEntry(goal.id, {
        amount: mode === "withdraw" ? -parsed : parsed,
        date,
        note: note.trim() ? note.trim() : null,
      });

      if (mode === "deposit") {
        if (res.goal.status === "completed" && goal.status !== "completed") {
          toast.success(`¡Felicidades! Alcanzaste la meta de «${goal.name}»`);
        } else {
          toast.success(
            `Aporte de ${formatMoney(parsed, goal.currency)} registrado`
          );
        }
      } else {
        toast.success(
          `Retiro de ${formatMoney(parsed, goal.currency)} registrado`
        );
      }
      onSaved(res.goal);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo registrar el movimiento"
      );
      setSaving(false);
    }
  };

  return (
    <Modal
      title={mode === "deposit" ? "Aportar a la alcancía" : "Retirar de la alcancía"}
      subtitle={goal.name}
      onClose={onClose}
      onSubmit={submit}
      size="sm"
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
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "deposit" ? "Aportar" : "Retirar"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Toggle */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-white/[0.05]">
          <button
            type="button"
            onClick={() => {
              setMode("deposit");
              setError(null);
            }}
            aria-pressed={mode === "deposit"}
            className={cx(
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              mode === "deposit"
                ? "bg-white text-emerald-700 shadow-sm dark:bg-[#34302B] dark:text-emerald-300"
                : "text-stone-500 hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            Aportar (+)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("withdraw");
              setError(null);
            }}
            aria-pressed={mode === "withdraw"}
            disabled={maxWithdraw <= 0}
            className={cx(
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40",
              mode === "withdraw"
                ? "bg-white text-rose-700 shadow-sm dark:bg-[#34302B] dark:text-rose-300"
                : "text-stone-500 hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            Retirar (−)
          </button>
        </div>

        {/* Saldo */}
        <div className="rounded-xl bg-stone-50 px-3 py-2.5 text-xs dark:bg-white/[0.04]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-stone-500 dark:text-stone-400">Saldo actual</span>
            <span className="font-semibold text-stone-900 tabular-nums dark:text-[#F5F2ED]">
              {formatMoney(goal.current_amount, goal.currency)}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-stone-500 dark:text-stone-400">
              Falta para la meta
            </span>
            <span className="font-semibold text-stone-700 tabular-nums dark:text-stone-200">
              {remaining > 0 ? formatMoney(remaining, goal.currency) : "Meta alcanzada"}
            </span>
          </div>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </p>
        )}

        {/* Chips rápidos */}
        <div className="flex flex-wrap gap-1.5">
          {quickAmounts.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setAmount(String(value))}
              className={cx(
                CHIP_BASE,
                "border-stone-200 bg-white/70 text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:text-stone-300 dark:hover:bg-[#34302B]"
              )}
            >
              {mode === "deposit" ? "+" : "−"}
              {value}
            </button>
          ))}
          {mode === "deposit" && remaining > 0 && (
            <button
              type="button"
              onClick={() => setAmount(String(remaining))}
              className={cx(
                CHIP_BASE,
                "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
              )}
            >
              Completar meta
            </button>
          )}
          {mode === "withdraw" && maxWithdraw > 0 && (
            <button
              type="button"
              onClick={() => setAmount(String(maxWithdraw))}
              className={cx(
                CHIP_BASE,
                "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
              )}
            >
              Todo el saldo
            </button>
          )}
        </div>

        <Field label="Monto">
          <div className="relative">
            <input
              className={cx(inputCls, "pr-14 tabular-nums")}
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setError(null);
              }}
              inputMode="decimal"
              placeholder="0"
              autoFocus
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold uppercase text-stone-400 dark:text-stone-500">
              {currencyCode(goal.currency)}
            </span>
          </div>
        </Field>

        <Field label="Fecha">
          <input
            type="date"
            className={inputCls}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>

        <Field label="Nota (opcional)">
          <input
            className={inputCls}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={300}
            placeholder={
              mode === "deposit" ? "Aporte de la quincena" : "Pago imprevisto"
            }
          />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------------- Modal historial ---------------- */

function HistoryModal({
  goal,
  onClose,
  onGoalUpdated,
}: {
  goal: SavingsGoal;
  onClose: () => void;
  onGoalUpdated: (goal: SavingsGoal) => void;
}) {
  const toast = useToast();
  const [entries, setEntries] = useState<SavingsGoalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<SavingsGoalEntry | null>(
    null
  );

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSavingsGoalEntries(goal.id);
      setEntries(res.entries);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo cargar el historial"
      );
    } finally {
      setLoading(false);
    }
  }, [goal.id]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const savedTotal = entries.reduce((sum, entry) => sum + entry.amount, 0);

  return (
    <>
      <Modal
        title="Historial de la alcancía"
        subtitle={`${goal.name} · ${formatMoney(goal.current_amount, goal.currency)} de ${formatMoney(goal.target_amount, goal.currency)}`}
        onClose={onClose}
        size="md"
        footer={
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={btnSecondary}>
              Cerrar
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {error && <ErrorBanner message={error} onRetry={() => void loadEntries()} />}

          {loading ? (
            <div className="space-y-2">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-200 px-4 py-8 text-center dark:border-white/[0.08]">
              <Target className="mx-auto h-5 w-5 text-stone-300 dark:text-stone-600" />
              <p className="mt-2 text-sm font-semibold text-stone-700 dark:text-stone-200">
                Sin movimientos todavía
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Cada aporte o retiro que registres aparecerá aquí.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2 text-xs dark:bg-white/[0.04]">
                <span className="text-stone-500 dark:text-stone-400">
                  {entries.length} movimiento{entries.length === 1 ? "" : "s"}
                </span>
                <span
                  className={cx(
                    "font-semibold tabular-nums",
                    savedTotal >= 0
                      ? "text-emerald-600 dark:text-emerald-300"
                      : "text-rose-600 dark:text-rose-300"
                  )}
                >
                  Neto: {savedTotal >= 0 ? "+" : "−"}
                  {formatMoney(Math.abs(savedTotal), goal.currency)}
                </span>
              </div>

              <ul className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                {entries.map((entry) => {
                  const isDeposit = entry.amount >= 0;
                  return (
                    <li
                      key={entry.id}
                      className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <span
                        className={cx(
                          "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full",
                          isDeposit
                            ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                        )}
                      >
                        {isDeposit ? (
                          <Plus className="h-3.5 w-3.5" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-stone-600 dark:text-stone-300">
                          {formatDateShort(entry.date)}
                        </p>
                        {entry.note && (
                          <p className="break-words text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                            {entry.note}
                          </p>
                        )}
                      </div>

                      <span
                        className={cx(
                          "shrink-0 text-sm font-semibold tabular-nums",
                          isDeposit
                            ? "text-emerald-600 dark:text-emerald-300"
                            : "text-rose-600 dark:text-rose-300"
                        )}
                      >
                        {isDeposit ? "+" : "−"}
                        {formatMoney(Math.abs(entry.amount), goal.currency)}
                      </span>

                      <button
                        type="button"
                        onClick={() => setDeletingEntry(entry)}
                        title="Eliminar movimiento"
                        aria-label={`Eliminar movimiento del ${formatDateShort(entry.date)}`}
                        className={cx(
                          ICON_BTN,
                          "h-6 w-6 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                        )}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <p className="flex items-start gap-1.5 text-[11px] leading-4 text-stone-400 dark:text-stone-500">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            Al eliminar un movimiento, el saldo de la alcancía se recalcula
            automáticamente.
          </p>
        </div>
      </Modal>

      {deletingEntry && (
        <ConfirmDialog
          title="Eliminar movimiento"
          description={
            <span>
              Se quitará el movimiento de{" "}
              <strong>
                {deletingEntry.amount >= 0 ? "+" : "−"}
                {formatMoney(Math.abs(deletingEntry.amount), goal.currency)}
              </strong>{" "}
              del {formatDateShort(deletingEntry.date)} y el saldo se ajustará.
            </span>
          }
          confirmLabel="Eliminar movimiento"
          onClose={() => setDeletingEntry(null)}
          onConfirm={async () => {
            const res = await api.deleteSavingsGoalEntry(goal.id, deletingEntry.id);
            setEntries((current) =>
              current.filter((item) => item.id !== deletingEntry.id)
            );
            setDeletingEntry(null);
            onGoalUpdated(res.goal);
            toast.success("Movimiento eliminado");
          }}
        />
      )}
    </>
  );
}
