import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Download,
  FileText,
  HeartHandshake,
  Home,
  LayoutGrid,
  ListChecks,
  LogOut,
  Map,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sprout,
  Trees,
  Upload,
  UserCircle2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Contact, HabitsTodaySummary } from "../../shared/types";
import type { Route } from "../lib/routes";
import { api } from "../lib/api";
import { btnPrimary, cx } from "../lib/ui";
import { Avatar } from "./primitives";
import { ThemeSwitcher } from "./ThemeSwitcher";

type Section = Route["name"];

type NavKey =
  | "hoy"
  | "habitos"
  | "directorio"
  | "mapa"
  | "plaza"
  | "tareas"
  | "finanzas";

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ key: NavKey; label: string; icon: LucideIcon; route: Route }>;
}> = [
  {
    label: "Principal",
    items: [
      { key: "hoy", label: "Hoy", icon: Home, route: { name: "hoy" } },
      {
        key: "tareas",
        label: "Tareas",
        icon: ListChecks,
        route: { name: "tareas" },
      },
      {
        key: "habitos",
        label: "Hábitos",
        icon: Sprout,
        route: { name: "habitos" },
      },
      {
        key: "directorio",
        label: "Directorio",
        icon: Users,
        route: { name: "directorio" },
      },
    ],
  },
  {
    label: "Explorar",
    items: [
      { key: "mapa", label: "Mapa", icon: Map, route: { name: "mapa" } },
      { key: "plaza", label: "Plaza", icon: Trees, route: { name: "plaza" } },
      {
        key: "finanzas",
        label: "Finanzas",
        icon: Wallet,
        route: { name: "finanzas" },
      },
    ],
  },
];

const SIDEBAR_ICON_BTN =
  "grid h-8 w-8 shrink-0 place-items-center rounded-xl text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-300 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

const MENU_ROW =
  "flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-xs font-semibold text-stone-700 transition hover:bg-stone-50 dark:text-stone-200 dark:hover:bg-white/[0.06]";

export function Sidebar({
  active,
  onNavigate,
  onCreate,
  canInstall,
  onInstall,
  onOpenMcp,
  onOpenSecurity,
  onOpenImport,
  onOpenSearch,
  showLogout,
  onLogout,
  collapsed = false,
  onToggleCollapse,
  me = null,
  openTasksCount,
  looseMonstersCount = 0,
  habitsToday,
  onOpenContact,
}: {
  active: Section;
  onNavigate: (route: Route) => void;
  onCreate: () => void;
  canInstall: boolean;
  onInstall: () => void | Promise<void>;
  onOpenMcp: () => void;
  onOpenSecurity: () => void;
  onOpenImport: () => void;
  onOpenSearch: () => void;
  showLogout: boolean;
  onLogout: () => void | Promise<void>;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  me?: Contact | null;
  openTasksCount?: number;
  /** Monstruos con tareas abiertas: enciende el punto ámbar de Plaza. */
  looseMonstersCount?: number;
  /** Resumen de hábitos del día: píldora `2/5` junto a Hábitos. */
  habitsToday?: HabitsTodaySummary;
  onOpenContact?: (id: string) => void;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const footerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        footerRef.current &&
        !footerRef.current.contains(event.target as Node)
      ) {
        setSettingsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettingsOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [settingsOpen]);

  // Al colapsar se cierra el menú para no dejar un panel huérfano flotando.
  useEffect(() => {
    if (collapsed) setSettingsOpen(false);
  }, [collapsed]);

  return (
    <aside
      className={cx(
        "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-stone-200/80 bg-white/90 backdrop-blur-xl transition-[width] duration-200 dark:border-white/[0.08] dark:bg-[#211F1C]/90 lg:flex",
        collapsed ? "w-[72px]" : "w-60"
      )}
    >
      {/* Cabecera */}
      <div
        className={cx(
          "flex items-center gap-2 px-3 pt-5",
          collapsed ? "flex-col" : "justify-between"
        )}
      >
        <button
          type="button"
          onClick={() => onNavigate({ name: "hoy" })}
          className={cx(
            "flex min-w-0 items-center gap-2.5 rounded-xl text-left",
            collapsed && "justify-center"
          )}
          title="Ir a Hoy"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-200 dark:shadow-indigo-500/20">
            <HeartHandshake className="h-5 w-5" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
                CRM Personal
              </span>
              <span className="block truncate text-[11px] text-stone-400">
                Tus personas, en orden
              </span>
            </span>
          )}
        </button>

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? "Expandir menú" : "Colapsar menú"}
            aria-label={collapsed ? "Expandir menú" : "Colapsar menú"}
            aria-expanded={!collapsed}
            className={cx(
              SIDEBAR_ICON_BTN,
              collapsed && "mt-1",
              !collapsed && "shrink-0"
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Buscador */}
      <div className="mt-4 px-3">
        {collapsed ? (
          <button
            type="button"
            onClick={onOpenSearch}
            title="Buscar (Ctrl K)"
            aria-label="Buscar"
            className="mx-auto grid h-10 w-10 place-items-center rounded-xl border border-stone-200 bg-white text-stone-400 transition hover:border-indigo-200 hover:text-stone-600 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:hover:border-indigo-400/40 dark:hover:text-stone-300"
          >
            <Search className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenSearch}
            className="flex w-full items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-xs font-medium text-stone-400 transition hover:border-indigo-200 hover:text-stone-600 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:hover:border-indigo-400/40 dark:hover:text-stone-300"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1 truncate">Buscar...</span>
            <kbd className="shrink-0 rounded-md border border-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-400 dark:border-white/[0.08]">
              Ctrl K
            </kbd>
          </button>
        )}
      </div>

      {/* Nuevo contacto */}
      <div className="mt-3 px-3">
        <button
          type="button"
          onClick={onCreate}
          title="Nuevo contacto"
          aria-label="Nuevo contacto"
          className={cx(
            btnPrimary,
            collapsed
              ? "mx-auto h-10 w-10 px-0 py-0"
              : "w-full py-2.5"
          )}
        >
          <Plus className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">Nuevo contacto</span>}
        </button>
      </div>

      {/* Navegación */}
      <nav className="mt-4 min-h-0 flex-1 overflow-y-auto px-2 pb-2 scrollbar-none">
        {NAV_GROUPS.map((group, groupIndex) => (
          <div key={group.label} className={cx(groupIndex > 0 && "mt-5")}>
            {collapsed ? (
              <div className="mx-2 mb-2 h-px bg-stone-200/70 dark:bg-white/[0.08]" />
            ) : (
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
                {group.label}
              </p>
            )}

            <div className="space-y-1">
              {group.items.map((item) => {
                const isActive =
                  item.key === active ||
                  (active === "persona" && item.key === "directorio");
                const showTasksPill =
                  item.key === "tareas" &&
                  openTasksCount !== undefined &&
                  !collapsed;
                const habitsTotal = habitsToday?.total ?? 0;
                const habitsCompleted = habitsToday?.completed ?? 0;
                const showHabitsSummary =
                  item.key === "habitos" && habitsTotal > 0;
                const habitsDone =
                  habitsTotal > 0 && habitsCompleted >= habitsTotal;
                const habitsLabel = `Hábitos (${habitsCompleted}/${habitsTotal} hoy)`;
                const showLooseDot =
                  item.key === "plaza" && looseMonstersCount > 0;
                const looseLabel = `${looseMonstersCount} ${
                  looseMonstersCount === 1 ? "monstruo suelto" : "monstruos sueltos"
                } en Plaza`;
                const looseDotLabel = `${looseMonstersCount} ${
                  looseMonstersCount === 1 ? "monstruo suelto" : "monstruos sueltos"
                }`;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onNavigate(item.route)}
                    title={collapsed ? item.label : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    aria-current={isActive ? "page" : undefined}
                    className={cx(
                      "relative flex items-center rounded-xl text-sm font-semibold transition",
                      collapsed
                        ? "mx-auto h-10 w-10 justify-center"
                        : "w-full gap-3 px-3 py-2.5",
                      isActive
                        ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                        : "text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-[#2A2723]/60 dark:hover:text-[#F5F2ED]"
                    )}
                  >
                    <item.icon
                      className={cx(
                        "h-[18px] w-[18px] shrink-0",
                        isActive
                          ? "text-indigo-600 dark:text-indigo-300"
                          : "text-stone-400"
                      )}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                    {showTasksPill && (
                      <span className="ml-auto rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-stone-500 dark:bg-white/[0.08] dark:text-stone-300">
                        {openTasksCount}
                      </span>
                    )}
                    {showHabitsSummary && !collapsed && (
                      <span
                        title={habitsLabel}
                        className={cx(
                          "ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                          habitsDone
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                            : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-300"
                        )}
                      >
                        {habitsCompleted}/{habitsTotal}
                      </span>
                    )}
                    {showHabitsSummary && collapsed && (
                      <span
                        title={habitsLabel}
                        aria-label={habitsLabel}
                        className="absolute right-1 top-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                      />
                    )}
                    {showLooseDot && (
                      <span
                        title={looseLabel}
                        aria-label={looseDotLabel}
                        className={cx(
                          "h-2 w-2 shrink-0 rounded-full bg-amber-500",
                          collapsed ? "absolute right-1 top-1" : "ml-auto"
                        )}
                      />
                    )}
                    {isActive &&
                      !(collapsed && (showLooseDot || showHabitsSummary)) && (
                      <span
                        className={cx(
                          "h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500",
                          collapsed
                            ? "absolute right-1 top-1"
                            : !showTasksPill &&
                              !showLooseDot &&
                              !showHabitsSummary &&
                              "ml-auto"
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Configuración (popover) */}
      <div
        ref={footerRef}
        className="relative border-t border-stone-200/70 px-2 py-2.5 dark:border-white/[0.08]"
      >
        <button
          type="button"
          onClick={() => setSettingsOpen((open) => !open)}
          aria-expanded={settingsOpen}
          aria-haspopup="true"
          title="Configuración"
          aria-label="Configuración"
          className={cx(
            "flex items-center rounded-xl text-sm font-semibold transition",
            collapsed
              ? "mx-auto h-10 w-10 justify-center text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/[0.08]"
              : "w-full gap-3 px-3 py-2.5 text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-[#2A2723]/60 dark:hover:text-[#F5F2ED]",
            settingsOpen &&
              "bg-stone-100 text-stone-900 dark:bg-white/[0.08] dark:text-[#F5F2ED]"
          )}
        >
          <Settings className="h-[18px] w-[18px] shrink-0 text-stone-400" />
          {!collapsed && <span className="truncate">Configuración</span>}
        </button>

        {settingsOpen && (
          <div
            role="group"
            aria-label="Configuración"
            className="animate-fade-in absolute bottom-[calc(100%+4px)] left-2 z-50 max-h-[70vh] w-72 overflow-y-auto rounded-2xl border border-stone-200 bg-white/98 p-2.5 shadow-[0_18px_45px_-18px_rgba(68,44,20,0.35)] backdrop-blur-xl scrollbar-none dark:border-white/[0.1] dark:bg-[#211F1C]/98 dark:shadow-[0_18px_45px_-18px_rgba(0,0,0,0.7)]"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
                Configuración
              </p>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Cerrar configuración"
                className="grid h-6 w-6 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="px-1 pb-2">
              <ThemeSwitcher />
            </div>

            <div className="my-2 h-px bg-stone-100 dark:bg-white/[0.06]" />

            <div className="space-y-0.5">
              <button type="button" onClick={onOpenMcp} className={MENU_ROW}>
                <MenuIcon tone="indigo" icon={Bot} />
                Conectar IA (MCP)
              </button>
              <button
                type="button"
                onClick={onOpenSecurity}
                className={MENU_ROW}
              >
                <MenuIcon tone="emerald" icon={ShieldCheck} />
                Seguridad
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className={MENU_ROW}
              >
                <MenuIcon tone="emerald" icon={Upload} />
                Importar / Restaurar
              </button>

              <a href={api.exportJsonUrl} download className={MENU_ROW}>
                <MenuIcon tone="indigo" icon={FileText} />
                Exportar JSON
                <Download className="ml-auto h-3.5 w-3.5 text-stone-400" />
              </a>
              <a href={api.exportMarkdownUrl} download className={MENU_ROW}>
                <MenuIcon tone="violet" icon={FileText} />
                Exportar Markdown
                <Download className="ml-auto h-3.5 w-3.5 text-stone-400" />
              </a>

              {canInstall && (
                <button
                  type="button"
                  onClick={() => void onInstall()}
                  className={MENU_ROW}
                >
                  <MenuIcon tone="indigo" icon={Smartphone} />
                  Instalar app
                </button>
              )}

              {showLogout && (
                <>
                  <div className="my-2 h-px bg-stone-100 dark:bg-white/[0.06]" />
                  <button
                    type="button"
                    onClick={() => void onLogout()}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-xs font-semibold text-stone-600 transition hover:bg-rose-50 hover:text-rose-600 dark:text-stone-300 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-white text-stone-500 ring-1 ring-stone-200 dark:bg-white/[0.06] dark:text-stone-300 dark:ring-white/[0.08]">
                      <LogOut className="h-3.5 w-3.5" />
                    </span>
                    Cerrar sesión
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mi perfil */}
      <div className="border-t border-stone-200/70 px-2 py-3 dark:border-white/[0.08]">
        {me ? (
          <button
            type="button"
            onClick={() => onOpenContact?.(me.id)}
            title={`${me.name} · Mi perfil`}
            className={cx(
              "flex items-center transition hover:bg-stone-50 dark:hover:bg-white/[0.06]",
              collapsed
                ? "mx-auto justify-center rounded-2xl p-1"
                : "w-full gap-2.5 rounded-xl px-2 py-1.5 text-left"
            )}
          >
            <Avatar
              name={me.name}
              avatar={me.avatar}
              circle={me.circle}
              size="sm"
            />
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-stone-800 dark:text-stone-100">
                  {me.name}
                </span>
                <span className="block text-[10px] text-stone-400">
                  Mi perfil
                </span>
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate({ name: "directorio" })}
            title="Configurar mi perfil"
            className={cx(
              "flex items-center transition hover:bg-stone-50 dark:hover:bg-white/[0.06]",
              collapsed
                ? "mx-auto justify-center rounded-2xl p-1.5"
                : "w-full gap-2.5 rounded-xl px-2 py-1.5 text-left"
            )}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-400 dark:bg-white/[0.06] dark:text-stone-400">
              <UserCircle2 className="h-5 w-5" />
            </span>
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-stone-700 dark:text-stone-200">
                  Configurar mi perfil
                </span>
                <span className="block text-[10px] text-stone-400">
                  Elige tu ficha
                </span>
              </span>
            )}
          </button>
        )}
      </div>
    </aside>
  );
}

function MenuIcon({
  icon: Icon,
  tone,
}: {
  icon: LucideIcon;
  tone: "indigo" | "violet" | "emerald";
}) {
  const tones = {
    indigo:
      "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
    violet:
      "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
    emerald:
      "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
  } as const;
  return (
    <span
      className={cx(
        "grid h-6 w-6 shrink-0 place-items-center rounded-lg",
        tones[tone]
      )}
    >
      <Icon className="h-3.5 w-3.5" />
    </span>
  );
}

const SECTION_TITLE: Record<Section, string> = {
  hoy: "Hoy",
  habitos: "Hábitos",
  tareas: "Tareas",
  directorio: "Directorio",
  plaza: "Plaza",
  mapa: "Mapa",
  finanzas: "Finanzas",
  persona: "Ficha",
};

const MOBILE_QUICK_ACTIONS: Partial<
  Record<
    Section,
    { label: string; section: "tareas" | "finanzas" | "habitos" }
  >
> = {
  tareas: { label: "Tarea", section: "tareas" },
  finanzas: { label: "Registrar", section: "finanzas" },
  habitos: { label: "Hábito", section: "habitos" },
};

export function MobileTopBar({
  onCreate,
  onSearch,
  active,
  me = null,
  onOpenContact,
}: {
  onCreate: () => void;
  onSearch: () => void;
  active?: Section;
  me?: Contact | null;
  onOpenContact?: (id: string) => void;
  onNavigate?: (route: Route) => void;
}) {
  const title = active ? SECTION_TITLE[active] : "CRM Personal";
  const quickAction = active ? MOBILE_QUICK_ACTIONS[active] : undefined;

  function handlePrimaryAction() {
    if (quickAction) {
      window.dispatchEvent(
        new CustomEvent("crm:quick-new", {
          detail: { section: quickAction.section },
        })
      );
      return;
    }
    onCreate();
  }

  return (
    <header className="sticky top-0 z-30 flex w-full items-center justify-between gap-2 border-b border-stone-200/70 bg-white/80 px-3 py-2 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#211F1C]/80 lg:hidden">
      <div className="flex min-w-0 items-center gap-2">
        {me && onOpenContact ? (
          <button
            type="button"
            onClick={() => onOpenContact(me.id)}
            title={`Abrir mi ficha: ${me.name}`}
            aria-label={`Abrir mi ficha: ${me.name}`}
            className="shrink-0 rounded-xl transition active:scale-95"
          >
            <Avatar
              name={me.name}
              avatar={me.avatar}
              circle={me.circle}
              size="sm"
              className="ring-1 ring-indigo-200/80 dark:ring-indigo-400/25"
            />
          </button>
        ) : (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-200 dark:shadow-indigo-500/20">
            <HeartHandshake className="h-4 w-4" />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold leading-tight tracking-[-0.01em] text-stone-900 dark:text-[#F5F2ED]">
            {title}
          </span>
          <span className="block truncate text-[10px] font-medium leading-tight text-stone-500 dark:text-stone-400">
            {me ? "Tus personas, en orden" : "CRM Personal"}
          </span>
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onSearch}
          aria-label="Buscar"
          className="grid h-9 w-9 place-items-center rounded-xl text-stone-500 transition active:scale-95 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-white/[0.08]"
        >
          <Search className="h-[18px] w-[18px]" />
        </button>
        <button
          type="button"
          onClick={handlePrimaryAction}
          className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-[7px] text-[11px] font-bold text-white shadow-sm shadow-indigo-300/40 transition active:scale-95 hover:bg-indigo-700 dark:shadow-indigo-500/20"
        >
          <Plus className="h-3.5 w-3.5" />
          {quickAction ? quickAction.label : "Nuevo"}
        </button>
      </div>
    </header>
  );
}

export function MobileBottomNav({
  active,
  onNavigate,
  onOpenMore,
  moreActive,
  openTasksCount,
  looseMonstersCount = 0,
}: {
  active: Section;
  onNavigate: (route: Route) => void;
  onOpenMore: () => void;
  moreActive: boolean;
  openTasksCount?: number;
  looseMonstersCount?: number;
  /** Se mantiene por compatibilidad: «Nuevo» vive ahora en la barra superior. */
  onCreate?: () => void;
}) {
  const hasOpenTasks = (openTasksCount ?? 0) > 0;
  const hasLooseMonsters = looseMonstersCount > 0;
  const moreIsActive =
    moreActive || active === "mapa" || active === "finanzas" || active === "habitos";

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 w-full max-w-[100vw] border-t border-stone-200/80 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#211F1C]/90 lg:hidden">
      <div className="mx-auto grid w-full max-w-md grid-cols-5 items-center px-1.5">
        <MobileTab
          label="Hoy"
          icon={Home}
          active={active === "hoy"}
          onClick={() => onNavigate({ name: "hoy" })}
        />
        <MobileTab
          label="Tareas"
          icon={ListChecks}
          active={active === "tareas"}
          badge={hasOpenTasks}
          onClick={() => onNavigate({ name: "tareas" })}
        />
        <MobileTab
          label="Directorio"
          icon={Users}
          active={active === "directorio" || active === "persona"}
          onClick={() => onNavigate({ name: "directorio" })}
        />
        <MobileTab
          label="Plaza"
          icon={Trees}
          active={active === "plaza"}
          badge={hasLooseMonsters}
          badgeTone="amber"
          onClick={() => onNavigate({ name: "plaza" })}
        />
        <MobileTab
          label="Menú"
          icon={LayoutGrid}
          active={moreIsActive}
          onClick={onOpenMore}
        />
      </div>
    </nav>
  );
}

function MobileTab({
  label,
  icon: Icon,
  active,
  badge,
  badgeTone = "indigo",
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  active: boolean;
  badge?: boolean;
  badgeTone?: "indigo" | "amber";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={label}
      className={cx(
        "flex min-h-[46px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
        active
          ? "text-indigo-600 dark:text-indigo-300"
          : "text-stone-500 active:text-stone-700 dark:text-stone-400 dark:active:text-stone-200"
      )}
    >
      <span
        className={cx(
          "relative grid h-7 w-11 place-items-center rounded-full transition-colors",
          active && "bg-indigo-50/90 dark:bg-indigo-500/15"
        )}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" />
        {badge && (
          <span
            className={cx(
              "absolute right-1.5 top-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-white dark:ring-[#211F1C]",
              badgeTone === "amber"
                ? "bg-amber-500"
                : "bg-indigo-500 dark:bg-indigo-300"
            )}
          />
        )}
      </span>
      <span className="max-w-full truncate leading-none">{label}</span>
    </button>
  );
}
