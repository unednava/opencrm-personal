import { lazy, Suspense, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { AlertTriangle, HeartHandshake, Loader2 } from "lucide-react";
import type {
  AuthStatus,
  Contact,
  ContactDetail,
  HabitsTodaySummary,
} from "../shared/types";
import {
  MobileBottomNav,
  MobileTopBar,
  Sidebar,
} from "./components/Navigation";
import { ContactModal } from "./components/ContactModal";
import { MobileMoreMenu } from "./components/MobileMoreMenu";
import { CommandPalette } from "./components/CommandPalette";
import { ErrorBoundary, OfflineBanner } from "./components/ErrorBoundary";
import { SkeletonCard, SkeletonLine } from "./components/primitives";
import { ThemeProvider } from "./lib/theme";
import { ToastProvider } from "./lib/toast";
import { crmQueryClient, invalidateCrmQueries } from "./lib/queryClient";
import { parseHash, routeToHash, type Route } from "./lib/routes";
import { useInstallPrompt } from "./lib/pwa";
import {
  getLooseMonstersCount,
  onTasksMonstersChanged,
} from "./lib/clayMonster";
import { onHabitsChanged } from "./lib/habits";
import { api } from "./lib/api";
import { btnPrimary, cardCls, cx } from "./lib/ui";

// Pantallas y modales pesados: se cargan solo cuando hacen falta.
const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const DirectoryPage = lazy(() =>
  import("./pages/DirectoryPage").then((m) => ({ default: m.DirectoryPage }))
);
const ContactPage = lazy(() =>
  import("./pages/ContactPage").then((m) => ({ default: m.ContactPage }))
);
const MapPage = lazy(() =>
  import("./pages/MapPage").then((m) => ({ default: m.MapPage }))
);
const PlazaPage = lazy(() =>
  import("./pages/PlazaPage").then((m) => ({ default: m.PlazaPage }))
);
const KanbanPage = lazy(() =>
  import("./pages/KanbanPage").then((m) => ({ default: m.KanbanPage }))
);
const FinancePage = lazy(() =>
  import("./pages/FinancePage").then((m) => ({ default: m.FinancePage }))
);
const HabitsPage = lazy(() =>
  import("./pages/HabitsPage").then((m) => ({ default: m.HabitsPage }))
);
const LoginPage = lazy(() =>
  import("./pages/LoginPage").then((m) => ({ default: m.LoginPage }))
);
const SecurityModal = lazy(() =>
  import("./components/SecurityModal").then((m) => ({
    default: m.SecurityModal,
  }))
);
const ImportModal = lazy(() =>
  import("./components/ImportModal").then((m) => ({ default: m.ImportModal }))
);
const McpConnectModal = lazy(() =>
  import("./components/McpConnectModal").then((m) => ({
    default: m.McpConnectModal,
  }))
);

type ContactModalState =
  | { mode: "create" }
  | { mode: "edit"; contact: Contact | ContactDetail };

type SectionRoute = Exclude<Route, { name: "persona" }>;

const SECTION_BACK_LABELS: Record<SectionRoute["name"], string> = {
  hoy: "Hoy",
  habitos: "Hábitos",
  tareas: "Tareas",
  directorio: "Directorio",
  plaza: "Plaza",
  mapa: "Mapa",
  finanzas: "Finanzas",
};

export default function App() {
  return (
    <QueryClientProvider client={crmQueryClient}>
      <ThemeProvider>
        <ToastProvider>
          <OfflineBanner />
          <AppShell />
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function AppShell() {
  const [route, setRoute] = useState<Route>(() =>
    parseHash(window.location.hash)
  );
  const [lastSectionRoute, setLastSectionRoute] = useState<SectionRoute>({
    name: "directorio",
  });
  const [dataVersion, setDataVersion] = useState(0);
  const [contactModal, setContactModal] = useState<ContactModalState | null>(
    null
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { canInstall, install } = useInstallPrompt();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("crm.sidebar.collapsed") === "1"
  );
  const [meContact, setMeContact] = useState<Contact | null>(null);
  const [openTasksCount, setOpenTasksCount] = useState<number | undefined>(
    undefined
  );
  const [looseMonstersCount, setLooseMonstersCount] = useState(0);
  const [habitsToday, setHabitsToday] = useState<HabitsTodaySummary | undefined>(
    undefined
  );

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authReloadToken, setAuthReloadToken] = useState(0);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  useEffect(() => {
    const handleHashChange = () =>
      setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  useEffect(() => {
    if (route.name !== "persona") {
      setLastSectionRoute(route);
    }
  }, [route]);

  useEffect(() => {
    let cancelled = false;
    setAuthLoading(true);
    setAuthError(null);
    api
      .getAuthStatus()
      .then((status) => {
        if (!cancelled) setAuthStatus(status);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setAuthError(
            err instanceof Error
              ? err.message
              : "No se pudo comprobar el acceso"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReloadToken]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setAuthStatus((previous) =>
        previous ? { ...previous, authenticated: false } : previous
      );
      setContactModal(null);
      setMoreOpen(false);
      setMcpOpen(false);
      setSearchOpen(false);
    };
    window.addEventListener("crm:unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener("crm:unauthorized", handleUnauthorized);
  }, []);

  // Perfil dueño ("Mi perfil") y contador de tareas abiertas del menú lateral.
  useEffect(() => {
    if (!authStatus) return;
    if (authStatus.auth_enabled && !authStatus.authenticated) return;
    let cancelled = false;
    api
      .getMe()
      .then((result) => {
        if (cancelled) return;
        setMeContact(result.contact);
        setOpenTasksCount(result.open_tasks_count);
        setHabitsToday(result.habits_today);
      })
      .catch(() => {
        // Sin datos del perfil el menú sigue funcionando con su estado vacío.
      });
    return () => {
      cancelled = true;
    };
  }, [authStatus?.authenticated, authStatus?.auth_enabled, dataVersion]);

  // Monstruos con tareas abiertas: punto ámbar en el ítem Plaza del menú.
  useEffect(() => {
    if (!authStatus) return;
    if (authStatus.auth_enabled && !authStatus.authenticated) return;
    let cancelled = false;
    const load = () => {
      api
        .getTasks()
        .then((result) => {
          if (!cancelled) setLooseMonstersCount(getLooseMonstersCount(result.tasks));
        })
        .catch(() => {
          // Sin tareas el menú sigue funcionando sin el punto.
        });
    };
    load();
    const unsubscribe = onTasksMonstersChanged(load);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authStatus?.authenticated, authStatus?.auth_enabled, dataVersion]);

  // Resumen de hábitos de hoy: píldora del menú lateral y acceso directo en «Más».
  useEffect(() => {
    if (!authStatus) return;
    if (authStatus.auth_enabled && !authStatus.authenticated) return;
    let cancelled = false;

    const reload = () => {
      api
        .getMe()
        .then((result) => {
          if (!cancelled) setHabitsToday(result.habits_today);
        })
        .catch(() => {
          // Sin datos de hábitos el menú sigue funcionando sin la píldora.
        });
    };

    const unsubscribe = onHabitsChanged((summary) => {
      if (summary) setHabitsToday(summary);
      else reload();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authStatus?.authenticated, authStatus?.auth_enabled]);

  function navigate(next: Route) {
    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const update = () => {
      const hash = routeToHash(next);
      if (window.location.hash !== hash) {
        window.location.hash = hash;
      }
      setRoute(next);
      setMoreOpen(false);
    };

    if (
      !prefersReduced &&
      typeof document.startViewTransition === "function"
    ) {
      let applied = false;
      try {
        document.startViewTransition(() => {
          applied = true;
          flushSync(update);
          window.scrollTo({ top: 0, behavior: "auto" });
        });
        return;
      } catch {
        if (applied) return;
      }
    }

    update();
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  }

  function refresh() {
    setDataVersion((version) => version + 1);
    void invalidateCrmQueries();
  }

  function toggleSidebar() {
    setSidebarCollapsed((previous) => {
      const next = !previous;
      try {
        localStorage.setItem("crm.sidebar.collapsed", next ? "1" : "0");
      } catch {
        // Sin almacenamiento disponible: la preferencia dura solo esta sesión.
      }
      return next;
    });
  }

  function openCreate() {
    setContactModal({ mode: "create" });
  }

  async function handleLogin() {
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
    } catch {
      // La sesión ya está creada: entra igualmente y se revalida al recargar.
      setAuthStatus((previous) =>
        previous ? { ...previous, authenticated: true } : previous
      );
    }
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // Still return to the login screen; the session can be retried next time.
    }
    crmQueryClient.clear();
    setAuthStatus((previous) =>
      previous ? { ...previous, authenticated: false } : previous
    );
    setContactModal(null);
    setMoreOpen(false);
    setMcpOpen(false);
    setSecurityOpen(false);
    setImportOpen(false);
  }

  /** `SecurityModal` ya revocó las sesiones con `api.logoutAll()`: aquí solo
   * cerramos los paneles y volvemos a la pantalla de acceso. */
  function handleLoggedOutAll() {
    crmQueryClient.clear();
    setSecurityOpen(false);
    setMoreOpen(false);
    setContactModal(null);
    setMcpOpen(false);
    setSearchOpen(false);
    setImportOpen(false);
    setAuthStatus((previous) =>
      previous ? { ...previous, authenticated: false } : previous
    );
  }

  function openSecurity() {
    setMoreOpen(false);
    setSearchOpen(false);
    setSecurityOpen(true);
  }

  function openImport() {
    setMoreOpen(false);
    setSearchOpen(false);
    setImportOpen(true);
  }

  async function openMcp() {
    setMoreOpen(false);
    setMcpOpen(true);
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
      if (status.auth_enabled && !status.authenticated) {
        setMcpOpen(false);
      }
    } catch {
      // Keep the last known status so the instructions remain visible.
    }
  }

  async function handleInstall() {
    await install();
    setMoreOpen(false);
  }

  if (authLoading && !authStatus) {
    return <AuthLoadingScreen />;
  }

  if (!authStatus) {
    return (
      <AuthErrorScreen
        message={authError ?? "No se pudo comprobar el acceso"}
        onRetry={() => setAuthReloadToken((token) => token + 1)}
      />
    );
  }

  if (authStatus.auth_enabled && !authStatus.authenticated) {
    return (
      <Suspense fallback={<AuthLoadingScreen />}>
        <LoginPage
          onLogin={handleLogin}
          passkeyEnabled={Boolean(authStatus.passkey_enabled)}
        />
      </Suspense>
    );
  }

  const showLogout = authStatus.auth_enabled && authStatus.authenticated;

  return (
    <div className="min-h-screen bg-[#FBF9F6] dark:bg-[#161513] text-stone-900 dark:text-[#F5F2ED]">
      <Sidebar
        active={route.name}
        onNavigate={navigate}
        onCreate={openCreate}
        canInstall={canInstall}
        onInstall={handleInstall}
        onOpenMcp={() => void openMcp()}
        onOpenSecurity={openSecurity}
        onOpenImport={openImport}
        onOpenSearch={() => setSearchOpen(true)}
        showLogout={showLogout}
        onLogout={handleLogout}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        me={meContact}
        openTasksCount={openTasksCount}
        looseMonstersCount={looseMonstersCount}
        habitsToday={habitsToday}
        onOpenContact={(id) => navigate({ name: "persona", id })}
      />

      <div
        className={cx(
          "min-w-0 transition-[padding] duration-200",
          sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-60"
        )}
      >
        <MobileTopBar
          onCreate={openCreate}
          onSearch={() => setSearchOpen(true)}
          active={route.name}
          me={meContact}
          onNavigate={navigate}
          onOpenContact={(id) => navigate({ name: "persona", id })}
        />
        <main
          className={cx(
            "mx-auto w-full min-w-0 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8",
            route.name === "tareas" || route.name === "plaza"
              ? "max-w-[1440px]"
              : "max-w-6xl"
          )}
        >
          <ErrorBoundary
            resetKey={route.name}
            onGoHome={() => navigate({ name: "hoy" })}
          >
            <Suspense fallback={<PageFallback />}>
            {route.name === "hoy" && (
            <DashboardPage
              refreshKey={dataVersion}
              onOpenContact={(id) => navigate({ name: "persona", id })}
              onCreate={openCreate}
              onDataChange={refresh}
              onOpenTasks={() => navigate({ name: "tareas" })}
              onOpenFinance={() => navigate({ name: "finanzas" })}
              onOpenDirectory={() => navigate({ name: "directorio" })}
              onOpenPlaza={() => navigate({ name: "plaza" })}
            />
          )}

          {route.name === "directorio" && (
            <DirectoryPage
              refreshKey={dataVersion}
              onOpenContact={(id) => navigate({ name: "persona", id })}
              onCreate={openCreate}
            />
          )}

          {route.name === "mapa" && (
            <MapPage
              refreshKey={dataVersion}
              onOpenContact={(id) => navigate({ name: "persona", id })}
              onDataChange={refresh}
            />
          )}

          {route.name === "plaza" && (
            <PlazaPage
              refreshKey={dataVersion}
              onOpenContact={(id) => navigate({ name: "persona", id })}
              onCreateContact={openCreate}
              onEditContact={(contact) =>
                setContactModal({ mode: "edit", contact })
              }
              onDataChange={refresh}
            />
          )}

          {route.name === "habitos" && <HabitsPage me={meContact} />}

          {route.name === "tareas" && (
            <KanbanPage
              refreshKey={dataVersion}
              onOpenContact={(id) => navigate({ name: "persona", id })}
              onDataChange={refresh}
            />
          )}

          {route.name === "finanzas" && (
            <FinancePage
              refreshKey={dataVersion}
              onOpenContact={(id) => navigate({ name: "persona", id })}
              onDataChange={refresh}
            />
          )}

          {route.name === "persona" && (
            <ContactPage
              key={route.id}
              id={route.id}
              refreshKey={dataVersion}
              me={meContact}
              onBack={() => navigate(lastSectionRoute)}
              backLabel={SECTION_BACK_LABELS[lastSectionRoute.name]}
              onOpenContact={(id) => navigate({ name: "persona", id })}
              onEdit={(contact) =>
                setContactModal({ mode: "edit", contact })
              }
              onDeleted={() => {
                refresh();
                navigate({ name: "directorio" });
              }}
              onDataChange={refresh}
            />
          )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <MobileBottomNav
        active={route.name}
        onNavigate={navigate}
        onOpenMore={() => setMoreOpen(true)}
        moreActive={moreOpen}
        openTasksCount={openTasksCount}
      />

      {moreOpen && (
        <MobileMoreMenu
          onClose={() => setMoreOpen(false)}
          canInstall={canInstall}
          onInstall={handleInstall}
          onOpenMcp={() => void openMcp()}
          onOpenSecurity={openSecurity}
          onOpenImport={openImport}
          onOpenMap={() => navigate({ name: "mapa" })}
          onOpenDirectory={() => navigate({ name: "directorio" })}
          onOpenHabits={() => navigate({ name: "habitos" })}
          onOpenContact={(id) => navigate({ name: "persona", id })}
          me={meContact}
          habitsToday={habitsToday}
          onOpenFinance={() => navigate({ name: "finanzas" })}
          showLogout={showLogout}
          onLogout={handleLogout}
        />
      )}

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={navigate}
        onCreateContact={openCreate}
        onOpenSecurity={openSecurity}
        onOpenImport={openImport}
      />

      <Suspense fallback={null}>
        {mcpOpen && (
          <McpConnectModal
            status={authStatus}
            onClose={() => setMcpOpen(false)}
          />
        )}

        {securityOpen && (
          <SecurityModal
            onClose={() => setSecurityOpen(false)}
            onLoggedOutAll={handleLoggedOutAll}
          />
        )}

        {importOpen && (
          <ImportModal
            onClose={() => setImportOpen(false)}
            onImported={() => {
              setImportOpen(false);
              refresh();
            }}
          />
        )}
      </Suspense>

      {contactModal && (
        <ContactModal
          contact={
            contactModal.mode === "edit" ? contactModal.contact : null
          }
          onClose={() => setContactModal(null)}
          onSaved={(saved) => {
            const wasCreating = contactModal.mode === "create";
            setContactModal(null);
            refresh();
            if (wasCreating && route.name !== "plaza") {
              navigate({ name: "persona", id: saved.id });
            }
          }}
        />
      )}
    </div>
  );
}

function PageFallback() {
  return (
    <div
      role="status"
      aria-label="Cargando pantalla"
      className="animate-fade-in space-y-4"
    >
      <div className="space-y-2">
        <SkeletonLine className="h-3 w-36" />
        <SkeletonLine className="h-7 w-64" />
      </div>
      <SkeletonCard className="h-36" />
      <div className="grid gap-3 sm:grid-cols-2">
        <SkeletonCard className="h-48" />
        <SkeletonCard className="h-48" />
      </div>
    </div>
  );
}

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#FBF9F6] dark:bg-[#161513] px-6 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-3xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xl shadow-indigo-200">
        <HeartHandshake className="h-7 w-7" />
      </span>
      <div>
        <p className="text-base font-bold text-stone-900 dark:text-[#F5F2ED]">CRM Personal</p>
        <p className="mt-1 flex items-center justify-center gap-2 text-sm text-stone-500 dark:text-stone-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-300" />
          Comprobando acceso…
        </p>
      </div>
    </div>
  );
}

function AuthErrorScreen({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FBF9F6] dark:bg-[#161513] px-4">
      <div className={cx(cardCls, "w-full max-w-sm p-5 text-center")}>
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <h1 className="mt-3 text-lg font-bold text-stone-900 dark:text-[#F5F2ED]">
          No se pudo conectar
        </h1>
        <p className="mt-1 text-sm leading-6 text-stone-500 dark:text-stone-400">{message}</p>
        <button
          type="button"
          onClick={onRetry}
          className={cx(btnPrimary, "mt-4 w-full")}
        >
          Reintentar
        </button>
      </div>
    </div>
  );
}
