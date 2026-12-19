import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Cake,
  CalendarClock,
  Check,
  ChevronRight,
  Flag,
  HeartHandshake,
  ListChecks,
  Loader2,
  MessageSquarePlus,
  PenLine,
  Plus,
  Sparkles,
  Trees,
  UserPlus,
  Zap,
} from "lucide-react";
import { CIRCLES } from "../../shared/types";
import type {
  Contact,
  DashboardData,
  FollowUpAlert,
  Task,
} from "../../shared/types";
import { api } from "../lib/api";
import { crmQueryKeys, invalidateCrmQueries } from "../lib/queryClient";
import {
  formatBirthday,
  formatDateShort,
  frequencyLabel,
  greeting,
  relativeToToday,
  todayLongLabel,
} from "../lib/format";
import {
  CHANNELS,
  btnPrimary,
  btnSecondary,
  circleTheme,
  cx,
  inputCls,
  labelCls,
} from "../lib/ui";
import {
  Avatar,
  CircleBadge,
  EmptyState,
  ErrorBanner,
  PageHeader,
  SkeletonCard,
  SkeletonLine,
} from "../components/primitives";
import { useToast } from "../lib/toast";
import {
  daysUntilDate,
  formatMoney,
  summarizeDebtsByCurrency,
  summarizeSubscriptionsByCurrency,
} from "../lib/finance";
import { LogInteractionDialog } from "../components/LogInteractionDialog";
import { NaturalCapture } from "../components/NaturalCapture";
import { ContactPicker } from "../components/ContactPicker";
import { TASK_AREA_META, isTaskOverdue, taskDueText } from "../lib/tasks";
import { PlazaScene } from "../components/PlazaScene";
import {
  PLAZA_CAPACITY_COMPACT,
  computePlazaSummaries,
  createInitialAgents,
  resolveAmbientMode,
  selectPlazaVisitors,
  stepPlazaSimulation,
  type PlazaAgent,
} from "../lib/plazaEngine";

const SURFACE =
  "rounded-3xl border border-stone-200/75 bg-white/95 dark:border-white/[0.08] dark:bg-[#211F1C]";

const PILL_BASE =
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-sm transition active:scale-[0.98] motion-reduce:transition-none";

const PLAZA_OPEN_KEY = "crm.hoy.plaza.open";

/** Relaciones vacías: la mini plaza solo necesita los avatares y las señales. */
const NO_RELATIONS = new Map<string, Set<string>>();

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function greetingFor(name: string | null | undefined): string {
  const hour = new Date().getHours();
  const base =
    hour < 12
      ? "Buenos días"
      : hour < 20
        ? "Buenas tardes"
        : "Buenas noches";
  return name ? `${base}, ${firstName(name)}` : greeting();
}

function readPlazaOpen(): boolean {
  try {
    const raw = window.localStorage.getItem(PLAZA_OPEN_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

/* ---------- Página ---------- */

export function DashboardPage({
  onOpenContact,
  onCreate,
  onDataChange,
  onOpenTasks,
  onOpenFinance,
  onOpenDirectory,
  onOpenPlaza,
}: {
  refreshKey: number;
  onOpenContact: (id: string) => void;
  onCreate: () => void;
  onDataChange: () => void;
  onOpenTasks: () => void;
  onOpenFinance?: () => void;
  onOpenDirectory?: () => void;
  onOpenPlaza?: () => void;
}) {
  const toast = useToast();
  const dashboardQuery = useQuery({
    queryKey: crmQueryKeys.dashboard(),
    queryFn: () => api.getDashboard(),
  });
  const contactsQuery = useQuery({
    queryKey: crmQueryKeys.contacts(),
    queryFn: async () => (await api.getContacts()).contacts,
  });
  const data = dashboardQuery.data ?? null;
  const contacts = contactsQuery.data ?? [];
  const loading = dashboardQuery.isPending;
  const error =
    dashboardQuery.error instanceof Error
      ? dashboardQuery.error.message
      : dashboardQuery.isError
        ? "No se pudo cargar el panel"
        : null;
  const [logContact, setLogContact] = useState<FollowUpAlert | null>(null);
  const [taskBusyId, setTaskBusyId] = useState<string | null>(null);
  const [touchBusyId, setTouchBusyId] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<"ai" | "form">("ai");
  const [tab, setTab] = useState<"tasks" | "topics">("tasks");
  const healthRef = useRef<HTMLDivElement | null>(null);

  function retryLoad() {
    void dashboardQuery.refetch();
    void contactsQuery.refetch();
  }

  function refreshAfterMutation() {
    onDataChange();
    void invalidateCrmQueries();
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <SkeletonLine className="h-3 w-40" />
          <SkeletonLine className="h-7 w-64" />
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <SkeletonCard className="h-28" />
            <SkeletonCard className="h-56" />
            <SkeletonCard className="h-40" />
          </div>
          <div className="space-y-4 lg:col-span-4">
            <SkeletonCard className="h-40" />
            <SkeletonCard className="h-48" />
            <SkeletonCard className="h-40" />
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <ErrorBanner
        message={error ?? "No se pudo cargar el panel"}
        onRetry={retryLoad}
      />
    );
  }

  const stats = data.stats;
  const alerts = data.follow_up_alerts;
  const tasks = data.due_tasks ?? [];
  const topics = data.pending_topics;
  const alDia = Math.max(stats.total_contacts - alerts.length, 0);
  const nextBirthday = data.upcoming_birthdays[0] ?? null;
  const otherPeople = contacts.filter((contact) => !contact.is_me);

  async function completeTask(task: Task) {
    if (taskBusyId) return;
    setTaskBusyId(task.id);
    try {
      await api.updateTask(task.id, { status: "done" });
      toast.success(`«${task.title}» marcada como hecha`);
      refreshAfterMutation();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo completar la tarea"
      );
    } finally {
      setTaskBusyId(null);
    }
  }

  async function markUpToDate(alert: FollowUpAlert) {
    if (touchBusyId) return;
    setTouchBusyId(alert.id);
    try {
      await api.addInteraction(alert.id, {
        channel: "En persona",
        summary: "Contacto rápido desde Hoy",
        pending_topics: null,
      });
      toast.success(`${alert.name} queda al día`);
      refreshAfterMutation();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo registrar el contacto"
      );
    } finally {
      setTouchBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={todayLongLabel()}
        title={`${greetingFor(data.me?.name)} 👋`}
        subtitle="Estas son las personas que te importan y lo que toca hoy."
        actions={
          <>
            <button
              type="button"
              onClick={onOpenDirectory ?? onCreate}
              title="Abrir directorio"
              className={cx(
                PILL_BASE,
                "border-stone-200/80 bg-white/95 text-stone-600 hover:border-stone-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-300 dark:hover:bg-white/[0.08]"
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              <span className="font-bold tabular-nums text-stone-900 dark:text-[#F5F2ED]">
                {stats.total_contacts}
              </span>
              {stats.total_contacts === 1 ? "contacto" : "contactos"}
            </button>
            <button
              type="button"
              onClick={onOpenTasks}
              title="Abrir tablero de tareas"
              className={cx(
                PILL_BASE,
                "border-stone-200/80 bg-white/95 text-stone-600 hover:border-stone-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-300 dark:hover:bg-white/[0.08]"
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
              <span className="font-bold tabular-nums text-stone-900 dark:text-[#F5F2ED]">
                {stats.open_tasks_count}
              </span>
              {stats.open_tasks_count === 1 ? "tarea abierta" : "tareas abiertas"}
            </button>
            <button
              type="button"
              onClick={() =>
                healthRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "center",
                })
              }
              title="Ver contactos por retomar"
              className={cx(
                PILL_BASE,
                alerts.length > 0
                  ? "border-rose-200/80 bg-rose-50/80 text-rose-700 hover:border-rose-300 hover:bg-rose-50 dark:border-rose-400/25 dark:bg-rose-500/12 dark:text-rose-300"
                  : "border-emerald-200/80 bg-emerald-50/80 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-emerald-500/12 dark:text-emerald-300"
              )}
            >
              <span
                className={cx(
                  "h-1.5 w-1.5 rounded-full",
                  alerts.length > 0 ? "bg-rose-500" : "bg-emerald-500"
                )}
              />
              <span className="font-bold tabular-nums">{alerts.length}</span>
              por retomar
            </button>
          </>
        }
      />

      {!data.me && onOpenDirectory && (
        <div className="-mt-2">
          <button
            type="button"
            onClick={onOpenDirectory}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 motion-reduce:transition-none dark:text-indigo-300 dark:hover:bg-indigo-500/15"
          >
            <UserPlus className="h-3 w-3" />
            Elige tu ficha y di «soy yo»
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={retryLoad} />}

      <div className="grid items-start gap-4 lg:grid-cols-12">
        {/* ---------- Columna principal ---------- */}
        <div className="min-w-0 space-y-4 lg:col-span-8">
          <QuickCaptureCard
            contacts={otherPeople}
            mode={captureMode}
            onModeChange={setCaptureMode}
            onSaved={refreshAfterMutation}
            onOpenContact={onOpenContact}
          />

          <div ref={healthRef}>
            <ContactHealthCard
              alerts={alerts}
              upToDate={alDia}
              onOpenContact={onOpenContact}
              onLog={setLogContact}
              onUpToDate={(alert) => void markUpToDate(alert)}
              busyId={touchBusyId}
              onCreate={onCreate}
            />
          </div>

          <PendingCard
            tab={tab}
            onTabChange={setTab}
            tasks={tasks}
            topics={topics}
            onOpenContact={onOpenContact}
            onOpenTasks={onOpenTasks}
            onComplete={(task) => void completeTask(task)}
            busyTaskId={taskBusyId}
          />

          <PlazaPreviewCard
            contacts={contacts}
            dashboard={data}
            onOpenContact={onOpenContact}
            onOpenPlaza={onOpenPlaza}
            onCreate={onCreate}
          />
        </div>

        {/* ---------- Columna lateral ---------- */}
        <div className="min-w-0 space-y-4 lg:col-span-4">
          <BirthdayCard
            birthday={nextBirthday}
            others={data.upcoming_birthdays.slice(1, 3)}
            onOpenContact={onOpenContact}
            onCreate={onCreate}
          />

          <FinanceCard
            subscriptions={data.upcoming_subscriptions}
            debts={data.open_debts}
            activeSubscriptions={stats.active_subscriptions_count}
            openDebts={stats.open_debts_count}
            onOpenFinance={onOpenFinance}
          />

          <CirclesCard stats={stats} />
        </div>
      </div>

      {logContact && (
        <LogInteractionDialog
          contact={{
            id: logContact.id,
            name: logContact.name,
            avatar: logContact.avatar,
            circle: logContact.circle,
          }}
          onClose={() => setLogContact(null)}
          onSaved={refreshAfterMutation}
        />
      )}
    </div>
  );
}

/* ---------- Cabecera de bloque ---------- */

function SectionTitle({
  children,
  hint,
  action,
}: {
  children: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-sm font-bold tracking-[-0.01em] text-stone-900 dark:text-[#F5F2ED]">
        {children}
      </h2>
      {hint}
      {action && <div className="ml-auto flex items-center gap-1.5">{action}</div>}
    </div>
  );
}

function CountPill({
  tone,
  children,
}: {
  tone: "emerald" | "rose" | "amber" | "stone";
  children: ReactNode;
}) {
  const tones = {
    emerald:
      "bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
    rose: "bg-rose-50 text-rose-700 ring-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25",
    amber:
      "bg-amber-50 text-amber-700 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
    stone:
      "bg-stone-100 text-stone-600 ring-stone-200/70 dark:bg-white/[0.07] dark:text-stone-300 dark:ring-white/[0.08]",
  } as const;
  const dots = {
    emerald: "bg-emerald-500",
    rose: "bg-rose-500",
    amber: "bg-amber-500",
    stone: "bg-stone-400",
  } as const;
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        tones[tone]
      )}
    >
      <span className={cx("h-1.5 w-1.5 rounded-full", dots[tone])} />
      {children}
    </span>
  );
}

const TEXT_LINK =
  "inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200";

const SMALL_BTN =
  "inline-flex items-center justify-center gap-1 rounded-full border border-stone-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-600 transition hover:border-stone-300 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]";

/* ---------- Captura rápida ---------- */

function QuickCaptureCard({
  contacts,
  mode,
  onModeChange,
  onSaved,
  onOpenContact,
}: {
  contacts: Contact[];
  mode: "ai" | "form";
  onModeChange: (mode: "ai" | "form") => void;
  onSaved: () => void;
  onOpenContact: (id: string) => void;
}) {
  return (
    <section className={cx(SURFACE, "overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200/70 px-3.5 py-2.5 dark:border-white/[0.06]">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/20">
          <Sparkles className="h-3.5 w-3.5" />
        </span>
        <h2 className="min-w-0 truncate text-sm font-bold tracking-[-0.01em] text-stone-900 dark:text-[#F5F2ED]">
          Captura rápida
        </h2>

        <div
          className="ml-auto flex shrink-0 rounded-xl bg-stone-100/80 p-0.5 dark:bg-white/[0.05]"
          role="tablist"
          aria-label="Modo de captura"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "ai"}
            onClick={() => onModeChange("ai")}
            className={cx(
              "inline-flex items-center gap-1 rounded-[10px] px-2 py-1 text-[11px] font-semibold transition",
              mode === "ai"
                ? "bg-white text-indigo-700 shadow-sm dark:bg-[#2A2723] dark:text-indigo-300"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            <Zap className="h-3 w-3" />
            Nota libre (IA)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "form"}
            onClick={() => onModeChange("form")}
            className={cx(
              "inline-flex items-center gap-1 rounded-[10px] px-2 py-1 text-[11px] font-semibold transition",
              mode === "form"
                ? "bg-white text-indigo-700 shadow-sm dark:bg-[#2A2723] dark:text-indigo-300"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            <PenLine className="h-3 w-3" />
            Formulario rápido
          </button>
        </div>
      </div>

      <div className={mode === "ai" ? "" : "hidden"}>
        <NaturalCapture
          contacts={contacts}
          onSaved={onSaved}
          onOpenContact={onOpenContact}
        />
      </div>
      <div className={mode === "form" ? "" : "hidden"}>
        <QuickForm
          contacts={contacts}
          onSaved={onSaved}
          onOpenContact={onOpenContact}
        />
      </div>
    </section>
  );
}

/* ---------- Salud de tus contactos ---------- */

function ContactHealthCard({
  alerts,
  upToDate,
  onOpenContact,
  onLog,
  onUpToDate,
  busyId,
  onCreate,
}: {
  alerts: FollowUpAlert[];
  upToDate: number;
  onOpenContact: (id: string) => void;
  onLog: (alert: FollowUpAlert) => void;
  onUpToDate: (alert: FollowUpAlert) => void;
  busyId: string | null;
  onCreate: () => void;
}) {
  return (
    <section className={cx(SURFACE, "min-w-0 p-3.5 sm:p-4")}>
      <SectionTitle
        hint={
          <div className="flex flex-wrap items-center gap-1.5">
            <CountPill tone="emerald">{upToDate} al día</CountPill>
            <CountPill tone={alerts.length > 0 ? "rose" : "emerald"}>
              {alerts.length} por retomar
            </CountPill>
          </div>
        }
      >
        Salud de tus contactos
      </SectionTitle>

      {alerts.length === 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200/60 bg-emerald-50/60 px-3 py-2.5 dark:border-emerald-400/20 dark:bg-emerald-500/10">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
            <Check className="h-4 w-4" />
          </span>
          <p className="min-w-0 flex-1 text-[13px] font-medium text-emerald-800 dark:text-emerald-200">
            Todo al día. Nadie espera una respuesta tuya.
          </p>
          <button type="button" onClick={onCreate} className={SMALL_BTN}>
            <Plus className="h-3 w-3" />
            Añadir
          </button>
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-stone-200/60 dark:divide-white/[0.06]">
          {alerts.slice(0, 5).map((alert) => {
            const busy = busyId === alert.id;
            return (
              <li
                key={alert.id}
                className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-2.5 first:pt-2 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => onOpenContact(alert.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left"
                >
                  <Avatar
                    name={alert.name}
                    avatar={alert.avatar}
                    circle={alert.circle}
                    size="md"
                    className="ring-2 ring-rose-200/70 dark:ring-rose-400/25"
                  />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold text-stone-900 dark:text-[#F5F2ED]">
                        {alert.name}
                      </span>
                      {alert.nickname && (
                        <span className="hidden truncate text-[11px] text-stone-400 sm:inline dark:text-stone-500">
                          · {alert.nickname}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-stone-500 dark:text-stone-400">
                      {frequencyLabel(alert.ideal_contact_frequency_days)} ·{" "}
                      {alert.last_contact_at
                        ? relativeToToday(alert.last_contact_at).label
                        : "sin registro"}
                    </span>
                  </span>
                </button>

                <span className="shrink-0 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-rose-700 ring-1 ring-inset ring-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25">
                  +{alert.days_overdue}d
                </span>

                <div className="flex w-full shrink-0 items-center gap-1.5 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => onLog(alert)}
                    className={cx(SMALL_BTN, "flex-1 sm:flex-none")}
                    aria-label={`Registrar charla con ${alert.name}`}
                  >
                    <MessageSquarePlus className="h-3 w-3" />
                    Registrar charla
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpToDate(alert)}
                    disabled={busyId !== null}
                    className={cx(
                      SMALL_BTN,
                      "flex-1 border-emerald-200/80 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-50 sm:flex-none dark:border-emerald-400/25 dark:bg-emerald-500/12 dark:text-emerald-300"
                    )}
                    aria-label={`Marcar a ${alert.name} al día`}
                  >
                    {busy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    Al día
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------- Tareas y temas pendientes ---------- */

function PendingCard({
  tab,
  onTabChange,
  tasks,
  topics,
  onOpenContact,
  onOpenTasks,
  onComplete,
  busyTaskId,
}: {
  tab: "tasks" | "topics";
  onTabChange: (tab: "tasks" | "topics") => void;
  tasks: Task[];
  topics: DashboardData["pending_topics"];
  onOpenContact: (id: string) => void;
  onOpenTasks: () => void;
  onComplete: (task: Task) => void;
  busyTaskId: string | null;
}) {
  return (
    <section className={cx(SURFACE, "min-w-0 p-3.5 sm:p-4")}>
      <div className="flex flex-wrap items-center gap-1.5">
        <div
          className="flex min-w-0 rounded-xl bg-stone-100/80 p-0.5 dark:bg-white/[0.05]"
          role="tablist"
          aria-label="Pendientes de hoy"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "tasks"}
            onClick={() => onTabChange("tasks")}
            className={cx(
              "inline-flex min-w-0 items-center gap-1 rounded-[10px] px-2 py-1 text-[11px] font-semibold transition",
              tab === "tasks"
                ? "bg-white text-indigo-700 shadow-sm dark:bg-[#2A2723] dark:text-indigo-300"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            <ListChecks className="h-3 w-3 shrink-0" />
            <span className="truncate">Tareas próximas ({tasks.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "topics"}
            onClick={() => onTabChange("topics")}
            className={cx(
              "inline-flex min-w-0 items-center gap-1 rounded-[10px] px-2 py-1 text-[11px] font-semibold transition",
              tab === "topics"
                ? "bg-white text-amber-700 shadow-sm dark:bg-[#2A2723] dark:text-amber-300"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            <Flag className="h-3 w-3 shrink-0" />
            <span className="truncate">Temas pendientes ({topics.length})</span>
          </button>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={onOpenTasks} className={SMALL_BTN}>
            <Plus className="h-3 w-3" />
            Añadir
          </button>
        </div>
      </div>

      {tab === "tasks" ? (
        tasks.length === 0 ? (
          <EmptyLine
            text="Todo al día · Sin tareas pendientes"
            actionLabel="Nueva tarea"
            onAction={onOpenTasks}
          />
        ) : (
          <ul className="mt-2 divide-y divide-stone-200/60 dark:divide-white/[0.06]">
            {tasks.slice(0, 5).map((task) => {
              const area = TASK_AREA_META[task.area];
              const overdue = isTaskOverdue(task);
              const due = taskDueText(task.due_date);
              return (
                <li
                  key={task.id}
                  className="flex items-start gap-2.5 py-2 first:pt-2 last:pb-0"
                >
                  <button
                    type="button"
                    onClick={() => onComplete(task)}
                    disabled={busyTaskId !== null}
                    aria-label={`Marcar ${task.title} como hecha`}
                    title="Marcar como hecha"
                    className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-stone-300 text-transparent transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/20 dark:hover:border-emerald-400 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300"
                  >
                    {busyTaskId === task.id ? (
                      <Loader2 className="h-3 w-3 animate-spin text-indigo-500 dark:text-indigo-300" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-[13px] font-medium text-stone-900 dark:text-[#F5F2ED]">
                      {task.title}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px]">
                      <span
                        className={cx(
                          "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold ring-1 ring-inset",
                          area.badge
                        )}
                      >
                        <span
                          className={cx("h-1 w-1 rounded-full", area.dot)}
                        />
                        {area.label}
                      </span>
                      {due && (
                        <span
                          className={cx(
                            "inline-flex items-center gap-1",
                            overdue
                              ? "font-semibold text-rose-600 dark:text-rose-300"
                              : "text-stone-500 dark:text-stone-400"
                          )}
                        >
                          <CalendarClock className="h-2.5 w-2.5" />
                          {overdue ? "Venció" : "Vence"} {due}
                        </span>
                      )}
                      {task.contact && (
                        <span className="truncate text-stone-400 dark:text-stone-500">
                          · {task.contact.name}
                        </span>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : topics.length === 0 ? (
        <EmptyLine
          text="Sin temas pendientes de charla"
          actionLabel="Abrir tablero"
          onAction={onOpenTasks}
        />
      ) : (
        <ul className="mt-2 divide-y divide-stone-200/60 dark:divide-white/[0.06]">
          {topics.slice(0, 5).map((topic) => (
            <li key={topic.interaction_id}>
              <button
                type="button"
                onClick={() => onOpenContact(topic.contact_id)}
                className="flex w-full items-start gap-2 py-2 text-left last:pb-0"
              >
                <Flag className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-[12px] font-semibold text-stone-900 dark:text-[#F5F2ED]">
                      {topic.contact_name}
                    </span>
                    <span className="shrink-0 text-[10px] text-stone-400 dark:text-stone-500">
                      {formatDateShort(topic.date)}
                    </span>
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                    {topic.pending_topics}
                  </span>
                </span>
                <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-stone-300 dark:text-stone-600" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EmptyLine({
  text,
  actionLabel,
  onAction,
}: {
  text: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200/80 bg-gradient-to-b from-white/95 to-stone-50/80 px-3 py-2.5 shadow-[0_1px_2px_rgba(68,44,20,0.04),0_10px_24px_-18px_rgba(68,44,20,0.18)] dark:border-white/[0.08] dark:from-[#211F1C] dark:to-[#1B1917] dark:shadow-none">
      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
      <p className="min-w-0 flex-1 text-[12px] font-medium text-stone-600 dark:text-stone-300">
        {text}
      </p>
      <button type="button" onClick={onAction} className={SMALL_BTN}>
        <Plus className="h-3 w-3" />
        {actionLabel}
      </button>
    </div>
  );
}

/* ---------- Tu Plaza (vista compacta y viva) ---------- */

function PlazaPreviewCard({
  contacts,
  dashboard,
  onOpenContact,
  onOpenPlaza,
  onCreate,
}: {
  contacts: Contact[];
  dashboard: DashboardData;
  onOpenContact: (id: string) => void;
  onOpenPlaza?: () => void;
  onCreate: () => void;
}) {
  const [open, setOpen] = useState(readPlazaOpen);
  const [agents, setAgents] = useState<PlazaAgent[]>([]);
  const [paused, setPaused] = useState(false);
  const agentsRef = useRef<PlazaAgent[]>([]);
  const ambient = useMemo(() => resolveAmbientMode("auto"), []);

  useEffect(() => {
    try {
      window.localStorage.setItem(PLAZA_OPEN_KEY, open ? "1" : "0");
    } catch {
      /* sin persistencia disponible */
    }
  }, [open]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setPaused(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (contacts.length === 0) {
      agentsRef.current = [];
      setAgents([]);
    }
  }, [contacts]);

  const summaries = useMemo(
    () =>
      computePlazaSummaries({
        contacts,
        dashboard,
        tasks: [],
        debts: [],
        relationMap: NO_RELATIONS,
      }),
    [contacts, dashboard]
  );

  const contactNames = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact.name])),
    [contacts]
  );

  const allIds = useMemo(
    () => new Set(contacts.map((contact) => contact.id)),
    [contacts]
  );

  // El widget compacto de Hoy también respeta un aforo: con 100 contactos solo
  // se simulan y dibujan los 12 más relevantes, priorizando alertas y a ti.
  const plazaVisitors = useMemo(
    () =>
      selectPlazaVisitors({
        contacts,
        summaries,
        capacity: PLAZA_CAPACITY_COMPACT,
      }),
    [contacts, summaries]
  );

  useEffect(() => {
    const previous = new Map(
      agentsRef.current.map((agent) => [agent.id, agent])
    );
    const next = createInitialAgents(plazaVisitors.visibleContacts, previous);
    agentsRef.current = next;
    setAgents(next);
  }, [plazaVisitors]);

  useEffect(() => {
    if (!open || paused || agentsRef.current.length === 0) return;
    let raf = 0;
    let last = performance.now();
    let lastRender = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - last) / 1000));
      last = now;
      const result = stepPlazaSimulation({
        agents: agentsRef.current,
        dt,
        relationMap: NO_RELATIONS,
        contactNames,
      });
      agentsRef.current = result.agents;
      if (now - lastRender >= 110) {
        lastRender = now;
        setAgents(result.agents);
      }
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [open, paused, contactNames]);

  const count = contacts.length;
  const visitorCount = plazaVisitors.visibleContacts.length;

  return (
    <section className={cx(SURFACE, "min-w-0 overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20">
          <Trees className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold tracking-[-0.01em] text-stone-900 dark:text-[#F5F2ED]">
            Tu Plaza
          </h2>
          <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
            {count === 0
              ? "Tus contactos vivirán aquí"
              : plazaVisitors.capacityLimited
                ? `Mostrando ${visitorCount} de ${plazaVisitors.totalMatching} personas`
                : `${count} ${count === 1 ? "persona paseando" : "personas paseando"}`}
          </p>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className={SMALL_BTN}
            aria-expanded={open}
          >
            {open ? "Ocultar" : "Mostrar"}
          </button>
          <button
            type="button"
            onClick={() => onOpenPlaza?.()}
            className={cx(SMALL_BTN, "border-indigo-200/80 text-indigo-700 dark:border-indigo-400/25 dark:text-indigo-300")}
          >
            Abrir Plaza
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-stone-200/70 p-2.5 pt-3 dark:border-white/[0.06]">
          {count === 0 ? (
            <div className="px-1 pb-1">
              <EmptyState
                icon={Trees}
                title="Tu plaza está vacía"
                description="Crea tu primer contacto y aparecerá caminando por aquí."
                action={
                  <button
                    type="button"
                    onClick={onCreate}
                    className={cx(btnSecondary, "px-3 py-1.5 text-xs")}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nuevo contacto
                  </button>
                }
              />
            </div>
          ) : (
            <PlazaScene
              agents={agents}
              summaries={summaries}
              ambient={ambient}
              selectedId={null}
              matchIds={allIds}
              destination={null}
              onSelectAgent={onOpenContact}
              onGroundClick={() => {}}
            />
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- Próximo cumpleaños ---------- */

function BirthdayCard({
  birthday,
  others,
  onOpenContact,
  onCreate,
}: {
  birthday: DashboardData["upcoming_birthdays"][number] | null;
  others: DashboardData["upcoming_birthdays"];
  onOpenContact: (id: string) => void;
  onCreate: () => void;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-3xl border border-rose-200/70 bg-rose-50/60 dark:border-rose-500/20 dark:bg-rose-950/20">
      <div className="p-3.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/80 text-rose-500 ring-1 ring-inset ring-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/20">
            <Cake className="h-3.5 w-3.5" />
          </span>
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-rose-600/90 dark:text-rose-300/90">
            Próximo cumpleaños
          </p>
          {birthday && (
            <span className="ml-auto shrink-0 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-inset ring-rose-200/70 dark:bg-rose-500/20 dark:text-rose-200 dark:ring-rose-400/25">
              {birthday.days_until === 0
                ? "Hoy 🎉"
                : `${birthday.days_until} ${birthday.days_until === 1 ? "día" : "días"}`}
            </span>
          )}
        </div>

        {!birthday ? (
          <div className="mt-3">
            <p className="text-[13px] font-medium text-stone-700 dark:text-stone-200">
              Sin cumpleaños a la vista.
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
              Añade fechas de nacimiento para no olvidarte de nadie.
            </p>
            <button type="button" onClick={onCreate} className={cx(SMALL_BTN, "mt-2")}>
              <Plus className="h-3 w-3" />
              Nuevo contacto
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onOpenContact(birthday.id)}
              className="mt-3 flex w-full items-center gap-2.5 text-left"
            >
              <Avatar
                name={birthday.name}
                avatar={birthday.avatar}
                circle={birthday.circle}
                size="lg"
                className="ring-2 ring-white/80 dark:ring-white/10"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold leading-snug text-stone-900 dark:text-[#F5F2ED]">
                  {birthday.name}
                </span>
                {birthday.nickname && (
                  <span className="block truncate text-[11px] text-stone-500 dark:text-stone-400">
                    «{birthday.nickname}»
                  </span>
                )}
                <span className="mt-1 flex flex-wrap items-center gap-1">
                  <CircleBadge circle={birthday.circle} />
                  <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600 ring-1 ring-inset ring-stone-200/70 dark:bg-white/[0.06] dark:text-stone-300 dark:ring-white/[0.08]">
                    {formatBirthday(birthday.birthday)}
                    {birthday.turning_age !== null &&
                      ` · cumple ${birthday.turning_age}`}
                  </span>
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenContact(birthday.id)}
              className="mt-2 inline-flex items-center gap-0.5 rounded-lg px-1 py-0.5 text-[11px] font-semibold text-rose-700 transition hover:text-rose-900 dark:text-rose-300 dark:hover:text-rose-200"
            >
              Abrir ficha
              <ArrowRight className="h-3 w-3" />
            </button>

            {others.length > 0 && (
              <div className="mt-2.5 border-t border-rose-200/60 pt-2 dark:border-rose-400/15">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-600/70 dark:text-rose-300/70">
                  También pronto
                </p>
                <div className="mt-1 flex flex-col gap-1">
                  {others.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenContact(item.id)}
                      className="flex items-center gap-1.5 rounded-lg text-left"
                    >
                      <Avatar
                        name={item.name}
                        avatar={item.avatar}
                        circle={item.circle}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-stone-700 dark:text-stone-200">
                        {item.name}
                      </span>
                      <span className="shrink-0 text-[10px] text-stone-500 dark:text-stone-400">
                        {formatDateShort(item.birthday)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- Finanzas ---------- */

function FinanceCard({
  subscriptions,
  debts,
  activeSubscriptions,
  openDebts,
  onOpenFinance,
}: {
  subscriptions: DashboardData["upcoming_subscriptions"];
  debts: DashboardData["open_debts"];
  activeSubscriptions: number;
  openDebts: number;
  onOpenFinance?: () => void;
}) {
  const subscriptionSummary = summarizeSubscriptionsByCurrency(subscriptions);
  const primary = subscriptionSummary[0] ?? null;
  const nextCharges = subscriptions.slice(0, 2);
  const debtSummary = summarizeDebtsByCurrency(debts);
  const primaryDebt = debtSummary[0] ?? null;
  const secondaryDebt = debtSummary[1] ?? null;

  const blockLabel =
    "text-[10px] font-bold uppercase tracking-[0.1em] text-stone-400 dark:text-stone-500";

  return (
    <section className={cx(SURFACE, "min-w-0 p-3.5")}>
      <SectionTitle
        action={
          <button type="button" onClick={() => onOpenFinance?.()} className={TEXT_LINK}>
            Ver todo
            <ArrowRight className="h-3 w-3" />
          </button>
        }
      >
        Finanzas
      </SectionTitle>

      <div className="mt-2.5">
        <p className={blockLabel}>Suscripciones activas</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-xl font-bold leading-none tracking-[-0.02em] text-stone-900 dark:text-[#F5F2ED]">
            {formatMoney(primary?.monthlyTotal ?? 0, primary?.currency)}
          </span>
          <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
            /mes · {activeSubscriptions}{" "}
            {activeSubscriptions === 1 ? "activa" : "activas"}
          </span>
        </div>
        {nextCharges.length > 0 ? (
          <div className="mt-1.5 flex flex-col gap-0.5">
            {nextCharges.map((sub) => {
              const days = daysUntilDate(sub.next_billing_date);
              const when =
                days === null
                  ? "sin fecha"
                  : days < 0
                    ? "vencida"
                    : days === 0
                      ? "hoy"
                      : days === 1
                        ? "mañana"
                        : `en ${days} d`;
              return (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="min-w-0 truncate text-stone-600 dark:text-stone-300">
                    {sub.name}
                  </span>
                  <span
                    className={cx(
                      "shrink-0 tabular-nums text-stone-500 dark:text-stone-400",
                      days !== null &&
                        days <= 1 &&
                        "font-semibold text-amber-600 dark:text-amber-300"
                    )}
                  >
                    {formatMoney(sub.amount, sub.currency)} · {when}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-stone-400 dark:text-stone-500">
            Sin suscripciones activas.
          </p>
        )}
      </div>

      <div className="mt-2.5 border-t border-stone-200/60 pt-2.5 dark:border-white/[0.06]">
        <p className={blockLabel}>Deudas pendientes</p>
        {primaryDebt && openDebts > 0 ? (
          <>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
              <span
                className={cx(
                  "text-base font-bold leading-none tabular-nums",
                  primaryDebt.net > 0
                    ? "text-emerald-600 dark:text-emerald-300"
                    : primaryDebt.net < 0
                      ? "text-rose-600 dark:text-rose-300"
                      : "text-stone-900 dark:text-[#F5F2ED]"
                )}
              >
                {formatMoney(Math.abs(primaryDebt.net), primaryDebt.currency)}
              </span>
              <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                {primaryDebt.net > 0
                  ? "por cobrar"
                  : primaryDebt.net < 0
                    ? "por pagar"
                    : "cuadrado"}
              </span>
              <span className="text-[11px] text-stone-400 dark:text-stone-500">
                · {openDebts} {openDebts === 1 ? "pendiente" : "pendientes"}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-2 text-[11px]">
              {primaryDebt.owedToMe > 0 && (
                <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                  Te deben {formatMoney(primaryDebt.owedToMe, primaryDebt.currency)}
                </span>
              )}
              {primaryDebt.owedByMe > 0 && (
                <span className="font-semibold text-rose-600 dark:text-rose-300">
                  Debes {formatMoney(primaryDebt.owedByMe, primaryDebt.currency)}
                </span>
              )}
            </div>
            {secondaryDebt && (
              <p className="mt-0.5 text-[10px] text-stone-400 dark:text-stone-500">
                Además {formatMoney(Math.abs(secondaryDebt.net), secondaryDebt.currency)}{" "}
                {secondaryDebt.net > 0 ? "por cobrar" : "por pagar"}
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-stone-500 dark:text-stone-400">
            <Check className="h-3 w-3 text-emerald-500" />
            Sin deudas pendientes
          </p>
        )}
      </div>
    </section>
  );
}

/* ---------- Tus círculos ---------- */

function CirclesCard({ stats }: { stats: DashboardData["stats"] }) {
  return (
    <section className={cx(SURFACE, "min-w-0 p-3.5")}>
      <SectionTitle
        hint={
          <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-500 dark:bg-white/[0.07] dark:text-stone-300">
            <HeartHandshake className="h-2.5 w-2.5" />
            {stats.total_contacts} personas
          </span>
        }
      >
        Tus círculos
      </SectionTitle>

      <div className="mt-2.5 space-y-2">
        {CIRCLES.map((circle) => {
          const theme = circleTheme[circle];
          const count = stats.by_circle[circle] ?? 0;
          const percent =
            stats.total_contacts > 0
              ? Math.round((count / stats.total_contacts) * 100)
              : 0;
          return (
            <div key={circle}>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex min-w-0 items-center gap-1.5 font-semibold text-stone-600 dark:text-stone-300">
                  <span className={cx("h-2 w-2 shrink-0 rounded-full", theme.dot)} />
                  {circle}
                </span>
                <span className="shrink-0 tabular-nums font-bold text-stone-800 dark:text-[#F5F2ED]">
                  {count}
                  <span className="ml-1 font-medium text-stone-400 dark:text-stone-500">
                    {percent}%
                  </span>
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-white/[0.07]">
                <div
                  className={cx("h-full rounded-full transition-all", theme.bar)}
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Formulario rápido ---------- */

function QuickForm({
  contacts,
  onSaved,
  onOpenContact,
}: {
  contacts: Contact[];
  onSaved: () => void;
  onOpenContact: (id: string) => void;
}) {
  const toast = useToast();
  const [contactId, setContactId] = useState("");
  const [channel, setChannel] = useState<string>("En persona");
  const [summary, setSummary] = useState("");
  const [pendingTopics, setPendingTopics] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = contacts.find((contact) => contact.id === contactId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!contactId) {
      setError("Elige con quién tuviste la charla.");
      return;
    }
    if (!summary.trim()) {
      setError("Escribe un resumen breve de la charla.");
      return;
    }
    setSaving(true);
    try {
      await api.addInteraction(contactId, {
        channel,
        summary: summary.trim(),
        pending_topics: pendingTopics.trim() || null,
      });
      toast.success(`Charla registrada con ${selected?.name ?? "la persona"}`);
      setSummary("");
      setPendingTopics("");
      onSaved();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo registrar la charla";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 p-3.5">
      <div>
        <span className={labelCls}>¿Con quién hablaste?</span>
        <ContactPicker
          contacts={contacts}
          value={contactId}
          onChange={setContactId}
          emptyLabel="Elige a una persona"
          ariaLabel="¿Con quién hablaste?"
        />
        {selected && (
          <button
            type="button"
            onClick={() => onOpenContact(selected.id)}
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-indigo-200"
          >
            Abrir ficha de {selected.name}
            <ChevronRight className="h-3 w-3" />
          </button>
        )}
      </div>

      <div>
        <span className={labelCls}>Canal</span>
        <div className="flex flex-wrap gap-1.5">
          {CHANNELS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setChannel(option)}
              className={cx(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset transition active:scale-[0.98]",
                channel === option
                  ? "bg-indigo-600 text-white ring-indigo-600 dark:bg-indigo-500 dark:ring-indigo-500"
                  : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50 dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.1] dark:hover:bg-[#34302B]"
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={labelCls} htmlFor="quick-summary">
          Resumen de la charla
        </label>
        <textarea
          id="quick-summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          rows={3}
          className={cx(inputCls, "resize-y")}
          placeholder="Ej. Hablamos de su nuevo trabajo y del viaje a Oaxaca…"
        />
      </div>

      <div>
        <label className={labelCls} htmlFor="quick-pending">
          Tema pendiente (opcional)
        </label>
        <input
          id="quick-pending"
          value={pendingTopics}
          onChange={(event) => setPendingTopics(event.target.value)}
          className={inputCls}
          placeholder="Ej. Preguntarle por su entrevista"
        />
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
          {error}
        </p>
      )}

      <button type="submit" disabled={saving} className={cx(btnPrimary, "w-full")}>
        <MessageSquarePlus className="h-4 w-4" />
        {saving ? "Guardando…" : "Registrar charla"}
      </button>
    </form>
  );
}
