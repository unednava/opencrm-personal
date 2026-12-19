import {
  Bot,
  ChevronRight,
  Download,
  FileJson,
  FileText,
  LogOut,
  Map as MapIcon,
  ShieldCheck,
  Smartphone,
  Sprout,
  Upload,
  UserCircle2,
  Wallet,
} from "lucide-react";
import type { Contact, HabitsTodaySummary } from "../../shared/types";
import { api } from "../lib/api";
import { cx } from "../lib/ui";
import { Avatar } from "./primitives";
import { Modal } from "./Modal";
import { ThemeSwitcher } from "./ThemeSwitcher";

const ROW =
  "flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition hover:bg-stone-50 active:bg-stone-100 dark:hover:bg-white/[0.04] dark:active:bg-white/[0.07]";

const ROW_ICON =
  "grid h-7 w-7 shrink-0 place-items-center rounded-lg";

const SECTION_LABEL =
  "px-1 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500";

export function MobileMoreMenu({
  onClose,
  canInstall,
  onInstall,
  onOpenMcp,
  onOpenSecurity,
  onOpenImport,
  onOpenFinance,
  onOpenMap,
  onOpenHabits,
  onOpenDirectory,
  onOpenContact,
  me = null,
  habitsToday,
  showLogout,
  onLogout,
}: {
  onClose: () => void;
  canInstall: boolean;
  onInstall: () => void | Promise<void>;
  onOpenMcp: () => void;
  onOpenSecurity: () => void;
  onOpenImport: () => void;
  onOpenFinance: () => void;
  onOpenMap?: () => void;
  onOpenHabits?: () => void;
  onOpenDirectory?: () => void;
  onOpenContact?: (id: string) => void;
  me?: Contact | null;
  /** Resumen de hábitos del día: píldora `2/5` en el acceso directo. */
  habitsToday?: HabitsTodaySummary;
  showLogout: boolean;
  onLogout: () => void | Promise<void>;
}) {
  const habitsTotal = habitsToday?.total ?? 0;
  const habitsCompleted = habitsToday?.completed ?? 0;
  const habitsDone = habitsTotal > 0 && habitsCompleted >= habitsTotal;
  const habitsLabel = `Hábitos (${habitsCompleted}/${habitsTotal} hoy)`;

  return (
    <Modal
      title="Más"
      subtitle="Tu perfil, hábitos, mapa, finanzas y ajustes"
      onClose={onClose}
      size="sm"
    >
      <div className="space-y-1">
        {/* Mi perfil */}
        {me && onOpenContact ? (
          <button
            type="button"
            onClick={() => {
              onOpenContact(me.id);
              onClose();
            }}
            className="flex w-full items-center gap-3 rounded-2xl border border-indigo-200/70 bg-indigo-50/60 p-3 text-left transition active:scale-[0.99] hover:bg-indigo-50 dark:border-indigo-400/25 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/15"
          >
            <Avatar
              name={me.name}
              avatar={me.avatar}
              circle={me.circle}
              size="md"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold leading-tight text-stone-900 dark:text-[#F5F2ED]">
                {me.name}
              </span>
              <span className="block truncate text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                Mi perfil · Ver mi ficha
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-indigo-400" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenDirectory?.();
              onClose();
            }}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-stone-300 bg-white/70 p-3 text-left transition hover:bg-stone-50 dark:border-white/[0.12] dark:bg-[#211F1C] dark:hover:bg-[#252320]"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-stone-100 text-stone-400 dark:bg-white/[0.06] dark:text-stone-400">
              <UserCircle2 className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-stone-800 dark:text-[#F5F2ED]">
                Configurar mi perfil
              </span>
              <span className="block truncate text-[11px] text-stone-500 dark:text-stone-400">
                Elige tu ficha en el directorio
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-stone-300 dark:text-stone-600" />
          </button>
        )}

        {/* Hábitos */}
        {onOpenHabits && (
          <button
            type="button"
            onClick={() => {
              onOpenHabits();
              onClose();
            }}
            aria-label={habitsTotal > 0 ? habitsLabel : "Hábitos"}
            className="mt-1 flex w-full items-center gap-3 rounded-2xl border border-emerald-200/70 bg-emerald-50/50 p-3 text-left transition active:scale-[0.99] hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/15"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/80 text-emerald-600 ring-1 ring-inset ring-emerald-200/70 dark:bg-white/[0.06] dark:text-emerald-300 dark:ring-emerald-400/25">
              <Sprout className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[15px] font-bold leading-tight text-stone-900 dark:text-[#F5F2ED]">
                  Hábitos
                </span>
                {habitsTotal > 0 && (
                  <span
                    className={cx(
                      "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                      habitsDone
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                        : "bg-white/80 text-emerald-700/80 ring-1 ring-inset ring-emerald-200/70 dark:bg-white/[0.06] dark:text-emerald-300/80 dark:ring-emerald-400/25"
                    )}
                  >
                    {habitsCompleted}/{habitsTotal}
                  </span>
                )}
              </span>
              <span className="block truncate text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                El Jardín de Hábitos · riega tus rutinas
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-emerald-500/80 dark:text-emerald-300/60" />
          </button>
        )}

        {/* Mapa y Finanzas */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onOpenMap?.();
              onClose();
            }}
            className="flex flex-col gap-2 rounded-2xl border border-stone-200/80 bg-white p-3 text-left transition active:scale-[0.98] hover:border-indigo-200 hover:bg-indigo-50/40 dark:border-white/[0.08] dark:bg-[#211F1C] dark:hover:border-indigo-400/30 dark:hover:bg-indigo-500/10"
          >
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <MapIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold leading-tight text-stone-800 dark:text-[#F5F2ED]">
                Mapa
              </span>
              <span className="block truncate text-[10px] text-stone-500 dark:text-stone-400">
                Tu red de relaciones
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenFinance();
              onClose();
            }}
            className="flex flex-col gap-2 rounded-2xl border border-stone-200/80 bg-white p-3 text-left transition active:scale-[0.98] hover:border-emerald-200 hover:bg-emerald-50/40 dark:border-white/[0.08] dark:bg-[#211F1C] dark:hover:border-emerald-400/30 dark:hover:bg-emerald-500/10"
          >
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Wallet className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold leading-tight text-stone-800 dark:text-[#F5F2ED]">
                Finanzas
              </span>
              <span className="block truncate text-[10px] text-stone-500 dark:text-stone-400">
                Gastos y deudas
              </span>
            </span>
          </button>
        </div>

        {/* Apariencia */}
        <p className={SECTION_LABEL}>Apariencia</p>
        <div className="pb-1">
          <ThemeSwitcher />
        </div>

        {/* Herramientas */}
        <p className={SECTION_LABEL}>Herramientas</p>
        <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white dark:border-white/[0.08] dark:bg-[#211F1C]">
          <button
            type="button"
            onClick={() => {
              onOpenMcp();
              onClose();
            }}
            className={ROW}
          >
            <span className={cx(ROW_ICON, "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300")}>
              <Bot className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-stone-800 dark:text-[#F5F2ED]">
              Conectar IA (MCP)
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-stone-300 dark:text-stone-600" />
          </button>
          <div className="h-px bg-stone-100 dark:bg-white/[0.06]" />
          <button
            type="button"
            onClick={() => {
              onOpenSecurity();
              onClose();
            }}
            className={ROW}
          >
            <span className={cx(ROW_ICON, "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300")}>
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-stone-800 dark:text-[#F5F2ED]">
              Seguridad
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-stone-300 dark:text-stone-600" />
          </button>
          <div className="h-px bg-stone-100 dark:bg-white/[0.06]" />
          <button
            type="button"
            onClick={() => {
              onOpenImport();
              onClose();
            }}
            className={ROW}
          >
            <span className={cx(ROW_ICON, "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300")}>
              <Upload className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-stone-800 dark:text-[#F5F2ED]">
              Importar / Restaurar
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-stone-300 dark:text-stone-600" />
          </button>
        </div>

        {/* Respaldos */}
        <p className={SECTION_LABEL}>Respaldos</p>
        <div className="grid grid-cols-2 gap-2">
          <a
            href={api.exportJsonUrl}
            download
            onClick={onClose}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-2 py-2.5 text-[12px] font-semibold text-stone-700 transition active:scale-[0.98] hover:border-indigo-200 hover:bg-indigo-50/50 dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-200 dark:hover:border-indigo-400/30 dark:hover:bg-indigo-500/10"
          >
            <FileJson className="h-4 w-4 text-indigo-500 dark:text-indigo-300" />
            JSON
            <Download className="h-3 w-3 text-stone-400" />
          </a>
          <a
            href={api.exportMarkdownUrl}
            download
            onClick={onClose}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-2 py-2.5 text-[12px] font-semibold text-stone-700 transition active:scale-[0.98] hover:border-violet-200 hover:bg-violet-50/50 dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-200 dark:hover:border-violet-400/30 dark:hover:bg-violet-500/10"
          >
            <FileText className="h-4 w-4 text-violet-500 dark:text-violet-300" />
            Markdown
            <Download className="h-3 w-3 text-stone-400" />
          </a>
        </div>

        {/* Cuenta */}
        {(canInstall || showLogout) && <p className={SECTION_LABEL}>Cuenta</p>}
        {canInstall && (
          <button
            type="button"
            onClick={() => {
              void onInstall();
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-2xl border border-indigo-200/70 bg-indigo-50/70 px-3 py-2.5 text-left transition active:scale-[0.99] hover:bg-indigo-100/70 dark:border-indigo-400/25 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/15"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white">
              <Smartphone className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-indigo-800 dark:text-indigo-200">
              Instalar app
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-indigo-400" />
          </button>
        )}
        {showLogout && (
          <button
            type="button"
            onClick={() => void onLogout()}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        )}
      </div>
    </Modal>
  );
}
