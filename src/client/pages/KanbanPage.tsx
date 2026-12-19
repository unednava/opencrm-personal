import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  Flag,
  LayoutGrid,
  List,
  ListTodo,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type {
  MonsterMood,
  Task,
  TaskArea,
  TaskMonster,
  TaskPriority,
  TaskStatus,
} from "../../shared/types";
import {
  TASK_AREAS,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "../../shared/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import {
  crmQueryClient,
  crmQueryKeys,
  invalidateCrmQueries,
} from "../lib/queryClient";
import {
  TASK_STATUS_META,
  isTaskOverdue,
  taskDueText,
} from "../lib/tasks";
import {
  fallbackMonsters,
  getLooseMonstersCount,
  getMonsterMood,
  MONSTER_MOOD_META,
  emitTasksMonstersChanged,
  onTasksMonstersChanged,
} from "../lib/clayMonster";
import { todayISO } from "../lib/format";
import { btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  PageHeader,
  SkeletonKanban,
} from "../components/primitives";
import { ConfirmDialog } from "../components/Modal";
import { TaskModal } from "../components/TaskModal";
import { MonsterAvatar } from "../components/MonsterAvatar";
import { MonsterCustomizerModal } from "../components/MonsterCustomizerModal";
import { useToast } from "../lib/toast";

type AreaFilter = TaskArea | "Todas";
type PriorityFilter = TaskPriority | "Todas";
type Density = "detailed" | "compact";
type ViewMode = "board" | "list";

type TaskModalState =
  | { mode: "create"; status: TaskStatus; area?: TaskArea }
  | { mode: "edit"; task: Task };

const STATUS_ICONS: Record<TaskStatus, LucideIcon> = {
  todo: ListTodo,
  in_progress: PlayCircle,
  waiting: Clock3,
  done: CheckCircle2,
};

const COLUMN_ACCENT: Record<TaskStatus, string> = {
  todo: "bg-stone-400 dark:bg-stone-500",
  in_progress: "bg-indigo-500 dark:bg-indigo-400",
  waiting: "bg-amber-500 dark:bg-amber-400",
  done: "bg-emerald-500 dark:bg-emerald-400",
};

/** Acento vertical izquierdo de cada tarjeta según la prioridad. */
const PRIORITY_BAR: Record<TaskPriority, string> = {
  alta: "bg-rose-400 dark:bg-rose-400/90",
  media: "bg-amber-400 dark:bg-amber-400/90",
  baja: "bg-stone-300 dark:bg-white/20",
};

/** Tinte cálido al pasar el cursor, por categoría. */
const AREA_HOVER: Record<TaskArea, string> = {
  Trabajo:
    "hover:border-sky-200 hover:bg-sky-50/40 dark:hover:border-sky-400/30 dark:hover:bg-sky-500/[0.07]",
  Personal:
    "hover:border-emerald-200 hover:bg-emerald-50/40 dark:hover:border-emerald-400/30 dark:hover:bg-emerald-500/[0.07]",
  Proyectos:
    "hover:border-violet-200 hover:bg-violet-50/40 dark:hover:border-violet-400/30 dark:hover:bg-violet-500/[0.07]",
};

const AREA_ACCENT: Record<TaskArea, string> = {
  Trabajo: "#0ea5e9",
  Personal: "#10b981",
  Proyectos: "#8b5cf6",
};

const ICON_BTN =
  "grid h-6 w-6 shrink-0 place-items-center rounded-md text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 disabled:cursor-not-allowed disabled:opacity-30 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

const PILL_BTN =
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98]";

function statusIndex(status: TaskStatus): number {
  return TASK_STATUSES.indexOf(status);
}

function previousStatus(status: TaskStatus): TaskStatus | null {
  const index = statusIndex(status);
  return index > 0 ? TASK_STATUSES[index - 1] : null;
}

function nextStatus(status: TaskStatus): TaskStatus | null {
  const index = statusIndex(status);
  return index >= 0 && index < TASK_STATUSES.length - 1
    ? TASK_STATUSES[index + 1]
    : null;
}

const DONE_OLD_DAYS = 30;

/** Tarea hecha cuya última modificación ya pasó el umbral de días. */
function isOldDoneTask(task: Task): boolean {
  if (task.status !== "done") return false;
  const time = Date.parse(task.updated_at);
  if (Number.isNaN(time)) return false;
  return Date.now() - time > DONE_OLD_DAYS * 86_400_000;
}

/** Color de la fecha según urgencia (vencida/hoy rojo, 1-3 días ámbar). */
function dueTone(task: Task): { text: string; cls: string } | null {
  const label = taskDueText(task.due_date);
  if (!label || !task.due_date) return null;
  const diff = Math.round(
    (Date.parse(`${task.due_date}T00:00:00`) -
      Date.parse(`${todayISO()}T00:00:00`)) /
      86_400_000
  );
  const prefix = diff < 0 ? "Venció" : diff === 0 ? "" : "";
  const text = diff === 0 ? "Hoy" : prefix ? `${prefix} ${label}` : label;
  if (task.status === "done") {
    return { text, cls: "text-stone-400 dark:text-stone-500" };
  }
  if (diff <= 0) {
    return { text, cls: "font-semibold text-rose-600 dark:text-rose-300" };
  }
  if (diff <= 3) {
    return { text, cls: "font-semibold text-amber-600 dark:text-amber-300" };
  }
  return { text, cls: "text-stone-500 dark:text-stone-400" };
}

function subtaskProgress(task: Task): { done: number; total: number } | null {
  const list = task.subtasks ?? [];
  if (list.length === 0) return null;
  return { done: list.filter((item) => item.done).length, total: list.length };
}

interface DoneControls {
  /** Total de tareas hechas (sin filtros). */
  total: number;
  /** Hechas con más de 30 días en el filtro actual. */
  old: number;
  /** Cuántas están ocultas ahora mismo. */
  hidden: number;
  hideOld: boolean;
  onToggleOld: () => void;
  onClean: () => void;
}

export function KanbanPage({
  refreshKey,
  onOpenContact,
  onDataChange,
}: {
  refreshKey: number;
  onOpenContact: (id: string) => void;
  onDataChange?: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const tasksQuery = useQuery({
    queryKey: crmQueryKeys.tasks(),
    queryFn: async () => (await api.getTasks()).tasks,
  });
  const monstersQuery = useQuery({
    queryKey: crmQueryKeys.taskMonsters(),
    queryFn: async () =>
      (await api.getTaskMonsters().catch(() => ({ monsters: [] as TaskMonster[] })))
        .monsters,
  });
  const [tasks, setTasks] = useState<Task[] | null>(
    () => crmQueryClient.getQueryData<Task[]>(crmQueryKeys.tasks()) ?? null
  );
  const [monsters, setMonsters] = useState<TaskMonster[]>(() => {
    const cached = crmQueryClient.getQueryData<TaskMonster[]>(
      crmQueryKeys.taskMonsters()
    );
    return cached && cached.length > 0 ? cached : fallbackMonsters();
  });
  const [error, setError] = useState<string | null>(null);

  const [areaFilter, setAreaFilter] = useState<AreaFilter>("Todas");
  const [priorityFilter, setPriorityFilter] =
    useState<PriorityFilter>("Todas");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ViewMode>("board");
  const [density, setDensity] = useState<Density>("detailed");
  const [activeColumn, setActiveColumn] = useState<TaskStatus>("todo");
  const [modal, setModal] = useState<TaskModalState | null>(null);
  const [customizer, setCustomizer] = useState<{ area?: TaskArea } | null>(
    null
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [confirmTask, setConfirmTask] = useState<Task | null>(null);
  const [quickAddStatus, setQuickAddStatus] = useState<TaskStatus | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickSaving, setQuickSaving] = useState(false);
  const [hideOldDone, setHideOldDone] = useState(false);
  const [hideOldDoneTouched, setHideOldDoneTouched] = useState(false);
  const [confirmCleanDone, setConfirmCleanDone] = useState(false);

  /* ---------- Carga con caché instantánea ---------- */

  useEffect(() => {
    if (tasksQuery.data) setTasks(tasksQuery.data);
  }, [tasksQuery.data]);

  useEffect(() => {
    if (!monstersQuery.data) return;
    setMonsters(
      monstersQuery.data.length > 0
        ? monstersQuery.data
        : fallbackMonsters()
    );
  }, [monstersQuery.data]);

  useEffect(() => {
    if (refreshKey === 0) return;
    void queryClient.invalidateQueries({ queryKey: crmQueryKeys.tasks() });
    void queryClient.invalidateQueries({
      queryKey: crmQueryKeys.taskMonsters(),
    });
  }, [refreshKey, queryClient]);

  /** Refresco silencioso cuando cambian tareas o monstruos en otra vista. */
  const refreshSilently = useCallback(async () => {
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: crmQueryKeys.tasks() }),
        queryClient.invalidateQueries({
          queryKey: crmQueryKeys.taskMonsters(),
        }),
      ]);
    } catch {
      /* se mantiene lo que ya había */
    }
  }, [queryClient]);

  const queryError =
    tasksQuery.error instanceof Error
      ? tasksQuery.error.message
      : tasksQuery.error
        ? "No se pudo cargar el tablero"
        : null;
  const visibleError = error ?? queryError;
  const loading = tasksQuery.isPending;

  useEffect(
    () =>
      onTasksMonstersChanged(() => {
        void refreshSilently();
      }),
    [refreshSilently]
  );

  useEffect(() => {
    const onQuickNew = (event: Event) => {
      const detail = (event as CustomEvent<{ section?: string }>).detail;
      if (detail?.section === "tareas") openCreate("todo");
    };
    window.addEventListener("crm:quick-new", onQuickNew);
    return () => window.removeEventListener("crm:quick-new", onQuickNew);
    // openCreate respeta el filtro de área activo en este render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaFilter]);

  /* ---------- Derivados ---------- */

  const monsterByArea = useMemo(() => {
    const map = new Map<TaskArea, TaskMonster>();
    for (const monster of monsters) map.set(monster.area, monster);
    for (const area of TASK_AREAS) {
      if (!map.has(area)) {
        map.set(
          area,
          fallbackMonsters().find((item) => item.area === area)!
        );
      }
    }
    return map;
  }, [monsters]);

  const monsterStates = useMemo(() => {
    const all = tasks ?? [];
    return TASK_AREAS.map((area) => ({
      area,
      openCount: all.filter(
        (task) => task.area === area && task.status !== "done"
      ).length,
      mood: getMonsterMood(all, area) as MonsterMood,
    }));
  }, [tasks]);

  const looseMonsters = useMemo(
    () => getLooseMonstersCount(tasks ?? []),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (tasks ?? []).filter((task) => {
      if (areaFilter !== "Todas" && task.area !== areaFilter) return false;
      if (priorityFilter !== "Todas" && task.priority !== priorityFilter) {
        return false;
      }
      if (!term) return true;
      const haystack = [
        task.title,
        task.description,
        task.contact?.name,
        task.contact?.nickname,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [tasks, areaFilter, priorityFilter, query]);

  const oldDoneCount = useMemo(
    () => filteredTasks.filter(isOldDoneTask).length,
    [filteredTasks]
  );

  const allDoneTasks = useMemo(
    () => (tasks ?? []).filter((task) => task.status === "done"),
    [tasks]
  );

  // Si hay tareas hechas de hace más de un mes, se ocultan por defecto.
  useEffect(() => {
    if (hideOldDoneTouched || !tasks) return;
    if (tasks.some(isOldDoneTask)) setHideOldDone(true);
  }, [tasks, hideOldDoneTouched]);

  const columns = useMemo(() => {
    const map: Record<TaskStatus, Task[]> = {
      todo: [],
      in_progress: [],
      waiting: [],
      done: [],
    };
    for (const task of filteredTasks) {
      map[task.status].push(task);
    }
    if (hideOldDone) {
      map.done = map.done.filter((task) => !isOldDoneTask(task));
    }
    for (const status of TASK_STATUSES) {
      map[status].sort(
        (a, b) =>
          a.position - b.position || a.created_at.localeCompare(b.created_at)
      );
    }
    return map;
  }, [filteredTasks, hideOldDone]);

  const openCount = (tasks ?? []).filter(
    (task) => task.status !== "done"
  ).length;
  const doneCount = (tasks ?? []).filter(
    (task) => task.status === "done"
  ).length;
  const totalCount = (tasks ?? []).length;
  const overdueCount = (tasks ?? []).filter((task) => isTaskOverdue(task))
    .length;
  const progress =
    totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

  useEffect(() => {
    const firstNonEmpty = TASK_STATUSES.find(
      (status) => columns[status].length > 0
    );
    if (firstNonEmpty && columns[activeColumn].length === 0) {
      setActiveColumn(firstNonEmpty);
    }
    // Solo reacciona a cambios de filtros, no a una columna elegida a mano.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaFilter, priorityFilter, query]);

  const hasFilters =
    areaFilter !== "Todas" || priorityFilter !== "Todas" || query.trim() !== "";

  /* ---------- Acciones ---------- */

  function monsterNameForArea(area: TaskArea): string {
    return monsterByArea.get(area)?.name ?? area;
  }

  async function moveTask(
    task: Task,
    status: TaskStatus,
    options?: { focus?: boolean }
  ) {
    if (task.status === status || busyTaskId) return;
    const previous = task;
    const remainingInArea = (tasks ?? []).filter(
      (item) =>
        item.area === task.area && item.status !== "done" && item.id !== task.id
    ).length;
    setBusyTaskId(task.id);
    if (options?.focus) setActiveColumn(status);
    setError(null);
    setTasks((current) => {
      if (!current) return current;
      const nextPosition =
        current
          .filter((item) => item.status === status)
          .reduce((maximum, item) => Math.max(maximum, item.position), -1) + 1;
      return current.map((item) =>
        item.id === task.id
          ? { ...item, status, position: nextPosition }
          : item
      );
    });
    try {
      const result = await api.updateTask(task.id, { status });
      setTasks((current) =>
        current
          ? current.map((item) => (item.id === task.id ? result.task : item))
          : current
      );
      if (status === "done" && remainingInArea === 0) {
        toast.success(
          `¡${monsterNameForArea(task.area)} se calmó y ahora descansa en Plaza! ✨`
        );
      } else {
        toast.success(`Movida a «${TASK_STATUS_META[status].label}»`);
      }
      emitTasksMonstersChanged();
      void invalidateCrmQueries();
      onDataChange?.();
    } catch (err) {
      setTasks((current) =>
        current
          ? current.map((item) => (item.id === task.id ? previous : item))
          : current
      );
      const message =
        err instanceof Error ? err.message : "No se pudo mover la tarea";
      setError(message);
      toast.error(message);
    } finally {
      setBusyTaskId(null);
    }
  }

  function toggleDone(task: Task) {
    void moveTask(task, task.status === "done" ? "todo" : "done");
  }

  function handleTaskSaved(saved: Task) {
    const existed = (tasks ?? []).some((task) => task.id === saved.id);
    setTasks((current) => {
      if (!current) return [saved];
      return current.some((task) => task.id === saved.id)
        ? current.map((task) => (task.id === saved.id ? saved : task))
        : [...current, saved];
    });
    setActiveColumn(saved.status);
    setModal(null);
    emitTasksMonstersChanged();
    void invalidateCrmQueries();
    onDataChange?.();
    if (existed) toast.success("Tarea actualizada");
    else toast.success("Tarea creada");
  }

  async function deleteTask(task: Task) {
    setTasks((current) =>
      current ? current.filter((item) => item.id !== task.id) : current
    );
    setConfirmTask(null);
    try {
      await api.deleteTask(task.id);
      toast.success("Tarea eliminada");
      emitTasksMonstersChanged();
      void invalidateCrmQueries();
      onDataChange?.();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo eliminar la tarea";
      setError(message);
      toast.error(message);
      void queryClient.invalidateQueries({ queryKey: crmQueryKeys.tasks() });
    }
  }

  function toggleHideOldDone() {
    setHideOldDoneTouched(true);
    setHideOldDone((value) => !value);
  }

  async function cleanDoneTasks() {
    if (allDoneTasks.length === 0) return;
    const total = allDoneTasks.length;
    try {
      await Promise.all(allDoneTasks.map((task) => api.deleteTask(task.id)));
    } catch (err) {
      void queryClient.invalidateQueries({ queryKey: crmQueryKeys.tasks() });
      const message =
        err instanceof Error
          ? err.message
          : "No se pudieron eliminar las tareas hechas";
      setError(message);
      throw err;
    }
    setTasks((current) =>
      current ? current.filter((task) => task.status !== "done") : current
    );
    setConfirmCleanDone(false);
    toast.success(
      `${total} ${total === 1 ? "tarea hecha eliminada" : "tareas hechas eliminadas"}`
    );
    emitTasksMonstersChanged();
    void invalidateCrmQueries();
    onDataChange?.();
  }

  function openCreate(status: TaskStatus, area?: TaskArea) {
    setQuickAddStatus(null);
    setQuickTitle("");
    setModal({
      mode: "create",
      status,
      area: area ?? (areaFilter === "Todas" ? undefined : areaFilter),
    });
  }

  async function submitQuickAdd(status: TaskStatus) {
    const title = quickTitle.trim();
    if (!title || quickSaving) return;
    setQuickSaving(true);
    setError(null);
    try {
      const result = await api.createTask({
        title,
        status,
        area: areaFilter !== "Todas" ? areaFilter : "Personal",
        priority: "media",
      });
      setTasks((current) =>
        current ? [...current, result.task] : [result.task]
      );
      setQuickTitle("");
      toast.success("Tarea creada");
      emitTasksMonstersChanged();
      void invalidateCrmQueries();
      onDataChange?.();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo crear la tarea";
      setError(message);
      toast.error(message);
    } finally {
      setQuickSaving(false);
    }
  }

  function startQuickAdd(status: TaskStatus) {
    setQuickAddStatus(status);
    setQuickTitle("");
    setActiveColumn(status);
  }

  function cancelQuickAdd() {
    setQuickAddStatus(null);
    setQuickTitle("");
  }

  function handleDragStart(event: DragEvent<HTMLElement>, task: Task) {
    setDraggingId(task.id);
    event.dataTransfer.setData("text/plain", task.id);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDragOverStatus(null);
  }

  function handleDragOver(event: DragEvent<HTMLElement>, status: TaskStatus) {
    if (!draggingId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverStatus(status);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>, status: TaskStatus) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setDragOverStatus((current) => (current === status ? null : current));
  }

  function handleDrop(event: DragEvent<HTMLElement>, status: TaskStatus) {
    event.preventDefault();
    const id = draggingId ?? event.dataTransfer.getData("text/plain");
    setDraggingId(null);
    setDragOverStatus(null);
    const task = tasks?.find((item) => item.id === id);
    if (task) void moveTask(task, status, { focus: true });
  }

  function clearFilters() {
    setAreaFilter("Todas");
    setPriorityFilter("Todas");
    setQuery("");
  }

  if (loading && !tasks) {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="h-3 w-24 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
          <div className="h-7 w-40 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
        </div>
        <SkeletonKanban />
      </div>
    );
  }

  if (!tasks) {
    return (
      <ErrorBanner
        message={visibleError ?? "No se pudo cargar el tablero"}
        onRetry={() => {
          setError(null);
          void tasksQuery.refetch();
          void monstersQuery.refetch();
        }}
      />
    );
  }

  const doneControls: DoneControls = {
    total: allDoneTasks.length,
    old: oldDoneCount,
    hidden: hideOldDone ? oldDoneCount : 0,
    hideOld: hideOldDone,
    onToggleOld: toggleHideOldDone,
    onClean: () => setConfirmCleanDone(true),
  };

  const columnProps = {
    doneControls,
    density,
    draggingId,
    busyTaskId,
    monsterByArea,
    onEdit: (task: Task) => setModal({ mode: "edit", task }),
    onDelete: setConfirmTask,
    onToggleDone: toggleDone,
    onMove: (task: Task, status: TaskStatus) =>
      void moveTask(task, status, { focus: true }),
    onOpenContact,
    onDragStart: handleDragStart,
    onDragEnd: handleDragEnd,
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDrop: handleDrop,
  };

  return (
    <div className="space-y-3.5">
      <PageHeader
        eyebrow="Tablero"
        badge={
          <>
            <button
              type="button"
              onClick={() => {
                window.location.hash = "#/plaza";
              }}
              title="Ver los monstruos en la Plaza"
              className={cx(
                PILL_BTN,
                "border",
                looseMonsters > 0
                  ? "border-amber-200/80 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                  : "border-emerald-200/80 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
              )}
            >
              <span
                className={cx(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  looseMonsters > 0 ? "bg-amber-500" : "bg-emerald-500"
                )}
              />
              {looseMonsters === 0
                ? "Plaza en calma →"
                : looseMonsters === 1
                  ? "1 monstruo suelto en Plaza →"
                  : `${looseMonsters} monstruos sueltos en Plaza →`}
            </button>
            {overdueCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25">
                <AlertTriangle className="h-3 w-3" />
                {overdueCount} {overdueCount === 1 ? "vencida" : "vencidas"}
              </span>
            )}
          </>
        }
        title="Tareas"
        subtitle={`${openCount} ${openCount === 1 ? "abierta" : "abiertas"} · ${doneCount} ${doneCount === 1 ? "hecha" : "hechas"}`}
        actions={
          <>
            <button
              type="button"
              onClick={() => setCustomizer({})}
              className={cx(btnSecondary, "gap-1.5 px-3 py-1.5 text-xs")}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Personalizar monstruos</span>
              <span className="sm:hidden">Monstruos</span>
            </button>
            <button
              type="button"
              onClick={() => openCreate("todo")}
              className={cx(btnPrimary, "gap-1.5 px-3 py-1.5 text-xs")}
            >
              <Plus className="h-3.5 w-3.5" />
              Nueva tarea
            </button>
          </>
        }
      />

      <div className="-mt-1.5 flex items-center gap-2 px-0.5">
        <span className="h-1.5 w-[140px] overflow-hidden rounded-full bg-stone-200/80 dark:bg-white/[0.09]">
          <span
            className="block h-full rounded-full bg-emerald-500 transition-[width] duration-500 motion-reduce:transition-none dark:bg-emerald-400"
            style={{ width: `${progress}%` }}
          />
        </span>
        <span className="text-[10px] font-bold tabular-nums text-stone-400 dark:text-stone-500">
          {progress}% completado
        </span>
      </div>

      {visibleError && (
        <ErrorBanner
          message={visibleError}
          onRetry={() => {
            setError(null);
            void tasksQuery.refetch();
            void monstersQuery.refetch();
          }}
        />
      )}

      {/* Estantería de monstruos */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setAreaFilter("Todas")}
          aria-pressed={areaFilter === "Todas"}
          className={cx(
            "group flex min-h-[76px] items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.99]",
            areaFilter === "Todas"
              ? "border-indigo-300 bg-indigo-50/60 ring-1 ring-indigo-200 dark:border-indigo-400/40 dark:bg-indigo-500/10 dark:ring-indigo-400/25"
              : "border-stone-200/75 bg-white/95 hover:border-stone-300 hover:shadow-sm dark:border-white/[0.08] dark:bg-[#211F1C] dark:hover:border-white/[0.16]"
          )}
        >
          <span
            className={cx(
              "grid h-[46px] w-[46px] shrink-0 place-items-center rounded-2xl",
              areaFilter === "Todas"
                ? "bg-indigo-600 text-white dark:bg-indigo-500"
                : "bg-stone-100 text-stone-500 dark:bg-white/[0.07] dark:text-stone-300"
            )}
          >
            <LayoutGrid className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-bold text-stone-800 dark:text-stone-100">
              Todas las tareas
            </span>
            <span className="block truncate text-[11px] text-stone-500 dark:text-stone-400">
              {openCount} {openCount === 1 ? "abierta" : "abiertas"} en total
            </span>
          </span>
          <span className="shrink-0 self-start text-lg font-bold tabular-nums text-stone-300 dark:text-stone-600">
            {totalCount}
          </span>
        </button>

        {monsterStates.map(({ area, openCount: areaOpen, mood }) => {
          const monster = monsterByArea.get(area)!;
          const moodMeta = MONSTER_MOOD_META[mood];
          const active = areaFilter === area;
          return (
            <div
              key={area}
              className={cx(
                "group relative flex min-h-[76px] items-center gap-2.5 overflow-hidden rounded-2xl border px-3 py-2.5 transition",
                active
                  ? "border-indigo-300 bg-indigo-50/60 ring-1 ring-indigo-200 dark:border-indigo-400/40 dark:bg-indigo-500/10 dark:ring-indigo-400/25"
                  : "border-stone-200/75 bg-white/95 hover:border-stone-300 hover:shadow-sm dark:border-white/[0.08] dark:bg-[#211F1C] dark:hover:border-white/[0.16]"
              )}
            >
              <button
                type="button"
                onClick={() => setAreaFilter(area)}
                aria-pressed={active}
                aria-label={`Ver solo las tareas de ${area} (${areaOpen})`}
                className="absolute inset-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400"
              />
              <MonsterAvatar
                recipe={monster.avatar_recipe}
                area={area}
                name={monster.name}
                size={46}
                animated={mood !== "calm"}
                mood={mood}
                className="pointer-events-none"
              />
              <div className="pointer-events-none min-w-0 flex-1">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: AREA_ACCENT[area] }}
                  />
                  {area}
                </p>
                <p className="truncate text-[13px] font-bold text-stone-800 dark:text-stone-100">
                  {monster.name}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1">
                  <span
                    className={cx(
                      "inline-flex items-center rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ring-1 ring-inset",
                      moodMeta.badgeCls
                    )}
                  >
                    {moodMeta.label}
                  </span>
                  <span className="text-[10px] font-medium text-stone-500 dark:text-stone-400">
                    {areaOpen === 0
                      ? "dormido"
                      : `${areaOpen} ${areaOpen === 1 ? "abierta" : "abiertas"}`}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizer({ area })}
                aria-label={`Personalizar monstruo de ${area}`}
                title={`Personalizar a ${monster.name}`}
                className="absolute right-1 top-1 z-10 grid h-6 w-6 place-items-center rounded-lg bg-white/85 text-stone-400 shadow-sm ring-1 ring-stone-200/70 transition hover:text-stone-700 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 dark:bg-[#2A2723]/90 dark:text-stone-400 dark:ring-white/[0.1] dark:hover:text-stone-100"
              >
                <Pencil className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Controles ligeros */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
        <div className="relative w-full min-w-0 sm:max-w-[280px] sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar tareas…"
            aria-label="Buscar tareas"
            className={cx(
              inputCls,
              "border-transparent bg-stone-100/80 py-1.5 pl-9 pr-9 shadow-none focus:bg-white dark:border-transparent dark:bg-white/[0.05] dark:focus:bg-[#2A2723]"
            )}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpiar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-400 transition hover:bg-stone-200/60 hover:text-stone-600 dark:hover:bg-white/[0.1] dark:hover:text-stone-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <div className="relative flex min-w-0 flex-1 items-center sm:flex-none">
            <Flag className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-stone-400 dark:text-stone-500" />
            <select
              value={priorityFilter}
              onChange={(event) =>
                setPriorityFilter(event.target.value as PriorityFilter)
              }
              aria-label="Filtrar por prioridad"
              className={cx(
                inputCls,
                "min-w-0 py-1.5 pl-7 pr-6 text-[12px] font-semibold sm:w-[11.5rem]"
              )}
            >
              <option value="Todas">Prioridad: Todas</option>
              {TASK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  Prioridad: {priority === "alta" ? "Alta" : priority === "media" ? "Media" : "Baja"}
                </option>
              ))}
            </select>
          </div>
          <ViewToggle view={view} onChange={setView} />
          {view === "board" && (
            <DensityToggle density={density} onChange={setDensity} />
          )}
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="Tu tablero está vacío"
          description="Crea tu primera tarea y despierta a los monstruos: Trabajo, Personal y Proyectos te esperan en la Plaza."
          action={
            <button
              type="button"
              onClick={() => openCreate("todo")}
              className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
            >
              <Plus className="h-3.5 w-3.5" />
              Nueva tarea
            </button>
          }
        />
      ) : filteredTasks.length === 0 && hasFilters ? (
        <EmptyState
          icon={Search}
          title="Sin tareas con estos filtros"
          description="Prueba con otra categoría, prioridad o búsqueda."
          action={
            <button
              type="button"
              onClick={clearFilters}
              className={cx(btnPrimary, "px-3 py-1.5 text-xs")}
            >
              Limpiar filtros
            </button>
          }
        />
      ) : view === "list" ? (
        <TaskList
          columns={columns}
          busyTaskId={busyTaskId}
          monsterByArea={monsterByArea}
          onEdit={(task) => setModal({ mode: "edit", task })}
          onDelete={setConfirmTask}
          onToggleDone={toggleDone}
          onMove={(task, status) => void moveTask(task, status, { focus: true })}
          onOpenContact={onOpenContact}
          onAdd={(status) => openCreate(status)}
          doneControls={doneControls}
        />
      ) : (
        <>
          <div className="xl:hidden">
            <div className="grid grid-cols-4 gap-1 rounded-2xl bg-stone-100/70 p-1 dark:bg-white/[0.05]">
              {TASK_STATUSES.map((status) => {
                const meta = TASK_STATUS_META[status];
                const active = activeColumn === status;
                return (
                  <button
                    key={status}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveColumn(status)}
                    className={cx(
                      "flex min-w-0 flex-col items-center gap-0.5 rounded-xl px-0.5 py-2 text-[10px] font-semibold transition active:scale-[0.98]",
                      active
                        ? "bg-indigo-600 text-white shadow-sm dark:bg-indigo-500"
                        : "text-stone-500 hover:bg-white/70 dark:text-stone-400 dark:hover:bg-white/[0.06]"
                    )}
                  >
                    <span className="w-full truncate text-center leading-tight">
                      {meta.label}
                    </span>
                    <span
                      className={cx(
                        "rounded-full px-1.5 text-[9px] font-bold tabular-nums",
                        active
                          ? "bg-white/20 text-white"
                          : "bg-white/70 text-stone-500 dark:bg-white/[0.08] dark:text-stone-300"
                      )}
                    >
                      {columns[status].length}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5">
              <KanbanColumn
                status={activeColumn}
                tasks={columns[activeColumn]}
                dragOver={dragOverStatus === activeColumn}
                quickAdd={quickAddStatus === activeColumn}
                quickTitle={quickTitle}
                quickSaving={quickSaving}
                onQuickTitleChange={setQuickTitle}
                onQuickSubmit={() => void submitQuickAdd(activeColumn)}
                onQuickMore={() => openCreate(activeColumn)}
                onQuickCancel={cancelQuickAdd}
                onStartAdd={() => startQuickAdd(activeColumn)}
                {...columnProps}
              />
            </div>
          </div>

          <div className="hidden gap-2.5 xl:grid xl:grid-cols-4">
            {TASK_STATUSES.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                tasks={columns[status]}
                dragOver={dragOverStatus === status}
                quickAdd={quickAddStatus === status}
                quickTitle={quickAddStatus === status ? quickTitle : ""}
                quickSaving={quickSaving}
                onQuickTitleChange={setQuickTitle}
                onQuickSubmit={() => void submitQuickAdd(status)}
                onQuickMore={() => openCreate(status)}
                onQuickCancel={cancelQuickAdd}
                onStartAdd={() => startQuickAdd(status)}
                {...columnProps}
              />
            ))}
          </div>
        </>
      )}

      {modal && (
        <TaskModal
          task={modal.mode === "edit" ? modal.task : null}
          defaults={
            modal.mode === "create"
              ? { status: modal.status, area: modal.area }
              : undefined
          }
          onClose={() => setModal(null)}
          onSaved={handleTaskSaved}
        />
      )}

      {customizer && (
        <MonsterCustomizerModal
          monsters={monsters}
          initialArea={customizer.area}
          onClose={() => setCustomizer(null)}
          onUpdated={(monster: TaskMonster) => {
            setMonsters((current) =>
              current.map((item) =>
                item.area === monster.area ? monster : item
              )
            );
            emitTasksMonstersChanged();
            void invalidateCrmQueries();
            onDataChange?.();
          }}
        />
      )}

      {confirmCleanDone && (
        <ConfirmDialog
          title="Limpiar tareas hechas"
          confirmLabel="Eliminar hechas"
          description={
            <>
              ¿Eliminar las <strong>{allDoneTasks.length} tareas</strong> de la
              columna «Hecho»? Esta acción no se puede deshacer.
            </>
          }
          onClose={() => setConfirmCleanDone(false)}
          onConfirm={cleanDoneTasks}
        />
      )}

      {confirmTask && (
        <ConfirmDialog
          title="Eliminar tarea"
          confirmLabel="Eliminar tarea"
          description={
            <>
              Vas a eliminar <strong>{confirmTask.title}</strong> del tablero.
            </>
          }
          onClose={() => setConfirmTask(null)}
          onConfirm={() => deleteTask(confirmTask)}
        />
      )}
    </div>
  );
}

/* ---------- Tablero ---------- */

function DoneColumnControls({ controls }: { controls: DoneControls }) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {controls.old > 0 && (
        <button
          type="button"
          onClick={controls.onToggleOld}
          aria-label={
            controls.hideOld
              ? "Mostrar tareas antiguas"
              : "Ocultar tareas de más de 30 días"
          }
          title={controls.hideOld ? "Mostrar antiguas" : "Ocultar +30 días"}
          className={cx(
            ICON_BTN,
            controls.hideOld &&
              "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
          )}
        >
          {controls.hideOld ? (
            <EyeOff className="h-3 w-3" />
          ) : (
            <Eye className="h-3 w-3" />
          )}
        </button>
      )}
      {controls.total > 0 && (
        <button
          type="button"
          onClick={controls.onClean}
          aria-label="Eliminar tareas hechas"
          title="Limpiar hechas"
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:text-stone-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
        >
          <Archive className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function KanbanColumn({
  status,
  tasks,
  density,
  draggingId,
  busyTaskId,
  dragOver,
  quickAdd,
  quickTitle,
  quickSaving,
  onQuickTitleChange,
  onQuickSubmit,
  onQuickMore,
  onQuickCancel,
  onStartAdd,
  doneControls,
  monsterByArea,
  onEdit,
  onDelete,
  onToggleDone,
  onMove,
  onOpenContact,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  status: TaskStatus;
  tasks: Task[];
  density: Density;
  draggingId: string | null;
  busyTaskId: string | null;
  dragOver: boolean;
  quickAdd: boolean;
  quickTitle: string;
  quickSaving: boolean;
  onQuickTitleChange: (value: string) => void;
  onQuickSubmit: () => void;
  onQuickMore: () => void;
  onQuickCancel: () => void;
  onStartAdd: () => void;
  doneControls: DoneControls;
  monsterByArea: Map<TaskArea, TaskMonster>;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleDone: (task: Task) => void;
  onMove: (task: Task, status: TaskStatus) => void;
  onOpenContact: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, task: Task) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLElement>, status: TaskStatus) => void;
  onDragLeave: (event: DragEvent<HTMLElement>, status: TaskStatus) => void;
  onDrop: (event: DragEvent<HTMLElement>, status: TaskStatus) => void;
}) {
  const meta = TASK_STATUS_META[status];
  const Icon = STATUS_ICONS[status];

  return (
    <section
      onDragOver={(event) => onDragOver(event, status)}
      onDragLeave={(event) => onDragLeave(event, status)}
      onDrop={(event) => onDrop(event, status)}
      className={cx(
        "flex min-h-[260px] flex-col rounded-2xl p-1.5 transition xl:min-h-[380px]",
        dragOver
          ? "bg-indigo-50/70 ring-2 ring-indigo-400/50 dark:bg-indigo-500/[0.09] dark:ring-indigo-400/40"
          : "bg-stone-100/50 dark:bg-white/[0.025]"
      )}
    >
      <div className="flex items-center gap-1.5 px-1 pb-1.5">
        <span
          className={cx("h-1.5 w-1.5 shrink-0 rounded-full", COLUMN_ACCENT[status])}
        />
        <span className={cx("grid h-5 w-5 place-items-center rounded-md", meta.soft)}>
          <Icon className="h-3 w-3" />
        </span>
        <h2 className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
          {meta.label}
        </h2>
        <span className="shrink-0 rounded-full bg-white/80 px-1.5 text-[10px] font-bold tabular-nums text-stone-500 dark:bg-white/[0.08] dark:text-stone-300">
          {tasks.length}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          {status === "done" && <DoneColumnControls controls={doneControls} />}
          <button
            type="button"
            onClick={onStartAdd}
            aria-label={`Añadir tarea en ${meta.label}`}
            title="Añadir tarea"
            className={ICON_BTN}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {status === "done" && doneControls.hidden > 0 && (
        <button
          type="button"
          onClick={doneControls.onToggleOld}
          title="Mostrar tareas antiguas"
          className="mb-1.5 self-start rounded-full bg-stone-200/70 px-2 py-0.5 text-[10px] font-semibold text-stone-500 transition hover:bg-stone-300/70 hover:text-stone-700 dark:bg-white/[0.08] dark:text-stone-400 dark:hover:bg-white/[0.12] dark:hover:text-stone-200"
        >
          +{doneControls.hidden} ocultas
        </button>
      )}

      <div
        className={cx(
          "flex-1",
          density === "compact" ? "space-y-1.5" : "space-y-2"
        )}
      >
        {tasks.length === 0 ? (
          <p className="px-1.5 py-3 text-[11px] text-stone-400 dark:text-stone-500">
            Sin tareas
          </p>
        ) : (
          tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              density={density}
              monster={monsterByArea.get(task.area) ?? null}
              dragging={draggingId === task.id}
              busy={busyTaskId === task.id}
              dragDisabled={busyTaskId !== null}
              onEdit={onEdit}
              onDelete={onDelete}
              onToggleDone={onToggleDone}
              onMove={onMove}
              onOpenContact={onOpenContact}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ))
        )}
      </div>

      {quickAdd && (
        <QuickAddForm
          title={quickTitle}
          saving={quickSaving}
          onChange={onQuickTitleChange}
          onSubmit={onQuickSubmit}
          onMore={onQuickMore}
          onCancel={onQuickCancel}
        />
      )}
    </section>
  );
}

function TaskCard({
  task,
  density,
  monster,
  dragging,
  busy,
  dragDisabled,
  onEdit,
  onDelete,
  onToggleDone,
  onMove,
  onOpenContact,
  onDragStart,
  onDragEnd,
}: {
  task: Task;
  density: Density;
  monster: TaskMonster | null;
  dragging: boolean;
  busy: boolean;
  dragDisabled: boolean;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleDone: (task: Task) => void;
  onMove: (task: Task, status: TaskStatus) => void;
  onOpenContact: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, task: Task) => void;
  onDragEnd: () => void;
}) {
  const done = task.status === "done";
  const overdue = !done && isTaskOverdue(task);
  const due = dueTone(task);
  const compact = density === "compact";
  const sub = subtaskProgress(task);
  const subPct = sub ? Math.round((sub.done / sub.total) * 100) : 0;
  const urgent = task.priority === "alta" || overdue;
  const toggleRef = useRef(onToggleDone);
  toggleRef.current = onToggleDone;
  const [completing, setCompleting] = useState(false);

  function handleToggle() {
    if (busy) return;
    if (done) {
      onToggleDone(task);
      return;
    }
    if (completing) return;
    // Micro-transición: el check se rellena y el título se tacha antes de mover.
    setCompleting(true);
    window.setTimeout(() => {
      setCompleting(false);
      toggleRef.current(task);
    }, 280);
  }

  const visualDone = done || completing;

  return (
    <article
      draggable={!dragDisabled}
      onDragStart={(event) => onDragStart(event, task)}
      onDragEnd={onDragEnd}
      aria-busy={busy}
      className={cx(
        "group relative cursor-grab overflow-hidden rounded-xl border border-stone-200/70 bg-white py-2 pl-[9px] pr-2 shadow-[0_1px_2px_rgba(68,44,20,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-white/[0.07] dark:bg-[#25221E]",
        AREA_HOVER[task.area],
        done && "opacity-70 hover:opacity-100",
        dragging && "opacity-40",
        busy && "opacity-70"
      )}
    >
      <span
        className={cx(
          "absolute inset-y-0 left-0 w-[3px]",
          PRIORITY_BAR[task.priority]
        )}
        aria-hidden="true"
      />

      <div className="flex items-start gap-2">
        <DoneToggle
          done={visualDone}
          busy={busy}
          onToggle={handleToggle}
        />

        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`Editar ${task.title}`}
          className="min-w-0 flex-1 rounded-lg pr-[78px] text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 sm:pr-[80px]"
        >
          <p
            className={cx(
              "break-words font-semibold transition-[color,text-decoration-color] duration-200",
              compact ? "text-[12.5px] leading-5" : "text-[13px] leading-5",
              visualDone
                ? "text-stone-400 line-through decoration-stone-400 dark:text-stone-500"
                : "text-stone-900 dark:text-[#F5F2ED]"
            )}
          >
            {task.title}
          </p>

          {!compact && task.description && (
            <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-[1.45] text-stone-500 dark:text-stone-400">
              {task.description}
            </p>
          )}

          {sub && (
            <span className="mt-1.5 flex items-center gap-1.5">
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-stone-200/80 dark:bg-white/[0.1]">
                <span
                  className={cx(
                    "block h-full rounded-full transition-[width] duration-300",
                    sub.done === sub.total
                      ? "bg-emerald-500 dark:bg-emerald-400"
                      : "bg-indigo-500 dark:bg-indigo-400"
                  )}
                  style={{ width: `${subPct}%` }}
                />
              </span>
              <span className="shrink-0 text-[9.5px] font-bold tabular-nums text-stone-500 dark:text-stone-400">
                {sub.done}/{sub.total}
              </span>
            </span>
          )}
        </button>
      </div>

      {/* Píldora flotante de acciones rápidas */}
      <div className="absolute right-1 top-1 z-10 flex items-center gap-0.5 rounded-full bg-white/95 px-1 py-0.5 shadow-sm ring-1 ring-stone-200/80 backdrop-blur transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 dark:bg-[#2A2723]/95 dark:ring-white/[0.1]">
        <MoveButtons task={task} busy={busy} onMove={onMove} compact />
        <button
          type="button"
          onClick={() => onEdit(task)}
          disabled={busy}
          aria-label={`Editar ${task.title}`}
          title="Editar"
          className={cx(
            "grid h-5 w-5 place-items-center rounded-full text-stone-400 transition hover:bg-indigo-50 hover:text-indigo-600 dark:text-stone-400 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
          )}
        >
          <Pencil className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          disabled={busy}
          aria-label={`Eliminar ${task.title}`}
          title="Eliminar"
          className="grid h-5 w-5 place-items-center rounded-full text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:text-stone-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
        >
          {busy ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Trash2 className="h-3 w-3" />
          )}
        </button>
      </div>

      {/* Pie compacto de una sola línea */}
      <div className="mt-1.5 flex items-center justify-between gap-1.5 pl-[26px]">
        <span
          className={cx(
            "inline-flex min-w-0 items-center gap-1 rounded-full bg-stone-50/90 py-[1px] pl-[2px] pr-1.5 text-[10px] font-semibold text-stone-600 ring-1 ring-inset ring-stone-200/80 dark:bg-white/[0.05] dark:text-stone-300 dark:ring-white/[0.08]",
            urgent && !done && "animate-pulse"
          )}
          title={monster ? `${monster.name} · ${task.area}` : task.area}
        >
          <MonsterAvatar
            recipe={monster?.avatar_recipe}
            area={task.area}
            size={16}
            name={monster?.name}
          />
          <span className="truncate">{monster?.name ?? task.area}</span>
        </span>

        <span className="flex shrink-0 items-center gap-1.5">
          {due && (
            <span
              className={cx(
                "inline-flex items-center gap-0.5 text-[10px]",
                due.cls
              )}
            >
              <CalendarClock className="h-2.5 w-2.5" />
              {due.text}
            </span>
          )}
          {task.contact && (
            <button
              type="button"
              onClick={() => onOpenContact(task.contact!.id)}
              aria-label={`Abrir ficha de ${task.contact.name}`}
              title={task.contact.name}
              className="rounded-full transition hover:ring-2 hover:ring-indigo-200 dark:hover:ring-indigo-400/40"
            >
              <Avatar
                name={task.contact.name}
                avatar={task.contact.avatar}
                circle={task.contact.circle}
                size="xs"
              />
            </button>
          )}
        </span>
      </div>
    </article>
  );
}

function DoneToggle({
  done,
  busy,
  onToggle,
}: {
  done: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      disabled={busy}
      aria-label={done ? "Reabrir tarea" : "Marcar como hecha"}
      title={done ? "Reabrir tarea" : "Marcar como hecha"}
      className={cx(
        "mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 transition-[background-color,border-color,transform] duration-300 active:scale-90",
        done
          ? "scale-105 border-emerald-500 bg-emerald-500 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-stone-950"
          : "border-stone-300 bg-white hover:border-emerald-500 hover:bg-emerald-50 dark:border-white/25 dark:bg-transparent dark:hover:border-emerald-400 dark:hover:bg-emerald-500/15"
      )}
    >
      <Check
        className={cx(
          "h-3 w-3 transition-opacity duration-200",
          done ? "opacity-100" : "opacity-0"
        )}
        strokeWidth={3.5}
      />
    </button>
  );
}

function MoveButtons({
  task,
  busy,
  onMove,
  compact = false,
}: {
  task: Task;
  busy: boolean;
  onMove: (task: Task, status: TaskStatus) => void;
  compact?: boolean;
}) {
  const prev = previousStatus(task.status);
  const next = nextStatus(task.status);
  const base = compact
    ? "grid h-5 w-5 place-items-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 disabled:cursor-not-allowed disabled:opacity-25 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
    : ICON_BTN;
  return (
    <>
      <button
        type="button"
        onClick={() => prev && onMove(task, prev)}
        disabled={busy || !prev}
        aria-label={
          prev ? `Mover a ${TASK_STATUS_META[prev].label}` : "Primera columna"
        }
        title={prev ? `Mover a «${TASK_STATUS_META[prev].label}»` : undefined}
        className={base}
      >
        <ChevronLeft className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => next && onMove(task, next)}
        disabled={busy || !next}
        aria-label={
          next ? `Mover a ${TASK_STATUS_META[next].label}` : "Última columna"
        }
        title={next ? `Mover a «${TASK_STATUS_META[next].label}»` : undefined}
        className={base}
      >
        <ChevronRight className="h-3 w-3" />
      </button>
    </>
  );
}

function QuickAddForm({
  title,
  saving,
  onChange,
  onSubmit,
  onMore,
  onCancel,
}: {
  title: string;
  saving: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onMore: () => void;
  onCancel: () => void;
}) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-2 rounded-xl border border-stone-200 bg-white p-2 shadow-sm dark:border-white/[0.12] dark:bg-[#25221E]"
    >
      <input
        autoFocus
        value={title}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        placeholder="Título de la tarea…"
        aria-label="Título de la nueva tarea"
        className="w-full bg-transparent text-base font-medium text-stone-900 outline-none placeholder:text-stone-400 sm:text-[13px] dark:text-[#F5F2ED] dark:placeholder:text-stone-500"
      />
      <div className="mt-1.5 flex items-center gap-1">
        <button
          type="submit"
          disabled={!title.trim() || saving}
          className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          {saving ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Plus className="h-3 w-3" />
          )}
          Añadir
        </button>
        <button
          type="button"
          onClick={onMore}
          className="rounded-md px-1.5 py-1 text-[11px] font-semibold text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
        >
          Más opciones
        </button>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancelar"
          title="Cancelar"
          className={cx(ICON_BTN, "ml-auto")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </form>
  );
}

/* ---------- Vista de lista ---------- */

function TaskList({
  columns,
  busyTaskId,
  monsterByArea,
  onEdit,
  onDelete,
  onToggleDone,
  onMove,
  onOpenContact,
  onAdd,
  doneControls,
}: {
  columns: Record<TaskStatus, Task[]>;
  doneControls: DoneControls;
  busyTaskId: string | null;
  monsterByArea: Map<TaskArea, TaskMonster>;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleDone: (task: Task) => void;
  onMove: (task: Task, status: TaskStatus) => void;
  onOpenContact: (id: string) => void;
  onAdd: (status: TaskStatus) => void;
}) {
  return (
    <div className="space-y-3">
      {TASK_STATUSES.map((status) => {
        const list = columns[status];
        const hideEmptyDone = status === "done" && doneControls.hidden > 0;
        if (list.length === 0 && !hideEmptyDone) return null;
        const meta = TASK_STATUS_META[status];
        const Icon = STATUS_ICONS[status];
        return (
          <section
            key={status}
            className="overflow-hidden rounded-2xl border border-stone-200/70 bg-white/95 dark:border-white/[0.08] dark:bg-[#211F1C]"
          >
            <div className="flex items-center gap-1.5 border-b border-stone-200/60 px-3 py-2 dark:border-white/[0.06]">
              <span
                className={cx(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  COLUMN_ACCENT[status]
                )}
              />
              <span
                className={cx(
                  "grid h-5 w-5 place-items-center rounded-md",
                  meta.soft
                )}
              >
                <Icon className="h-3 w-3" />
              </span>
              <h2 className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                {meta.label}
              </h2>
              <span className="rounded-full bg-stone-100 px-1.5 text-[10px] font-bold tabular-nums text-stone-500 dark:bg-white/[0.08] dark:text-stone-300">
                {list.length}
              </span>
              <div className="ml-auto flex items-center gap-0.5">
                {status === "done" && (
                  <DoneColumnControls controls={doneControls} />
                )}
                <button
                  type="button"
                  onClick={() => onAdd(status)}
                  aria-label={`Añadir tarea en ${meta.label}`}
                  title="Añadir tarea"
                  className={ICON_BTN}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {list.length === 0 ? (
              <p className="px-3 py-3 text-[11px] text-stone-400 dark:text-stone-500">
                Las tareas hechas de hace más de {DONE_OLD_DAYS} días están
                ocultas.
              </p>
            ) : (
              <ul className="divide-y divide-stone-200/60 dark:divide-white/[0.06]">
                {list.map((task) => (
                  <li key={task.id}>
                    <TaskRow
                      task={task}
                      monster={monsterByArea.get(task.area) ?? null}
                      busy={busyTaskId === task.id}
                      onEdit={onEdit}
                      onDelete={onDelete}
                      onToggleDone={onToggleDone}
                      onMove={onMove}
                      onOpenContact={onOpenContact}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function TaskRow({
  task,
  monster,
  busy,
  onEdit,
  onDelete,
  onToggleDone,
  onMove,
  onOpenContact,
}: {
  task: Task;
  monster: TaskMonster | null;
  busy: boolean;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleDone: (task: Task) => void;
  onMove: (task: Task, status: TaskStatus) => void;
  onOpenContact: (id: string) => void;
}) {
  const done = task.status === "done";
  const due = dueTone(task);
  const sub = subtaskProgress(task);

  return (
    <div
      className={cx(
        "relative flex items-start gap-2.5 py-2.5 pl-3.5 pr-3 transition hover:bg-stone-50 dark:hover:bg-white/[0.03]",
        done && "opacity-70 hover:opacity-100"
      )}
    >
      <span
        className={cx(
          "absolute inset-y-0 left-0 w-[3px]",
          PRIORITY_BAR[task.priority]
        )}
        aria-hidden="true"
      />
      <DoneToggle done={done} busy={busy} onToggle={() => onToggleDone(task)} />

      <button
        type="button"
        onClick={() => onEdit(task)}
        className="min-w-0 flex-1 text-left"
        aria-label={`Editar ${task.title}`}
      >
        <span
          className={cx(
            "block break-words text-[13px] font-semibold leading-5",
            done
              ? "text-stone-400 line-through dark:text-stone-500"
              : "text-stone-900 dark:text-[#F5F2ED]"
          )}
        >
          {task.title}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-stone-50 py-[1px] pl-[2px] pr-1.5 text-[10px] font-semibold text-stone-600 ring-1 ring-inset ring-stone-200/80 dark:bg-white/[0.05] dark:text-stone-300 dark:ring-white/[0.08]">
            <MonsterAvatar
              recipe={monster?.avatar_recipe}
              area={task.area}
              size={16}
              name={monster?.name}
            />
            <span className="max-w-[110px] truncate">
              {monster?.name ?? task.area}
            </span>
          </span>
          {sub && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold tabular-nums text-stone-500 dark:text-stone-400">
              {sub.done}/{sub.total}
            </span>
          )}
          {due && (
            <span className={cx("inline-flex items-center gap-1 text-[10px]", due.cls)}>
              <CalendarClock className="h-2.5 w-2.5" />
              {due.text}
            </span>
          )}
          {task.contact && (
            <span className="inline-flex items-center gap-1 text-[10px] text-stone-500 dark:text-stone-400">
              <Avatar
                name={task.contact.name}
                avatar={task.contact.avatar}
                circle={task.contact.circle}
                size="xs"
              />
              <span className="max-w-[120px] truncate">
                {task.contact.name}
              </span>
            </span>
          )}
        </span>
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        {task.contact && (
          <button
            type="button"
            onClick={() => onOpenContact(task.contact!.id)}
            aria-label={`Abrir ficha de ${task.contact.name}`}
            title="Abrir ficha del contacto"
            className={cx(ICON_BTN, "hidden sm:grid")}
          >
            <Users className="h-3.5 w-3.5" />
          </button>
        )}
        <MoveButtons task={task} busy={busy} onMove={onMove} />
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`Editar ${task.title}`}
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
          onClick={() => onDelete(task)}
          aria-label={`Eliminar ${task.title}`}
          title="Eliminar"
          className={cx(
            ICON_BTN,
            "hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
          )}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

/* ---------- Controles ---------- */

function ViewToggle({
  view,
  onChange,
}: {
  view: ViewMode;
  onChange: (view: ViewMode) => void;
}) {
  return (
    <div
      className="inline-flex shrink-0 rounded-full bg-stone-100/80 p-0.5 dark:bg-white/[0.06]"
      role="group"
      aria-label="Vista de las tareas"
    >
      {(
        [
          { key: "board", label: "Tablero", icon: LayoutGrid },
          { key: "list", label: "Lista", icon: List },
        ] as const
      ).map((option) => {
        const active = view === option.key;
        const Icon = option.icon;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.key)}
            title={option.label}
            className={cx(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.98]",
              active
                ? "bg-white text-stone-900 shadow-sm dark:bg-[#2A2723] dark:text-[#F5F2ED]"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function DensityToggle({
  density,
  onChange,
}: {
  density: Density;
  onChange: (density: Density) => void;
}) {
  return (
    <div
      className="hidden shrink-0 rounded-full bg-stone-100/80 p-0.5 sm:inline-flex dark:bg-white/[0.06]"
      role="group"
      aria-label="Densidad de las tarjetas"
    >
      {(
        [
          { key: "detailed", label: "Detallado" },
          { key: "compact", label: "Compacto" },
        ] as const
      ).map((option) => {
        const active = density === option.key;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.key)}
            className={cx(
              "rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.98]",
              active
                ? "bg-white text-stone-900 shadow-sm dark:bg-[#2A2723] dark:text-[#F5F2ED]"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
