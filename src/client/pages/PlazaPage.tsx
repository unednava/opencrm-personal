import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Tag as TagIcon,
  Trees,
  Users,
  X,
} from "lucide-react";
import type {
  Circle,
  Contact,
  Debt,
  Tag,
  Task,
  TaskArea,
  TaskMonster,
} from "../../shared/types";
import { api } from "../lib/api";
import {
  crmQueryClient,
  crmQueryKeys,
  invalidateCrmQueries,
} from "../lib/queryClient";
import {
  PLAZA_CAPACITY_DESKTOP,
  PLAZA_CAPACITY_MOBILE,
  PLAZA_CENTER,
  applyTagGathering,
  buildRelationshipMap,
  clampToWalkablePlaza,
  commandAgentToPoint,
  computePlazaSummaries,
  createInitialAgents,
  initPlazaMonsters,
  resolveAmbientMode,
  stepPlazaMonsters,
  selectPlazaVisitors,
  stepPlazaSimulation,
  triggerCelebration,
  type AmbientPreference,
  type PlazaActivityItem,
  type PlazaAgent,
  type PlazaMonsterAgent,
} from "../lib/plazaEngine";
import {
  MONSTER_MOOD_META,
  fallbackMonsters,
  onTasksMonstersChanged,
} from "../lib/clayMonster";
import { cardCls, cx } from "../lib/ui";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "../components/primitives";
import { PlazaScene } from "../components/PlazaScene";
import { PlazaContactDrawer } from "../components/PlazaContactDrawer";
import { PlazaMonsterDrawer } from "../components/PlazaMonsterDrawer";

const MINI_BASE =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold shadow-sm transition active:scale-[0.98]";

const MINI_BTN = cx(
  MINI_BASE,
  "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-300 dark:hover:bg-[#2A2723]"
);

const MINI_BTN_ACTIVE = cx(
  MINI_BASE,
  "border-amber-400 bg-amber-500 text-white hover:bg-amber-500 dark:border-amber-400/60 dark:bg-amber-500 dark:text-white"
);

const MINI_BTN_PAUSED = cx(
  MINI_BASE,
  "border-stone-300 bg-stone-100 text-stone-700 dark:border-white/[0.14] dark:bg-[#2A2723] dark:text-stone-100"
);

const MINI_SELECT =
  "h-8 max-w-[10.5rem] shrink-0 rounded-full border border-stone-200 bg-white px-2.5 text-[11px] font-semibold text-stone-600 shadow-sm outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-100 dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-300 dark:focus:border-amber-400/60 dark:focus:ring-amber-400/20";

const PRIMARY_WARM =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#b07a45] px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#9c6a3a] active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:cursor-not-allowed disabled:opacity-60";

const AMBIENT_OPTIONS: { key: AmbientPreference; label: string }[] = [
  { key: "auto", label: "Auto" },
  { key: "day", label: "Día" },
  { key: "sunset", label: "Atardecer" },
  { key: "night", label: "Noche" },
];

const PLAZA_ROOMS: Circle[] = ["Familia", "Amigos", "Trabajo", "Conocidos"];
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 1.6;
const ZOOM_STEP = 0.1;

export function PlazaPage({
  refreshKey,
  onOpenContact,
  onCreateContact,
  onEditContact,
  onDataChange,
}: {
  refreshKey: number;
  onOpenContact: (id: string) => void;
  onCreateContact: () => void;
  onEditContact: (contact: Contact) => void;
  onDataChange: () => void;
}) {
  const queryClient = useQueryClient();
  const contactsQuery = useQuery({
    queryKey: crmQueryKeys.contacts(),
    queryFn: async () => (await api.getContacts()).contacts,
  });
  const graphQuery = useQuery({
    queryKey: crmQueryKeys.graph(),
    queryFn: () => api.getGraph(),
  });
  const dashboardQuery = useQuery({
    queryKey: crmQueryKeys.dashboard(),
    queryFn: () => api.getDashboard(),
  });
  const tasksQuery = useQuery({
    queryKey: crmQueryKeys.tasks(),
    queryFn: async () =>
      (await api.getTasks().catch(() => ({ tasks: [] as Task[] }))).tasks ?? [],
  });
  const debtsQuery = useQuery({
    queryKey: crmQueryKeys.debts(),
    queryFn: async () =>
      (await api.getDebts().catch(() => ({ debts: [] as Debt[] }))).debts ?? [],
  });
  const tagsQuery = useQuery({
    queryKey: crmQueryKeys.tags(),
    queryFn: async () =>
      (await api.getTags().catch(() => ({ tags: [] as Tag[] }))).tags ?? [],
  });
  const monstersQuery = useQuery({
    queryKey: crmQueryKeys.taskMonsters(),
    queryFn: async () => {
      const res = await api
        .getTaskMonsters()
        .catch(() => ({ monsters: fallbackMonsters() }));
      return res.monsters?.length ? res.monsters : fallbackMonsters();
    },
  });

  const contacts = contactsQuery.data ?? [];
  const graph = graphQuery.data ?? null;
  const dashboard = dashboardQuery.data ?? null;
  const debts = debtsQuery.data ?? [];
  const tags = tagsQuery.data ?? [];
  const [tasks, setTasks] = useState<Task[]>(
    () => crmQueryClient.getQueryData<Task[]>(crmQueryKeys.tasks()) ?? []
  );
  const [monsters, setMonsters] = useState<TaskMonster[]>(() => {
    const cached = crmQueryClient.getQueryData<TaskMonster[]>(
      crmQueryKeys.taskMonsters()
    );
    return cached && cached.length > 0 ? cached : fallbackMonsters();
  });
  const [monsterAgents, setMonsterAgents] = useState<PlazaMonsterAgent[]>([]);
  const monstersRef = useRef<PlazaMonsterAgent[]>([]);

  const [agents, setAgents] = useState<PlazaAgent[]>([]);
  const agentsRef = useRef<PlazaAgent[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedMonsterArea, setSelectedMonsterArea] = useState<TaskArea | null>(
    null
  );
  const [circleFilter, setCircleFilter] = useState<Circle | "all">("all");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [tagFilter, setTagFilter] = useState("");
  const [rotationSeed, setRotationSeed] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchIndex, setSearchIndex] = useState(0);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const [isMobileView, setIsMobileView] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 639px)").matches
  );
  const [ambientPref, setAmbientPref] =
    useState<AmbientPreference>("auto");
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [destination, setDestination] = useState<{
    x: number;
    y: number;
    key: number;
  } | null>(null);
  const [activity, setActivity] = useState<PlazaActivityItem | null>(null);

  /* ---------- Preferencias del sistema ---------- */

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setReducedMotion(media.matches);
      if (media.matches) setPaused(true);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const apply = () => setIsMobileView(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  /* ---------- Carga con caché instantánea ---------- */

  useEffect(() => {
    if (!tasksQuery.data) return;
    setTasks(tasksQuery.data);
    const nextMonsters = initPlazaMonsters(
      tasksQuery.data,
      monstersRef.current
    );
    monstersRef.current = nextMonsters;
    setMonsterAgents(nextMonsters);
  }, [tasksQuery.data]);

  useEffect(() => {
    if (monstersQuery.data) setMonsters(monstersQuery.data);
  }, [monstersQuery.data]);

  useEffect(() => {
    if (refreshKey === 0) return;
    void invalidateCrmQueries();
  }, [refreshKey]);

  const loading =
    contactsQuery.isPending ||
    graphQuery.isPending ||
    dashboardQuery.isPending ||
    tasksQuery.isPending ||
    debtsQuery.isPending ||
    tagsQuery.isPending ||
    monstersQuery.isPending;
  const refreshing =
    contactsQuery.isFetching ||
    graphQuery.isFetching ||
    dashboardQuery.isFetching ||
    tasksQuery.isFetching ||
    debtsQuery.isFetching ||
    tagsQuery.isFetching ||
    monstersQuery.isFetching;
  const queryError =
    contactsQuery.error ?? graphQuery.error ?? dashboardQuery.error;
  const error = queryError
    ? queryError instanceof Error
      ? queryError.message
      : "No se pudo cargar la plaza"
    : null;

  /* ---------- Derivados ---------- */

  const relationMap = useMemo(() => buildRelationshipMap(graph), [graph]);

  const summaries = useMemo(
    () =>
      computePlazaSummaries({
        contacts,
        dashboard,
        tasks,
        debts,
        relationMap,
      }),
    [contacts, dashboard, tasks, debts, relationMap]
  );

  const contactMap = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact])),
    [contacts]
  );

  const contactNames = useMemo(
    () =>
      new Map(
        contacts.map((contact) => [
          contact.id,
          contact.nickname?.trim() || contact.name,
        ])
      ),
    [contacts]
  );

  const ownerId = useMemo(
    () => contacts.find((contact) => contact.is_me)?.id ?? null,
    [contacts]
  );

  const monsterByArea = useMemo(
    () => new Map(monsters.map((monster) => [monster.area, monster])),
    [monsters]
  );

  const pendingCount = useMemo(() => {
    let count = 0;
    for (const summary of summaries.values()) {
      if (summary.hasPending) count += 1;
    }
    return count;
  }, [summaries]);

  const tagMatchingIds = useMemo(() => {
    if (!tagFilter) return null;
    const term = tagFilter.toLowerCase();
    return new Set(
      contacts
        .filter((contact) =>
          contact.tags?.some((tag) => tag.name.toLowerCase() === term)
        )
        .map((contact) => contact.id)
    );
  }, [contacts, tagFilter]);

  const filteredContacts = useMemo(
    () =>
      contacts.filter((contact) => {
        if (circleFilter !== "all" && contact.circle !== circleFilter) {
          return false;
        }
        if (pendingOnly && !summaries.get(contact.id)?.hasPending) return false;
        if (tagMatchingIds && !tagMatchingIds.has(contact.id)) return false;
        return true;
      }),
    [contacts, circleFilter, pendingOnly, summaries, tagMatchingIds]
  );

  const matchIds = useMemo(
    () => new Set(filteredContacts.map((contact) => contact.id)),
    [filteredContacts]
  );

  const capacity = isMobileView ? PLAZA_CAPACITY_MOBILE : PLAZA_CAPACITY_DESKTOP;

  // Firma estable de los contactos anclados (selección + objetivos de monstruos).
  // Sin esto el aforo se recalcularía en cada cuadro de la simulación.
  const visitorPinnedKey = useMemo(() => {
    const ids = new Set<string>();
    if (selectedId) ids.add(selectedId);
    for (const agent of monsterAgents) {
      if (agent.targetContactId) ids.add(agent.targetContactId);
    }
    return [...ids].sort().join("|");
  }, [selectedId, monsterAgents]);

  const visitorSelection = useMemo(() => {
    const pinnedIds = new Set(
      visitorPinnedKey ? visitorPinnedKey.split("|") : []
    );
    return selectPlazaVisitors({
      contacts: filteredContacts,
      summaries,
      capacity,
      rotationSeed,
      pinnedIds,
      showAll,
    });
  }, [
    filteredContacts,
    summaries,
    capacity,
    rotationSeed,
    visitorPinnedKey,
    showAll,
  ]);

  const visibleContacts = visitorSelection.visibleContacts;
  const visibleCount = visibleContacts.length;

  /* ---------- Sincroniza la simulación con el aforo ---------- */

  // La plaza solo simula y dibuja a quienes están de turno: con 100 contactos
  // el motor mueve 16/24 avatares en vez de todos. Quien permanece conserva
  // su posición exacta porque reutilizamos el agente previo.
  useEffect(() => {
    const previous = new Map(agentsRef.current.map((agent) => [agent.id, agent]));
    const next = createInitialAgents(visibleContacts, previous);
    agentsRef.current = next;
    setAgents(next);
  }, [visibleContacts]);

  // Si un filtro deja fuera al contacto seleccionado, cerramos su ficha para
  // no dejar una selección fantasma sobre alguien que ya no está en la plaza.
  useEffect(() => {
    if (!selectedId) return;
    const contact = contactMap.get(selectedId);
    if (!contact) {
      setSelectedId(null);
      setDrawerOpen(false);
      return;
    }
    const blockedByFilter =
      (circleFilter !== "all" && contact.circle !== circleFilter) ||
      (tagMatchingIds !== null && !tagMatchingIds.has(selectedId));
    if (!blockedByFilter) return;
    setSelectedId(null);
    setDrawerOpen(false);
  }, [selectedId, contactMap, circleFilter, tagMatchingIds]);

  /* ---------- Foco rápido (buscador) ---------- */

  const searchResults = useMemo(() => {
    const term = foldPlazaText(searchQuery.trim());
    if (term.length === 0) return [];
    const visibleIds = new Set(visibleContacts.map((contact) => contact.id));
    const scored: { contact: Contact; score: number }[] = [];
    for (const contact of contacts) {
      const name = foldPlazaText(contact.name);
      const nickname = foldPlazaText(contact.nickname ?? "");
      const city = foldPlazaText(contact.city ?? "");
      let score = -1;
      if (name.startsWith(term) || nickname.startsWith(term)) score = 3;
      else if (name.includes(term) || nickname.includes(term)) score = 2;
      else if (city.includes(term)) score = 1;
      if (score < 0) continue;
      scored.push({ contact, score });
    }
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        a.contact.name.localeCompare(b.contact.name, "es")
    );
    return scored.slice(0, 6).map((entry) => ({
      contact: entry.contact,
      inTurn: visibleIds.has(entry.contact.id),
    }));
  }, [contacts, searchQuery, visibleContacts]);

  useEffect(() => {
    setSearchIndex(0);
  }, [searchQuery]);

  useEffect(() => {
    if (!searchOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!searchWrapRef.current?.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [searchOpen]);

  // Trae a alguien al instante: limpia el filtro que lo ocultaba y lo selecciona
  // para que el aforo lo ancle como visitante fijo.
  const focusContact = useCallback(
    (id: string) => {
      const contact = contactMap.get(id);
      if (!contact) return;
      if (circleFilter !== "all" && contact.circle !== circleFilter) {
        setCircleFilter("all");
      }
      if (pendingOnly && !summaries.get(id)?.hasPending) setPendingOnly(false);
      if (tagFilter) {
        const tagName = tagFilter.toLowerCase();
        const matchesTag = contact.tags?.some(
          (tag) => tag.name.toLowerCase() === tagName
        );
        if (!matchesTag) setTagFilter("");
      }
      setSelectedMonsterArea(null);
      setSelectedId(id);
      setDrawerOpen(true);
      setSearchQuery("");
      setSearchOpen(false);
    },
    [contactMap, circleFilter, pendingOnly, summaries, tagFilter]
  );

  const ambient = resolveAmbientMode(ambientPref);
  const selectedSummary = selectedId
    ? (summaries.get(selectedId) ?? null)
    : null;

  /* ---------- Simulación ---------- */

  useEffect(() => {
    if (paused || hidden || agentsRef.current.length === 0) return;
    let raf = 0;
    let lastTime = performance.now();
    let lastRender = 0;

    const frame = (now: number) => {
      raf = window.requestAnimationFrame(frame);
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      if (dt <= 0) return;
      const result = stepPlazaSimulation({
        agents: agentsRef.current,
        dt,
        relationMap,
        contactNames,
        activeTagMatchingIds: tagMatchingIds,
      });
      agentsRef.current = result.agents;
      if (result.newActivity) setActivity(result.newActivity);

      const contactPositions = new Map<string, { x: number; y: number }>();
      for (const agent of result.agents) {
        contactPositions.set(agent.id, { x: agent.x, y: agent.y });
      }
      const owner = ownerId ? (contactPositions.get(ownerId) ?? null) : null;
      const nextMonsters = stepPlazaMonsters(
        monstersRef.current,
        tasks,
        owner ?? PLAZA_CENTER,
        dt,
        contactPositions
      );
      monstersRef.current = nextMonsters;

      if (now - lastRender >= 32) {
        lastRender = now;
        setAgents(result.agents);
        setMonsterAgents(nextMonsters);
      }
    };

    raf = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(raf);
  }, [
    paused,
    hidden,
    relationMap,
    contactNames,
    tagMatchingIds,
    tasks,
    ownerId,
  ]);

  /* ---------- Refresco de monstruos y tareas ---------- */

  const refreshTasksAndMonsters = useCallback(async () => {
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: crmQueryKeys.tasks() }),
        queryClient.invalidateQueries({
          queryKey: crmQueryKeys.taskMonsters(),
        }),
      ]);
    } catch {
      /* si falla, la plaza sigue con lo que ya tenía */
    }
  }, [queryClient]);

  useEffect(() => onTasksMonstersChanged(() => {
    void refreshTasksAndMonsters();
  }), [refreshTasksAndMonsters]);

  /* ---------- Reunión en la fuente por etiqueta ---------- */

  useEffect(() => {
    if (!tagFilter || !tagMatchingIds || tagMatchingIds.size === 0) return;
    const next = applyTagGathering(agentsRef.current, tagMatchingIds);
    agentsRef.current = next;
    setAgents(next);
  }, [tagFilter, tagMatchingIds]);

  /* ---------- Auto-limpieza de avisos ---------- */

  useEffect(() => {
    if (!selectedId) setDrawerOpen(false);
  }, [selectedId]);

  useEffect(() => {
    if (!activity) return;
    const timer = window.setTimeout(() => setActivity(null), 9000);
    return () => window.clearTimeout(timer);
  }, [activity]);

  useEffect(() => {
    if (!destination) return;
    const timer = window.setTimeout(() => setDestination(null), 3200);
    return () => window.clearTimeout(timer);
  }, [destination]);

  /* ---------- Acciones ---------- */

  const handleGroundClick = useCallback(
    (x: number, y: number) => {
      const id = selectedId;
      if (!id) return;
      const target = clampToWalkablePlaza(x, y);
      const next = commandAgentToPoint(agentsRef.current, id, target.x, target.y);
      agentsRef.current = next;
      setAgents(next);
      setDestination({ x: target.x, y: target.y, key: Date.now() });
    },
    [selectedId]
  );

  const handleInteractionLogged = useCallback(
    (contactId: string) => {
      const next = triggerCelebration(agentsRef.current, contactId);
      agentsRef.current = next;
      setAgents(next);
      setActivity({
        id: `celebration-${contactId}-${Date.now()}`,
        text: `${contactNames.get(contactId) ?? "Contacto"} celebró una charla registrada`,
        emoji: "✨",
        timestamp: Date.now(),
      });
      void invalidateCrmQueries();
      onDataChange();
    },
    [contactNames, onDataChange]
  );

  const handleNotesSaved = useCallback(() => {
    void invalidateCrmQueries();
    onDataChange();
  }, [onDataChange]);

  const deselect = useCallback(() => {
    setSelectedId(null);
    setDrawerOpen(false);
    setSelectedMonsterArea(null);
  }, []);

  const handleSelectAgent = useCallback(
    (id: string) => {
      setSelectedMonsterArea(null);
      setSelectedId((current) => {
        if (current === id) {
          setDrawerOpen(false);
          return null;
        }
        setDrawerOpen(true);
        return id;
      });
    },
    []
  );

  const handleSelectMonster = useCallback((area: TaskArea) => {
    setSelectedId(null);
    setDrawerOpen(false);
    setSelectedMonsterArea((current) => (current === area ? null : area));
  }, []);

  function reload() {
    void Promise.all([
      contactsQuery.refetch(),
      graphQuery.refetch(),
      dashboardQuery.refetch(),
      tasksQuery.refetch(),
      debtsQuery.refetch(),
      tagsQuery.refetch(),
      monstersQuery.refetch(),
    ]);
  }

  function cycleRoom() {
    const options: Array<Circle | "all"> = ["all", ...PLAZA_ROOMS];
    const available = options.filter(
      (room) =>
        room === "all" || contacts.some((contact) => contact.circle === room)
    );
    if (available.length <= 1) return;
    const index = available.indexOf(circleFilter);
    setCircleFilter(available[(index + 1) % available.length] ?? "all");
  }

  function adjustZoom(delta: number) {
    setZoom((current) => {
      const next = Math.round((current + delta) * 100) / 100;
      return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
    });
  }

  const activeTag = tagFilter
    ? (tags.find((tag) => tag.name === tagFilter) ?? null)
    : null;
  const activeRoomLabel = circleFilter === "all" ? "Todos" : circleFilter;

  /* ---------- Render ---------- */

  const drawer = (
    <PlazaContactDrawer
      summary={drawerOpen ? selectedSummary : null}
      allContacts={contactMap}
      onClose={deselect}
      onMoveInPlaza={() => setDrawerOpen(false)}
      onSelectContact={(id) => {
        focusContact(id);
      }}
      onEditContact={onEditContact}
      onOpenFullProfile={onOpenContact}
      onInteractionLogged={handleInteractionLogged}
      onNotesSaved={handleNotesSaved}
    />
  );

  const monsterDrawer = (
    <PlazaMonsterDrawer
      monster={
        selectedMonsterArea
          ? (monsterByArea.get(selectedMonsterArea) ?? null)
          : null
      }
      agent={
        selectedMonsterArea
          ? (monsterAgents.find(
              (agent) => agent.area === selectedMonsterArea
            ) ?? null)
          : null
      }
      tasks={tasks}
      onClose={() => setSelectedMonsterArea(null)}
      onOpenKanban={() => {
        window.location.hash = "#/tareas";
      }}
      onTasksChanged={() => {
        void refreshTasksAndMonsters();
        void invalidateCrmQueries();
        onDataChange();
      }}
    />
  );

  const activeDrawer = selectedMonsterArea ? monsterDrawer : drawer;

  if (loading && contacts.length === 0) {
    return (
      <div
        className="space-y-4"
        role="status"
        aria-label="Cargando la plaza"
      >
        <div className="space-y-2">
          <div className="h-3 w-20 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
          <div className="h-7 w-40 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
        </div>
        <SkeletonCard className="h-14" />
        <div className="aspect-[1000/680] w-full animate-pulse rounded-[26px] bg-stone-200/70 dark:bg-[#2A2723]/60" />
        <SkeletonCard className="h-10" />
      </div>
    );
  }

  if (error && contacts.length === 0) {
    return <ErrorBanner message={error} onRetry={reload} />;
  }

  return (
    <div
      className={cx(
        "mx-auto w-full space-y-3",
        drawerOpen || selectedMonsterArea
          ? "lg:max-w-[1384px]"
          : "max-w-[1000px]"
      )}
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
            Plaza
          </p>
          <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.02em] text-stone-900 sm:text-[32px] dark:text-[#F5F2ED]">
            Plaza CRM
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            {contacts.length === 0
              ? "Tus contactos vivirán aquí"
              : visitorSelection.capacityLimited
                ? `Mostrando ${visibleCount} de ${visitorSelection.totalMatching} ${
                    visitorSelection.totalMatching === 1
                      ? "persona"
                      : "personas"
                  } en la plaza`
                : visibleCount === contacts.length
                  ? `${contacts.length} ${
                      contacts.length === 1 ? "persona" : "personas"
                    } paseando por la plaza`
                  : `${visibleCount} de ${contacts.length} personas en la plaza`}
          </p>
        </div>
        <button type="button" onClick={onCreateContact} className={PRIMARY_WARM}>
          <Plus className="h-4 w-4" />
          Nuevo
        </button>
      </header>

      {error && <ErrorBanner message={error} onRetry={reload} />}

      {contacts.length === 0 ? (
        <EmptyState
          icon={Trees}
          title="Tu plaza está vacía"
          description="Crea tu primer contacto y aparecerá caminando por aquí, con su avatar y sus alertas del CRM."
          action={
            <button
              type="button"
              onClick={onCreateContact}
              className={PRIMARY_WARM}
            >
              <Plus className="h-3.5 w-3.5" />
              Crear mi primer contacto
            </button>
          }
        />
      ) : (
        <>
          <div className={cx(cardCls, "space-y-2 p-2.5")}>
            <div className="flex items-center gap-2">
              <span className="hidden shrink-0 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500 sm:inline">
                Salas
              </span>
              <div
                role="group"
                aria-label="Salas por círculo"
                className="scrollbar-none -mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1"
              >
                <CirclePill
                  label="Todos"
                  count={contacts.length}
                  active={circleFilter === "all"}
                  onClick={() => setCircleFilter("all")}
                />
                {PLAZA_ROOMS.map((circle) => (
                  <CirclePill
                    key={circle}
                    label={circle}
                    count={contacts.filter((c) => c.circle === circle).length}
                    active={circleFilter === circle}
                    onClick={() => setCircleFilter(circle)}
                    dot={PLAZA_ZONE_DOT[circle]}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div
                ref={searchWrapRef}
                className="relative w-full min-w-0 basis-full sm:w-auto sm:max-w-[13rem] sm:flex-1 sm:basis-auto"
              >
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      setSearchQuery("");
                      setSearchOpen(false);
                      return;
                    }
                    if (searchResults.length === 0) return;
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setSearchIndex((index) =>
                        index + 1 >= searchResults.length ? 0 : index + 1
                      );
                      return;
                    }
                    if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setSearchIndex((index) =>
                        index - 1 < 0 ? searchResults.length - 1 : index - 1
                      );
                      return;
                    }
                    if (event.key === "Enter") {
                      event.preventDefault();
                      const picked =
                        searchResults[searchIndex] ?? searchResults[0];
                      if (picked) focusContact(picked.contact.id);
                    }
                  }}
                  aria-label="Buscar a alguien y traerlo a la plaza"
                  aria-expanded={searchOpen && searchQuery.trim().length > 0}
                  aria-controls="plaza-search-results"
                  role="combobox"
                  aria-autocomplete="list"
                  placeholder="Buscar en la plaza"
                  className="h-8 w-full rounded-full border border-stone-200 bg-white pl-7 pr-7 text-base font-semibold text-stone-700 shadow-sm outline-none transition placeholder:font-normal placeholder:text-stone-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 sm:text-sm dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-200 dark:placeholder:text-stone-500 dark:focus:border-amber-400/60 dark:focus:ring-amber-400/20 [&::-webkit-search-cancel-button]:hidden"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchOpen(false);
                    }}
                    aria-label="Limpiar la búsqueda"
                    className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}

                {searchOpen && searchQuery.trim().length > 0 && (
                  <div
                    id="plaza-search-results"
                    role="listbox"
                    aria-label="Coincidencias en el directorio"
                    className="absolute left-0 top-full z-40 mt-1.5 w-[19rem] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-stone-200/80 bg-white/95 shadow-xl shadow-stone-900/10 backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#211F1C]/95 dark:shadow-black/40"
                  >
                    {searchResults.length === 0 ? (
                      <p className="px-3 py-3 text-[11.5px] text-stone-500 dark:text-stone-400">
                        Nadie con ese nombre, apodo o ciudad.
                      </p>
                    ) : (
                      <ul className="max-h-[16rem] overflow-y-auto py-1">
                        {searchResults.map((result, index) => (
                          <li key={result.contact.id}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={index === searchIndex}
                              onPointerEnter={() => setSearchIndex(index)}
                              onClick={() => focusContact(result.contact.id)}
                              className={cx(
                                "flex w-full items-center gap-2 px-2.5 py-2 text-left transition",
                                index === searchIndex
                                  ? "bg-amber-50 dark:bg-amber-500/10"
                                  : "hover:bg-stone-50 dark:hover:bg-white/[0.04]"
                              )}
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor:
                                    PLAZA_ZONE_DOT[result.contact.circle],
                                }}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[12px] font-semibold text-stone-800 dark:text-stone-100">
                                  {result.contact.nickname?.trim() ||
                                    result.contact.name}
                                </span>
                                <span className="block truncate text-[10.5px] text-stone-500 dark:text-stone-400">
                                  {result.contact.circle}
                                  {result.contact.city
                                    ? ` · ${result.contact.city}`
                                    : ""}
                                </span>
                              </span>
                              {!result.inTurn && (
                                <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-stone-500 dark:bg-white/[0.06] dark:text-stone-400">
                                  Fuera del turno
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPendingOnly((value) => !value)}
                aria-pressed={pendingOnly}
                title="Resaltar contactos con alertas del CRM"
                className={pendingOnly ? MINI_BTN_ACTIVE : MINI_BTN}
              >
                <Bell className="h-3.5 w-3.5" />
                Pendientes
                <span
                  className={cx(
                    "rounded-full px-1.5 text-[10px] font-bold tabular-nums",
                    pendingOnly
                      ? "bg-white/25 text-white"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                  )}
                >
                  {pendingCount}
                </span>
              </button>

              {activeTag ? (
                <span className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-amber-100 px-2.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-400/25">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[9rem] truncate">
                    Reunión: {activeTag.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTagFilter("")}
                    aria-label="Quitar la reunión por etiqueta"
                    className="-mr-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full transition hover:bg-amber-200/70 dark:hover:bg-amber-400/20"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ) : (
                <label className="relative inline-flex items-center">
                  <TagIcon className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-stone-400 dark:text-stone-500" />
                  <select
                    value={tagFilter}
                    onChange={(event) => setTagFilter(event.target.value)}
                    aria-label="Reunión en la fuente por etiqueta"
                    className={cx(MINI_SELECT, "pl-7")}
                  >
                    <option value="">Reunión por etiqueta</option>
                    {tags.map((tag) => (
                      <option key={tag.id} value={tag.name}>
                        {tag.name}
                        {tag.count ? ` (${tag.count})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="inline-flex items-center">
                <select
                  value={ambientPref}
                  onChange={(event) =>
                    setAmbientPref(event.target.value as AmbientPreference)
                  }
                  aria-label="Ambiente de la plaza"
                  className={MINI_SELECT}
                >
                  {AMBIENT_OPTIONS.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.key === "auto"
                        ? `Ambiente: ${option.label}`
                        : option.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setPaused((value) => !value)}
                aria-pressed={paused}
                title={
                  reducedMotion
                    ? "Tienes el movimiento reducido activado en el sistema"
                    : paused
                      ? "Reanudar el paseo"
                      : "Pausar el paseo"
                }
                className={paused ? MINI_BTN_PAUSED : MINI_BTN}
              >
                {paused ? (
                  <Play className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
                {paused ? "Reanudar" : "Pausa"}
              </button>

              {visitorSelection.capacityLimited && (
                <button
                  type="button"
                  onClick={() => setRotationSeed((seed) => seed + 1)}
                  title="Rotar quién pasea hoy por la plaza"
                  aria-label="Cambiar visitantes de la plaza"
                  className={MINI_BTN}
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  Cambiar visitantes
                </button>
              )}

              {(visitorSelection.capacityLimited || showAll) && (
                <button
                  type="button"
                  onClick={() => setShowAll((value) => !value)}
                  aria-pressed={showAll}
                  title={
                    showAll
                      ? "Volver al aforo cómodo de la plaza"
                      : "Ver a todos los contactos a la vez"
                  }
                  className={showAll ? MINI_BTN_PAUSED : MINI_BTN}
                >
                  <Users className="h-3.5 w-3.5" />
                  {showAll
                    ? `Aforo cómodo (${capacity})`
                    : `Ver todos (${visitorSelection.totalMatching})`}
                </button>
              )}

              {refreshing && (
                <span className="inline-flex items-center gap-1 text-[11px] text-stone-400 dark:text-stone-500">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Actualizando
                </span>
              )}
            </div>
          </div>

          {visitorSelection.capacityLimited && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-amber-900 shadow-sm dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200"
            >
              <span className="min-w-0 text-[11.5px] font-medium leading-snug">
                Mostrando{" "}
                <strong className="font-bold tabular-nums">{visibleCount}</strong>{" "}
                de{" "}
                <strong className="font-bold tabular-nums">
                  {visitorSelection.totalMatching}
                </strong>{" "}
                en esta sala
                <span className="ml-1 text-amber-700/80 dark:text-amber-300/80">
                  · {activeRoomLabel}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotationSeed((seed) => seed + 1)}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-amber-300/80 bg-white/80 px-2.5 text-[10.5px] font-semibold text-amber-900 transition hover:bg-white active:scale-[0.98] motion-reduce:transition-none dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-100 dark:hover:bg-amber-500/25"
                >
                  <Shuffle className="h-3 w-3" />
                  Rotar grupo
                </button>
                <button
                  type="button"
                  onClick={cycleRoom}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-amber-300/80 bg-white/80 px-2.5 text-[10.5px] font-semibold text-amber-900 transition hover:bg-white active:scale-[0.98] motion-reduce:transition-none dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-100 dark:hover:bg-amber-500/25"
                >
                  Cambiar de sala
                </button>
              </div>
            </div>
          )}

          <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start">
            <div className="relative min-w-0 flex-1">
              <div
                role="group"
                aria-label="Controles de zoom de la plaza"
                className="absolute left-1/2 top-3 z-40 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-stone-200/80 bg-white/90 p-0.5 shadow-lg backdrop-blur-md dark:border-white/[0.1] dark:bg-[#211F1C]/90"
              >
                <button
                  type="button"
                  onClick={() => adjustZoom(-ZOOM_STEP)}
                  disabled={zoom <= ZOOM_MIN}
                  aria-label="Reducir zoom de la plaza"
                  title="Reducir zoom"
                  className="grid h-7 w-7 place-items-center rounded-full text-stone-600 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-35 motion-reduce:transition-none dark:text-stone-300 dark:hover:bg-white/[0.08]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span
                  aria-live="polite"
                  className="min-w-[3.1rem] text-center text-[10.5px] font-bold tabular-nums text-stone-700 dark:text-stone-200"
                >
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(ZOOM_STEP)}
                  disabled={zoom >= ZOOM_MAX}
                  aria-label="Aumentar zoom de la plaza"
                  title="Aumentar zoom"
                  className="grid h-7 w-7 place-items-center rounded-full text-stone-600 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-35 motion-reduce:transition-none dark:text-stone-300 dark:hover:bg-white/[0.08]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <span
                  aria-hidden="true"
                  className="mx-0.5 h-4 w-px bg-stone-200 dark:bg-white/[0.1]"
                />
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  disabled={zoom === 1}
                  aria-label="Restablecer zoom al 100%"
                  title="Restablecer zoom"
                  className="inline-flex h-7 items-center gap-1 rounded-full px-1.5 text-[10.5px] font-semibold text-stone-600 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-35 motion-reduce:transition-none dark:text-stone-300 dark:hover:bg-white/[0.08]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Restablecer</span>
                </button>
              </div>

              <PlazaScene
                zoom={zoom}
                agents={agents}
                summaries={summaries}
                ambient={ambient}
                selectedId={selectedId}
                matchIds={matchIds}
                destination={destination}
                onSelectAgent={handleSelectAgent}
                onGroundClick={handleGroundClick}
                monsters={monsters}
                monsterAgents={monsterAgents}
                selectedMonsterArea={selectedMonsterArea}
                onSelectMonster={handleSelectMonster}
              />

              {monsterAgents.length > 0 && (
                <div className="scrollbar-none mt-2 flex gap-1.5 overflow-x-auto px-1">
                  {monsterAgents.map((agent) => {
                    const monster = monsterByArea.get(agent.area);
                    if (!monster) return null;
                    const moodMeta = MONSTER_MOOD_META[agent.mood];
                    const active = selectedMonsterArea === agent.area;
                    return (
                      <button
                        key={agent.area}
                        type="button"
                        onClick={() => handleSelectMonster(agent.area)}
                        aria-pressed={active}
                        title={`${moodMeta.label} · ${moodMeta.description}`}
                        className={cx(
                          "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98]",
                          active
                            ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/50 dark:bg-amber-500/15 dark:text-amber-200"
                            : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-300 dark:hover:bg-[#2A2723]"
                        )}
                      >
                        <span
                          className={cx(
                            "h-1.5 w-1.5 shrink-0 rounded-full",
                            moodMeta.dotCls
                          )}
                        />
                        {monster.name}
                        <span className="tabular-nums text-stone-400 dark:text-stone-500">
                          {agent.openCount > 0 ? agent.openCount : "zzz"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span
                      className={cx(
                        "absolute inset-0 rounded-full",
                        paused
                          ? "bg-stone-300 dark:bg-stone-600"
                          : "animate-ping bg-emerald-400"
                      )}
                    />
                    <span
                      className={cx(
                        "relative h-2 w-2 rounded-full",
                        paused
                          ? "bg-stone-400 dark:bg-stone-500"
                          : "bg-emerald-500"
                      )}
                    />
                  </span>
                  <p className="min-w-0 truncate text-[11px] text-stone-500 dark:text-stone-400">
                    {activity ? (
                      <>
                        <span className="mr-1">{activity.emoji}</span>
                        {activity.text}
                      </>
                    ) : paused ? (
                      "Plaza en pausa"
                    ) : (
                      "La plaza está viva: paseos y charlas en tiempo real"
                    )}
                  </p>
                </div>

                {selectedSummary && (
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="truncate text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Toca el suelo para que{" "}
                      {selectedSummary.contact.nickname?.trim() ||
                        selectedSummary.contact.name.split(" ")[0]}{" "}
                      camine
                    </p>
                    <button
                      type="button"
                      onClick={deselect}
                      aria-label="Deseleccionar contacto"
                      className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 text-[10px] font-semibold text-amber-800 transition hover:bg-amber-200 active:scale-[0.98] dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-400/25"
                    >
                      Deseleccionar
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {activeDrawer}
          </div>
        </>
      )}
    </div>
  );
}

const PLAZA_ZONE_DOT: Record<Circle, string> = {  Familia: "#e11d48",
  Amigos: "#d97706",
  Trabajo: "#2563eb",
  Conocidos: "#0d9488",
};

function foldPlazaText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function CirclePill({
  label,
  count,
  active,
  onClick,
  dot,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  dot?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold transition active:scale-[0.98]",
        active
          ? "bg-[#8a6134] text-white shadow-sm dark:bg-[#e7d5b8] dark:text-[#2a2218]"
          : "bg-stone-100 text-stone-500 hover:bg-stone-200/80 hover:text-stone-800 dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.1]"
      )}
    >
      {dot && (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: dot }}
        />
      )}
      {label}
      <span
        className={cx(
          "tabular-nums",
          active
            ? "text-white/75 dark:text-[#2a2218]/70"
            : "text-stone-400 dark:text-stone-500"
        )}
      >
        {count}
      </span>
    </button>
  );
}
