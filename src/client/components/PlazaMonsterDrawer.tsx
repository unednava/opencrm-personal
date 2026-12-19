import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ListTodo,
  Loader2,
  Moon,
  Sparkles,
  X,
} from "lucide-react";
import type { Task, TaskMonster } from "../../shared/types";
import {
  MONSTER_MOOD_META,
  emitTasksMonstersChanged,
} from "../lib/clayMonster";
import type { PlazaMonsterAgent } from "../lib/plazaEngine";
import { api } from "../lib/api";
import {
  TASK_AREA_META,
  TASK_PRIORITY_META,
  isTaskOverdue,
  taskDueText,
} from "../lib/tasks";
import { btnPrimary, btnSecondary, cx } from "../lib/ui";
import { useToast } from "../lib/toast";
import { MonsterAvatar } from "./MonsterAvatar";

const ICON_BTN =
  "grid h-8 w-8 shrink-0 place-items-center rounded-xl text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-300 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

export interface PlazaMonsterDrawerProps {
  monster: TaskMonster | null;
  agent: PlazaMonsterAgent | null;
  tasks: Task[];
  onClose: () => void;
  onOpenKanban: () => void;
  onTasksChanged: () => void;
}

/**
 * Panel del monstruo: muestra sus tareas abiertas y deja completarlas
 * sin salir de la Plaza.
 */
export function PlazaMonsterDrawer({
  monster,
  agent,
  tasks,
  onClose,
  onOpenKanban,
  onTasksChanged,
}: PlazaMonsterDrawerProps) {
  if (!monster) return null;
  return (
    <DrawerContent
      key={monster.area}
      monster={monster}
      agent={agent}
      tasks={tasks}
      onClose={onClose}
      onOpenKanban={onOpenKanban}
      onTasksChanged={onTasksChanged}
    />
  );
}

function DrawerContent({
  monster,
  agent,
  tasks,
  onClose,
  onOpenKanban,
  onTasksChanged,
}: PlazaMonsterDrawerProps & { monster: TaskMonster }) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const [isDesktop, setIsDesktop] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches
  );

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const handleChange = () => setIsDesktop(query.matches);
    handleChange();
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    if (isDesktop) {
      return () => document.removeEventListener("keydown", handleKey);
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, isDesktop]);

  const openTasks = useMemo(
    () =>
      tasks
        .filter(
          (task) =>
            task.area === monster.area &&
            task.status !== "done" &&
            !doneIds.includes(task.id)
        )
        .sort(
          (a, b) =>
            (a.due_date ?? "9999-12-31").localeCompare(
              b.due_date ?? "9999-12-31"
            ) || a.position - b.position
        ),
    [tasks, monster.area, doneIds]
  );

  const mood = agent?.mood ?? (openTasks.length === 0 ? "calm" : "restless");
  const moodMeta = MONSTER_MOOD_META[mood];
  const areaMeta = TASK_AREA_META[monster.area];
  const calm = openTasks.length === 0;
  const activeTask = agent?.topTaskTitle ?? openTasks[0]?.title ?? null;

  async function completeTask(task: Task) {
    if (busyId) return;
    setBusyId(task.id);
    try {
      await api.updateTask(task.id, { status: "done" });
      const remaining = openTasks.filter((item) => item.id !== task.id).length;
      setDoneIds((current) => [...current, task.id]);
      emitTasksMonstersChanged();
      onTasksChanged();
      if (remaining === 0) {
        toast.success(
          `¡${monster.name} se calmó y ahora descansa en Plaza! ✨`
        );
      } else {
        toast.success(
          remaining === 1
            ? `Hecho · a ${monster.name} le queda 1 tarea`
            : `Hecho · a ${monster.name} le quedan ${remaining} tareas`
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo completar la tarea"
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div
        className="animate-fade-in fixed inset-0 z-30 bg-stone-900/45 backdrop-blur-sm lg:hidden dark:bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role={isDesktop ? "complementary" : "dialog"}
        aria-modal={isDesktop ? undefined : true}
        aria-label={`Monstruo ${monster.name} de ${monster.area}`}
        className={cx(
          "animate-sheet-up fixed inset-x-0 bottom-0 z-40 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl border border-stone-200/80 bg-[#FBF8F3]/97 shadow-[0_-8px_40px_-12px_rgba(68,44,20,0.28)] backdrop-blur-xl",
          "dark:border-white/[0.08] dark:bg-[#211F1C]/97 dark:shadow-[0_-8px_40px_-12px_rgba(0,0,0,0.6)]",
          "lg:static lg:z-auto lg:max-h-[calc(100vh-11rem)] lg:w-[340px] lg:shrink-0 lg:animate-none lg:rounded-3xl lg:bg-white/95 lg:shadow-lg",
          "dark:lg:bg-[#211F1C]/95"
        )}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-stone-300 lg:hidden dark:bg-[#34302B]" />

        {/* Cabecera */}
        <div className="flex items-start gap-3 border-b border-stone-100 px-4 py-3.5 dark:border-white/[0.06]">
          <MonsterAvatar
            recipe={monster.avatar_recipe}
            area={monster.area}
            name={monster.name}
            size={100}
            animated={mood !== "calm"}
            mood={mood}
            className="!h-[52px] !w-[52px]"
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
              {monster.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={cx(
                  "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                  areaMeta.badge
                )}
              >
                <span className={cx("h-1.5 w-1.5 rounded-full", areaMeta.dot)} />
                {areaMeta.label}
              </span>
              <span
                className={cx(
                  "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-inset",
                  moodMeta.badgeCls
                )}
              >
                <span className={cx("h-1.5 w-1.5 rounded-full", moodMeta.dotCls)} />
                {moodMeta.label}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar monstruo"
            className={ICON_BTN}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo */}
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {calm ? (
            <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-4 text-center dark:border-emerald-400/20 dark:bg-emerald-500/10">
              <Moon className="mx-auto h-6 w-6 text-emerald-600 dark:text-emerald-300" />
              <p className="mt-2 text-[13px] font-bold text-emerald-800 dark:text-emerald-200">
                Está dormidito en su rincón
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-emerald-700/80 dark:text-emerald-200/70">
                Sin tareas abiertas en {monster.area}. En cuanto le des una
                nueva, volverá a rondar la plaza contigo.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl bg-stone-100/70 px-3 py-2.5 dark:bg-white/[0.05]">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  <Sparkles className="h-3 w-3 shrink-0" />
                  {moodMeta.description}
                </p>
                {activeTask && (
                  <p className="mt-1 line-clamp-2 text-[12px] font-medium leading-snug text-stone-700 dark:text-stone-200">
                    Ahora ronda por: «{activeTask}»
                  </p>
                )}
              </div>

              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  <ListTodo className="h-3 w-3" />
                  {openTasks.length === 1
                    ? "1 tarea abierta"
                    : `${openTasks.length} tareas abiertas`}
                </p>
                <ul className="space-y-1.5">
                  {openTasks.map((task) => {
                    const overdue = isTaskOverdue(task);
                    const priority = TASK_PRIORITY_META[task.priority];
                    const busy = busyId === task.id;
                    return (
                      <li
                        key={task.id}
                        className="flex items-start gap-2 rounded-xl border border-stone-200/80 bg-white px-2.5 py-2 dark:border-white/[0.08] dark:bg-white/[0.03]"
                      >
                        <button
                          type="button"
                          onClick={() => void completeTask(task)}
                          disabled={busy}
                          role="checkbox"
                          aria-checked={false}
                          aria-label={`Completar ${task.title}`}
                          className={cx(
                            "mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 transition active:scale-90",
                            "border-stone-300 bg-white hover:border-emerald-500 hover:bg-emerald-50 dark:border-white/25 dark:bg-transparent dark:hover:border-emerald-400 dark:hover:bg-emerald-500/15",
                            busy && "opacity-60"
                          )}
                        >
                          {busy ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin text-stone-400" />
                          ) : (
                            <Check className="h-2.5 w-2.5 text-transparent" strokeWidth={3.5} />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[12px] font-semibold leading-snug text-stone-800 dark:text-stone-100">
                            {task.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={cx(
                                "inline-flex items-center rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ring-1 ring-inset",
                                priority.badge
                              )}
                            >
                              {priority.label}
                            </span>
                            {task.due_date && (
                              <span
                                className={cx(
                                  "text-[10px] font-medium",
                                  overdue
                                    ? "text-rose-600 dark:text-rose-300"
                                    : "text-stone-500 dark:text-stone-400"
                                )}
                              >
                                {overdue ? "Venció" : "Vence"}{" "}
                                {taskDueText(task.due_date)}
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}
        </div>

        {/* Acciones */}
        <div className="grid grid-cols-2 gap-2 border-t border-stone-100 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 dark:border-white/[0.06] lg:pb-3">
          <button
            type="button"
            onClick={onClose}
            className={cx(btnSecondary, "gap-1.5 px-2 text-xs")}
          >
            <X className="h-3.5 w-3.5" />
            Cerrar
          </button>
          <button
            type="button"
            onClick={onOpenKanban}
            className={cx(btnPrimary, "gap-1.5 px-2 text-xs")}
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Ir a Tareas
          </button>
        </div>
      </aside>
    </>
  );
}
