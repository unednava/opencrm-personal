import {
  Bot,
  Download,
  FileJson,
  FileText,
  Home,
  ListChecks,
  LogOut,
  Map as MapIcon,
  ShieldCheck,
  Smartphone,
  Sprout,
  Trees,
  Upload,
  UserCircle2,
  Users,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { Contact, HabitsTodaySummary } from "../../shared/types";
import type { Route } from "../lib/routes";
import { api } from "../lib/api";
import { cx } from "../lib/ui";
import { Avatar } from "./primitives";
import { Modal } from "./Modal";
import { ThemeSwitcher } from "./ThemeSwitcher";

type Section = Route["name"];

const SECTION_LABEL =
  "px-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400";

const TILE_BASE =
  "relative flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 py-2.5 text-center transition active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

const TILE_IDLE =
  "border-stone-200/80 bg-stone-50/75 text-stone-700 hover:bg-stone-100/90 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-stone-200 dark:hover:bg-white/[0.07]";

const TILE_ACTIVE =
  "border-indigo-300 bg-indigo-50/90 text-indigo-700 ring-1 ring-inset ring-indigo-200 dark:border-indigo-400/45 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-400/25";

const ACTION_TILE =
  "flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border border-stone-200/80 bg-white px-1.5 py-2.5 text-center transition active:scale-[0.97] hover:border-stone-300 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.07]";

const BACKUP_TILE =
  "flex min-w-0 items-center justify-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-2 py-2.5 text-[11px] font-semibold text-stone-700 transition active:scale-[0.98] hover:border-indigo-200 hover:bg-indigo-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-stone-200 dark:hover:border-indigo-400/30 dark:hover:bg-indigo-500/10";

const ICON_TONES = {
  indigo:
    "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
  violet:
    "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
  emerald:
    "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
  amber:
    "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
  stone:
    "bg-stone-100 text-stone-600 dark:bg-white/[0.08] dark:text-stone-300",
} as const;

type IconTone = keyof typeof ICON_TONES;

export function MobileMoreMenu({
  active,
  onNavigate,
  onClose,
  canInstall,
  onInstall,
  onOpenMcp,
  onOpenSecurity,
  onOpenImport,
  onOpenContact,
  me = null,
  openTasksCount,
  looseMonstersCount = 0,
  habitsToday,
  showLogout,
  onLogout,
}: {
  active: Section;
  onNavigate: (route: Route) => void;
  onClose: () => void;
  canInstall: boolean;
  onInstall: () => void | Promise<void>;
  onOpenMcp: () => void;
  onOpenSecurity: () => void;
  onOpenImport: () => void;
  onOpenContact?: (id: string) => void;
  me?: Contact | null;
  openTasksCount?: number;
  looseMonstersCount?: number;
  habitsToday?: HabitsTodaySummary;
  showLogout: boolean;
  onLogout: () => void | Promise<void>;
}) {
  const habitsTotal = habitsToday?.total ?? 0;
  const habitsCompleted = habitsToday?.completed ?? 0;
  const habitsDone = habitsTotal > 0 && habitsCompleted >= habitsTotal;
  const tasksCount = openTasksCount ?? 0;

  function goTo(route: Route) {
    onNavigate(route);
    onClose();
  }

  function handleProfile() {
    if (me && onOpenContact) {
      onOpenContact(me.id);
      onClose();
      return;
    }
    goTo({ name: "directorio" });
  }

  return (
    <Modal
      title="Menú"
      subtitle="Todas tus secciones y ajustes"
      onClose={onClose}
      size="sm"
    >
      <div className="space-y-4">
        {/* Secciones: 4x2, todas visibles a la vez */}
        <section aria-label="Secciones" className="space-y-2">
          <p className={SECTION_LABEL}>Secciones</p>
          <div className="grid grid-cols-4 gap-1.5">
            <SectionTile
              label="Hoy"
              icon={Home}
              tone="indigo"
              active={active === "hoy"}
              onClick={() => goTo({ name: "hoy" })}
            />
            <SectionTile
              label="Tareas"
              icon={ListChecks}
              tone="indigo"
              active={active === "tareas"}
              ariaLabel={
                tasksCount > 0 ? `Tareas (${tasksCount} abiertas)` : "Tareas"
              }
              badge={
                tasksCount > 0 ? (
                  <span className="absolute -right-2 -top-1.5 min-w-[18px] rounded-full bg-indigo-600 px-1 py-0.5 text-center text-[9px] font-bold leading-none tabular-nums text-white ring-2 ring-white dark:bg-indigo-400 dark:text-[#161513] dark:ring-[#211F1C]">
                    {tasksCount > 99 ? "99+" : tasksCount}
                  </span>
                ) : null
              }
              onClick={() => goTo({ name: "tareas" })}
            />
            <SectionTile
              label="Hábitos"
              icon={Sprout}
              tone="emerald"
              active={active === "habitos"}
              ariaLabel={
                habitsTotal > 0
                  ? `Hábitos (${habitsCompleted}/${habitsTotal} hoy)`
                  : "Hábitos"
              }
              badge={
                habitsTotal > 0 ? (
                  <span
                    className={cx(
                      "absolute -right-2.5 -top-1.5 rounded-full px-1 py-0.5 text-[9px] font-bold leading-none tabular-nums ring-2 ring-white dark:ring-[#211F1C]",
                      habitsDone
                        ? "bg-emerald-600 text-white dark:bg-emerald-400 dark:text-[#161513]"
                        : "bg-stone-700 text-white dark:bg-stone-200 dark:text-stone-900"
                    )}
                  >
                    {habitsCompleted}/{habitsTotal}
                  </span>
                ) : null
              }
              onClick={() => goTo({ name: "habitos" })}
            />
            <SectionTile
              label="Directorio"
              icon={Users}
              tone="violet"
              active={active === "directorio" || active === "persona"}
              onClick={() => goTo({ name: "directorio" })}
            />
            <SectionTile
              label="Mapa"
              icon={MapIcon}
              tone="amber"
              active={active === "mapa"}
              onClick={() => goTo({ name: "mapa" })}
            />
            <SectionTile
              label="Plaza"
              icon={Trees}
              tone="emerald"
              active={active === "plaza"}
              ariaLabel={
                looseMonstersCount > 0
                  ? `Plaza (${looseMonstersCount} ${
                      looseMonstersCount === 1
                        ? "monstruo suelto"
                        : "monstruos sueltos"
                    })`
                  : "Plaza"
              }
              badge={
                looseMonstersCount > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#211F1C]" />
                ) : null
              }
              onClick={() => goTo({ name: "plaza" })}
            />
            <SectionTile
              label="Finanzas"
              icon={Wallet}
              tone="emerald"
              active={active === "finanzas"}
              onClick={() => goTo({ name: "finanzas" })}
            />
            <button
              type="button"
              onClick={handleProfile}
              aria-label={me ? `Mi perfil: ${me.name}` : "Mi perfil"}
              className={cx(TILE_BASE, TILE_IDLE)}
            >
              {me ? (
                <Avatar
                  name={me.name}
                  avatar={me.avatar}
                  circle={me.circle}
                  size="sm"
                  className="ring-1 ring-indigo-200/80 dark:ring-indigo-400/25"
                />
              ) : (
                <span
                  className={cx(
                    "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                    ICON_TONES.stone
                  )}
                >
                  <UserCircle2 className="h-5 w-5" />
                </span>
              )}
              <span className="w-full truncate text-[11px] font-semibold leading-tight">
                Mi perfil
              </span>
            </button>
          </div>
        </section>

        {/* Apariencia */}
        <section aria-label="Apariencia" className="space-y-2">
          <p className={SECTION_LABEL}>Apariencia</p>
          <ThemeSwitcher />
        </section>

        {/* Ajustes y respaldos */}
        <section aria-label="Ajustes y respaldos" className="space-y-2">
          <p className={SECTION_LABEL}>Ajustes y respaldos</p>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onOpenMcp();
                onClose();
              }}
              className={ACTION_TILE}
            >
              <span
                className={cx(
                  "grid h-7 w-7 place-items-center rounded-lg",
                  ICON_TONES.violet
                )}
              >
                <Bot className="h-4 w-4" />
              </span>
              <span className="w-full truncate text-[11px] font-semibold leading-tight text-stone-800 dark:text-[#F5F2ED]">
                IA (MCP)
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSecurity();
                onClose();
              }}
              className={ACTION_TILE}
            >
              <span
                className={cx(
                  "grid h-7 w-7 place-items-center rounded-lg",
                  ICON_TONES.emerald
                )}
              >
                <ShieldCheck className="h-4 w-4" />
              </span>
              <span className="w-full truncate text-[11px] font-semibold leading-tight text-stone-800 dark:text-[#F5F2ED]">
                Seguridad
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenImport();
                onClose();
              }}
              className={ACTION_TILE}
            >
              <span
                className={cx(
                  "grid h-7 w-7 place-items-center rounded-lg",
                  ICON_TONES.amber
                )}
              >
                <Upload className="h-4 w-4" />
              </span>
              <span className="w-full truncate text-[11px] font-semibold leading-tight text-stone-800 dark:text-[#F5F2ED]">
                Importar
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <a
              href={api.exportJsonUrl}
              download
              onClick={onClose}
              className={BACKUP_TILE}
            >
              <FileJson className="h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-300" />
              <span className="truncate">Exportar JSON</span>
              <Download className="h-3 w-3 shrink-0 text-stone-400" />
            </a>
            <a
              href={api.exportMarkdownUrl}
              download
              onClick={onClose}
              className={BACKUP_TILE}
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-violet-500 dark:text-violet-300" />
              <span className="truncate">Exportar Markdown</span>
              <Download className="h-3 w-3 shrink-0 text-stone-400" />
            </a>
          </div>
        </section>

        {/* Pie compacto: instalar app y cerrar sesión */}
        {(canInstall || showLogout) && (
          <div className="flex items-center gap-2 border-t border-stone-100 pt-3 dark:border-white/[0.08]">
            {canInstall && (
              <button
                type="button"
                onClick={() => {
                  void onInstall();
                  onClose();
                }}
                className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/80 px-2.5 py-2 text-xs font-semibold text-indigo-700 transition active:scale-[0.98] hover:bg-indigo-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/20"
              >
                <Smartphone className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Instalar app</span>
              </button>
            )}
            {showLogout && (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200/70 bg-rose-50/60 px-2.5 py-2 text-xs font-semibold text-rose-600 transition active:scale-[0.98] hover:bg-rose-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-rose-400/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Cerrar sesión</span>
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function SectionTile({
  label,
  icon: Icon,
  tone,
  active,
  badge,
  ariaLabel,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  tone: IconTone;
  active: boolean;
  badge?: ReactNode;
  ariaLabel?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={ariaLabel ?? label}
      className={cx(TILE_BASE, active ? TILE_ACTIVE : TILE_IDLE)}
    >
      <span
        className={cx(
          "relative grid h-9 w-9 shrink-0 place-items-center rounded-xl",
          active
            ? "bg-white text-indigo-600 shadow-sm dark:bg-indigo-500/25 dark:text-indigo-200"
            : ICON_TONES[tone]
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
        {badge}
      </span>
      <span className="w-full truncate text-[11px] font-semibold leading-tight">
        {label}
      </span>
    </button>
  );
}
