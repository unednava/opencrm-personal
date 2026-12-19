import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Link2,
  Loader2,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Users,
  X,
} from "lucide-react";
import type {
  Circle,
  GraphData,
  GraphEdge,
  GraphNode,
} from "../../shared/types";
import { CIRCLES } from "../../shared/types";
import { formatTuRelation } from "../../shared/ownerRelations";
import { api } from "../lib/api";
import { isImageAvatar, resolveAvatarSrc } from "../lib/avatar";
import { initials } from "../lib/format";
import {
  btnPrimary,
  btnSecondary,
  cardCls,
  cx,
  inputCls,
} from "../lib/ui";
import {
  Avatar,
  CircleBadge,
  EmptyState,
  ErrorBanner,
  Field,
  SkeletonCard,
} from "../components/primitives";
import { ContactPicker } from "../components/ContactPicker";
import { useTheme } from "../lib/theme";
import {
  RELATION_TYPES,
  describeRelationship,
  isDirectedRelation,
} from "../lib/relationships";
import { useToast } from "../lib/toast";

interface Point {
  x: number;
  y: number;
}

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ClusterBox {
  cx: number;
  cy: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface MapLayout {
  id: "desktop" | "mobile";
  worldWidth: number;
  worldHeight: number;
  baseView: ViewBox;
  minViewWidth: number;
  maxViewWidth: number;
  nodeRadius: number;
  clusters: Partial<Record<Circle, ClusterBox>>;
  activeCircles: Circle[];
  clusterFont: number;
  nameFont: number;
  nicknameFont: number;
  relationFont: number;
  countFont: number;
  nameOffset: number;
  nicknameOffset: number;
  relationLabelHeight: number;
  relationCharWidth: number;
  maxNameChars: number;
  arrowSize: number;
  narrow: boolean;
}

function useIsNarrow(): boolean {
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 639px)").matches
      : false
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const handleChange = () => setIsNarrow(media.matches);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);
  return isNarrow;
}

const CLUSTER_STYLE: Record<
  Circle,
  {
    dot: string;
    gradient: [string, string];
    light: { soft: string; stroke: string; text: string };
    dark: { soft: string; stroke: string; text: string };
  }
> = {
  Familia: {
    dot: "#f43f5e",
    gradient: ["#fb7185", "#e11d48"],
    light: { soft: "#fff1f2", stroke: "#fecdd3", text: "#be123c" },
    dark: {
      soft: "rgba(244, 63, 94, 0.10)",
      stroke: "rgba(251, 113, 133, 0.32)",
      text: "#fda4af",
    },
  },
  Amigos: {
    dot: "#8b5cf6",
    gradient: ["#a78bfa", "#7c3aed"],
    light: { soft: "#f5f3ff", stroke: "#ddd6fe", text: "#6d28d9" },
    dark: {
      soft: "rgba(139, 92, 246, 0.12)",
      stroke: "rgba(167, 139, 250, 0.34)",
      text: "#c4b5fd",
    },
  },
  Conocidos: {
    dot: "#f59e0b",
    gradient: ["#fbbf24", "#ea580c"],
    light: { soft: "#fffbeb", stroke: "#fde68a", text: "#b45309" },
    dark: {
      soft: "rgba(245, 158, 11, 0.11)",
      stroke: "rgba(251, 191, 36, 0.32)",
      text: "#fcd34d",
    },
  },
  Trabajo: {
    dot: "#0ea5e9",
    gradient: ["#38bdf8", "#2563eb"],
    light: { soft: "#f0f9ff", stroke: "#bae6fd", text: "#0369a1" },
    dark: {
      soft: "rgba(14, 165, 233, 0.11)",
      stroke: "rgba(56, 189, 248, 0.32)",
      text: "#7dd3fc",
    },
  },
};

/**
 * Colores dibujados con JS/SVG: no pueden usar clases `dark:` de Tailwind,
 * así que se resuelven con el tema activo para mantener buen contraste.
 */
const MAP_PALETTE = {
  light: {
    canvas: "#faf8f5",
    dots: "#e7e5e4",
    edge: "#a8a29e",
    edgeHighlight: "#4f46e5",
    labelBg: "#ffffff",
    labelStroke: "#e7e5e4",
    labelStrokeHighlight: "#c7d2fe",
    labelText: "#78716c",
    labelTextHighlight: "#4338ca",
    nodeHalo: "#ffffff",
    nodeRing: "#ffffff",
    nameText: "#1c1917",
    nameHalo: "#faf8f5",
    nicknameText: "#78716c",
    nicknameHalo: "#faf8f5",
    selection: "#4f46e5",
    focusRing: "#a8a29e",
    countBg: "#ffffff",
    shadow: "#78716c",
  },
  dark: {
    canvas: "#1b1a17",
    dots: "#2d2a26",
    edge: "#8a847b",
    edgeHighlight: "#a5b4fc",
    labelBg: "#2a2723",
    labelStroke: "#3d3831",
    labelStrokeHighlight: "#4c4a80",
    labelText: "#c7c2ba",
    labelTextHighlight: "#c7d2fe",
    nodeHalo: "#161513",
    nodeRing: "#211f1c",
    nameText: "#f5f2ed",
    nameHalo: "#161513",
    nicknameText: "#a8a29e",
    nicknameHalo: "#161513",
    selection: "#a5b4fc",
    focusRing: "#a8a29e",
    countBg: "#2a2723",
    shadow: "#000000",
  },
} as const;

type CircleFilter = Circle | "Todos";

interface Connection {
  edge: GraphEdge;
  other: GraphNode;
}

interface DragState {
  nodeId: string;
  pointerId: number;
  origin: Point;
  startWorld: Point;
  startClient: Point;
  moved: boolean;
}

interface PanState {
  pointerId: number;
  startClient: Point;
  startView: ViewBox;
  scale: number;
}

/**
 * Layout dinámico: solo se dibujan los círculos que realmente tienen
 * contactos, y la grilla se adapta a cuántos son (1 = área completa,
 * 2 = dos columnas, 3–4 = grilla 2x2).
 */
function buildLayout(nodes: GraphNode[], narrow: boolean): MapLayout {
  const activeCircles = CIRCLES.filter((circle) =>
    nodes.some((node) => node.circle === circle)
  );
  const total = Math.max(activeCircles.length, 1);
  const single = activeCircles.length === 1;
  const cols =
    activeCircles.length === 0
      ? 1
      : narrow
        ? activeCircles.length <= 2
          ? 1
          : 2
        : Math.min(2, activeCircles.length);
  const rows = Math.ceil(total / cols);
  const gap = narrow ? 14 : 26;
  const pad = narrow ? 10 : 28;

  const cellW = narrow
    ? single
      ? 360
      : activeCircles.length <= 2
        ? 380
        : 222
    : single
      ? 1120
      : 540;
  const cellH = narrow ? (single ? 480 : 300) : single ? 700 : rows === 1 ? 470 : 430;

  const worldWidth = cols * cellW + (cols - 1) * gap + pad * 2;
  const worldHeight = rows * cellH + (rows - 1) * gap + pad * 2;

  const clusters: Partial<Record<Circle, ClusterBox>> = {};
  activeCircles.forEach((circle, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = pad + col * (cellW + gap);
    const y = pad + row * (cellH + gap);
    clusters[circle] = {
      x,
      y,
      w: cellW,
      h: cellH,
      cx: x + cellW / 2,
      cy: y + cellH / 2,
    };
  });

  const nodeRadius = narrow ? 24 : single ? 34 : 30;

  return {
    id: narrow ? "mobile" : "desktop",
    worldWidth,
    worldHeight,
    baseView: { x: 0, y: 0, w: worldWidth, h: worldHeight },
    minViewWidth: narrow ? 140 : 300,
    maxViewWidth: Math.round(worldWidth * 2.2),
    nodeRadius,
    clusters,
    activeCircles,
    clusterFont: narrow ? 10.5 : 13,
    nameFont: narrow ? 11.5 : single ? 15 : 13,
    nicknameFont: narrow ? 9 : 10.5,
    relationFont: narrow ? 10.5 : 12,
    countFont: narrow ? 8 : 9,
    nameOffset: nodeRadius + (narrow ? 16 : 19),
    nicknameOffset: nodeRadius + (narrow ? 29 : 32),
    relationLabelHeight: narrow ? 15 : 17,
    relationCharWidth: narrow ? 5.6 : 6.5,
    maxNameChars: narrow ? 13 : 22,
    arrowSize: narrow ? 9 : 11,
    narrow,
  };
}

const MAP_POSITIONS_KEY = "crm_map_positions_v1";

function loadSavedPositions(layoutId: "desktop" | "mobile"): Record<string, Point> {
  try {
    const raw = window.localStorage.getItem(MAP_POSITIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Record<string, Point>>;
    const bucket = parsed?.[layoutId];
    if (!bucket || typeof bucket !== "object") return {};
    const clean: Record<string, Point> = {};
    for (const [id, pt] of Object.entries(bucket)) {
      if (
        pt &&
        typeof pt.x === "number" &&
        typeof pt.y === "number" &&
        Number.isFinite(pt.x) &&
        Number.isFinite(pt.y)
      ) {
        clean[id] = { x: pt.x, y: pt.y };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveLayoutPositions(
  layoutId: "desktop" | "mobile",
  positions: Record<string, Point>
) {
  try {
    const raw = window.localStorage.getItem(MAP_POSITIONS_KEY);
    const parsed = raw
      ? (JSON.parse(raw) as Record<string, Record<string, Point>>)
      : {};
    const next =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? { ...parsed, [layoutId]: positions }
        : { [layoutId]: positions };
    window.localStorage.setItem(MAP_POSITIONS_KEY, JSON.stringify(next));
  } catch {
    // Modo privado o almacenamiento no disponible
  }
}

function clearSavedPositions(layoutId: "desktop" | "mobile") {
  try {
    const raw = window.localStorage.getItem(MAP_POSITIONS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, Record<string, Point>>;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      delete parsed[layoutId];
      window.localStorage.setItem(MAP_POSITIONS_KEY, JSON.stringify(parsed));
    }
  } catch {
    // Ignorar
  }
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const ccw = (p1: Point, p2: Point, p3: Point) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function bestSlotAssignment(
  group: GraphNode[],
  slots: Point[],
  edges: GraphEdge[]
): Point[] {
  const n = group.length;
  if (n <= 2 || n > 6 || slots.length < n) {
    return slots.slice(0, n);
  }
  const indexById = new Map(group.map((node, i) => [node.id, i]));
  const localEdges: Array<[number, number]> = [];
  for (const edge of edges) {
    const a = indexById.get(edge.source);
    const b = indexById.get(edge.target);
    if (a !== undefined && b !== undefined && a !== b) {
      localEdges.push([a, b]);
    }
  }
  if (localEdges.length === 0) return slots.slice(0, n);

  const perm = Array.from({ length: n }, (_, i) => i);
  let bestPerm = [...perm];
  let bestScore = Number.POSITIVE_INFINITY;

  const evaluate = () => {
    let score = 0;
    for (let i = 0; i < localEdges.length; i++) {
      const [u, v] = localEdges[i];
      const pu = slots[perm[u]];
      const pv = slots[perm[v]];
      score += Math.hypot(pu.x - pv.x, pu.y - pv.y);
      for (let j = i + 1; j < localEdges.length; j++) {
        const [x, y] = localEdges[j];
        if (u === x || u === y || v === x || v === y) continue;
        if (segmentsCross(pu, pv, slots[perm[x]], slots[perm[y]])) {
          score += 100_000;
        }
      }
    }
    if (score < bestScore) {
      bestScore = score;
      bestPerm = [...perm];
    }
  };

  // Algoritmo de Heap para permutaciones (máx. 6! = 720)
  const c = new Array<number>(n).fill(0);
  evaluate();
  let i = 0;
  while (i < n) {
    if (c[i] < i) {
      const swapIdx = i % 2 === 0 ? 0 : c[i];
      const tmp = perm[swapIdx];
      perm[swapIdx] = perm[i];
      perm[i] = tmp;
      evaluate();
      c[i] += 1;
      i = 0;
    } else {
      c[i] = 0;
      i += 1;
    }
  }

  return bestPerm.map((slotIdx) => slots[slotIdx]);
}

function computeLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  layout: MapLayout
): Record<string, Point> {
  const positions: Record<string, Point> = {};
  const single = layout.activeCircles.length === 1;
  const capX = layout.narrow ? 120 : single ? 260 : 180;
  const capY = layout.narrow ? 110 : single ? 240 : 130;

  for (const circle of layout.activeCircles) {
    const cluster = layout.clusters[circle];
    const group = nodes.filter((node) => node.circle === circle);
    if (!cluster || group.length === 0) continue;

    const maxCols = layout.narrow ? 2 : 4;
    let cols = clamp(Math.ceil(Math.sqrt(group.length)), 1, maxCols);
    if (!layout.narrow && (group.length === 3 || group.length === 4)) cols = 3;
    const rows = Math.ceil(group.length / cols);

    const availableWidth = Math.max(
      cluster.w - layout.nodeRadius * 2 - (layout.narrow ? 24 : 60),
      0
    );
    const availableHeight = Math.max(
      cluster.h - layout.nodeRadius * 2 - layout.nicknameOffset - 18,
      0
    );
    const gapX =
      cols === 1 ? 0 : Math.min(capX, availableWidth / (cols - 1));
    const gapY = rows === 1 ? 0 : Math.min(capY, availableHeight / (rows - 1));

    const slots: Point[] = [];
    for (let index = 0; index < group.length; index++) {
      const row = Math.floor(index / cols);
      const itemsInRow =
        row === rows - 1 ? group.length - row * cols : cols;
      const col = index % cols;
      slots.push({
        x: cluster.cx + (col - (itemsInRow - 1) / 2) * gapX,
        y: cluster.cy + (row - (rows - 1) / 2) * gapY,
      });
    }

    const assigned = bestSlotAssignment(group, slots, edges);

    // «Mi perfil» ocupa el hueco más céntrico de su círculo para que el mapa
    // gire visualmente alrededor de la persona dueña.
    const meIndex = group.findIndex((node) => node.is_me);
    if (meIndex >= 0 && slots.length > 1) {
      let centerSlot = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      slots.forEach((slot, index) => {
        const distance = Math.hypot(slot.x - cluster.cx, slot.y - cluster.cy);
        if (distance < bestDistance) {
          bestDistance = distance;
          centerSlot = index;
        }
      });
      if (centerSlot !== meIndex) {
        const swap = assigned[meIndex];
        assigned[meIndex] = assigned[centerSlot];
        assigned[centerSlot] = swap;
      }
    }

    group.forEach((node, index) => {
      positions[node.id] = assigned[index];
    });
  }
  return positions;
}

function mergePositions(
  nodes: GraphNode[],
  edges: GraphEdge[],
  previous: Record<string, Point>,
  layout: MapLayout,
  reset = false
): Record<string, Point> {
  const layoutPositions = computeLayout(nodes, edges, layout);
  const saved = reset ? {} : loadSavedPositions(layout.id);
  const next: Record<string, Point> = {};
  for (const node of nodes) {
    next[node.id] =
      !reset && (previous[node.id] ?? saved[node.id])
        ? (previous[node.id] ?? saved[node.id])
        : layoutPositions[node.id];
  }
  return next;
}

/** Encaja la vista en los nodos visibles, respetando la proporción del mundo. */
function computeFitView(
  nodesToFit: GraphNode[],
  positions: Record<string, Point>,
  layout: MapLayout
): ViewBox {
  const points = nodesToFit
    .map((node) => positions[node.id])
    .filter((point): point is Point => Boolean(point));
  if (points.length === 0) return layout.baseView;

  const padX = layout.narrow ? 56 : 130;
  const top = layout.nodeRadius + (layout.narrow ? 68 : 96);
  const bottom =
    layout.nodeRadius + layout.nicknameOffset + (layout.narrow ? 72 : 112);

  const minX = Math.min(...points.map((point) => point.x)) - padX;
  const maxX = Math.max(...points.map((point) => point.x)) + padX;
  const minY = Math.min(...points.map((point) => point.y)) - top;
  const maxY = Math.max(...points.map((point) => point.y)) + bottom;

  const aspect = layout.worldWidth / layout.worldHeight;
  const minFitWidth = layout.narrow
    ? layout.minViewWidth
    : Math.max(layout.minViewWidth, layout.worldWidth / 1.38);
  let width = Math.max(maxX - minX, minFitWidth);
  let height = width / aspect;
  if (height < maxY - minY) {
    height = maxY - minY;
    width = height * aspect;
  }
  width = Math.min(width, layout.maxViewWidth);
  height = width / aspect;

  return {
    x: (minX + maxX) / 2 - width / 2,
    y: (minY + maxY) / 2 - height / 2,
    w: width,
    h: height,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function truncateText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Nombre legible sin cortes feos: si no cabe, usa "Nombre I." */
function nodeLabel(name: string, max: number): string {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length <= max) return clean;
  const parts = clean.split(" ");
  if (parts.length > 1) {
    const first = parts[0];
    const candidate = `${first} ${parts[1][0] ?? ""}.`;
    if (candidate.length <= max) return candidate;
    return truncateText(first, max);
  }
  return truncateText(clean, max);
}

function pullToward(point: Point, toward: Point, distance: number): Point {
  const dx = toward.x - point.x;
  const dy = toward.y - point.y;
  const length = Math.hypot(dx, dy) || 1;
  return {
    x: point.x + (dx / length) * distance,
    y: point.y + (dy / length) * distance,
  };
}

/**
 * Curva cuadrática recortada en los extremos para que las flechas queden
 * siempre visibles y nunca tapadas por el círculo del nodo destino.
 */
function edgeGeometry(
  from: Point,
  to: Point,
  index: number,
  radius: number,
  directed: boolean
) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  const bend = 16 + (index % 3) * 7;
  const cx = (from.x + to.x) / 2 - (dy / distance) * bend;
  const cy = (from.y + to.y) / 2 + (dx / distance) * bend;
  const control = { x: cx, y: cy };
  const startInset = Math.min(radius + 6, distance * 0.3);
  const endInset = Math.min(radius + (directed ? 14 : 6), distance * 0.36);
  const start = pullToward(from, control, startInset);
  const end = pullToward(to, control, endInset);
  const t = index % 2 === 0 ? 0.43 : 0.57;
  const mt = 1 - t;
  return {
    path: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${cx.toFixed(
      1
    )} ${cy.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
    labelX: mt * mt * start.x + 2 * mt * t * cx + t * t * end.x,
    labelY: mt * mt * start.y + 2 * mt * t * cy + t * t * end.y,
  };
}

export function MapPage({
  refreshKey,
  onOpenContact,
  onDataChange,
}: {
  refreshKey: number;
  onOpenContact: (id: string) => void;
  onDataChange: () => void;
}) {
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [query, setQuery] = useState("");
  const [circleFilter, setCircleFilter] = useState<CircleFilter>("Todos");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<ViewBox | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Set<string>>(new Set());
  const isNarrow = useIsNarrow();
  const { resolved } = useTheme();
  const palette = MAP_PALETTE[resolved];
  const clusterColors = (circle: Circle) => CLUSTER_STYLE[circle][resolved];

  const nodeSignature = (graph?.nodes ?? [])
    .map((node) => `${node.id}:${node.circle}`)
    .join("|");
  const layout = useMemo(
    () => buildLayout(graph?.nodes ?? [], isNarrow),
    [nodeSignature, isNarrow]
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const narrowRef = useRef(isNarrow);
  narrowRef.current = isNarrow;
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const layoutKeyRef = useRef("");
  const fitKeyRef = useRef("");

  const currentView = view ?? layout.baseView;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await api.getGraph();
        if (cancelled) return;
        const nextLayout = buildLayout(data.nodes, narrowRef.current);
        const nextPositions = mergePositions(
          data.nodes,
          data.edges,
          positionsRef.current,
          nextLayout
        );
        setGraph(data);
        positionsRef.current = nextPositions;
        setPositions(nextPositions);
        setFailedAvatars(new Set());
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "No se pudo cargar el mapa"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey, reloadToken]);

  // Cambió el layout (móvil/escritorio o cambió qué círculos tienen gente):
  // se recalculan las posiciones respetando las guardadas para ese modo.
  useEffect(() => {
    if (!graph) return;
    const key = `${layout.id}:${nodeSignature}`;
    if (layoutKeyRef.current === key) return;
    layoutKeyRef.current = key;
    const next = mergePositions(graph.nodes, graph.edges, {}, layout);
    positionsRef.current = next;
    setPositions(next);
  }, [graph, layout, nodeSignature]);

  const visibleNodes = useMemo(
    () =>
      (graph?.nodes ?? []).filter(
        (node) => circleFilter === "Todos" || node.circle === circleFilter
      ),
    [graph, circleFilter]
  );

  // Auto-encuadre: al cargar el grafo, al cambiar de filtro o al cambiar el
  // número de nodos/conexiones, sin exigir zoom manual.
  useEffect(() => {
    if (!graph) return;
    const key = `${layout.id}:${circleFilter}:${nodeSignature}:${graph.edges.length}`;
    if (fitKeyRef.current === key) return;
    fitKeyRef.current = key;
    const fallback = computeLayout(graph.nodes, graph.edges, layout);
    const resolvedPositions: Record<string, Point> = {
      ...fallback,
      ...positionsRef.current,
    };
    setView(computeFitView(visibleNodes, resolvedPositions, layout));
  }, [graph, layout, circleFilter, nodeSignature, visibleNodes]);

  useEffect(() => {
    if (!graph || !selectedId) return;
    if (!graph.nodes.some((node) => node.id === selectedId)) {
      setSelectedId(null);
    }
  }, [graph, selectedId]);

  useEffect(() => {
    if (!selectedId || !isNarrow) return;
    const timer = window.setTimeout(() => {
      panelRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [selectedId, isNarrow]);

  const toWorld = useCallback((clientX: number, clientY: number): Point | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const world = point.matrixTransform(matrix.inverse());
    return { x: world.x, y: world.y };
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const world = point.matrixTransform(matrix.inverse());

      setView((previous) => {
        const base = previous ?? layout.baseView;
        const factor = event.deltaY > 0 ? 1.12 : 0.89;
        const nextWidth = clamp(
          base.w * factor,
          layout.minViewWidth,
          layout.maxViewWidth
        );
        const nextHeight = (nextWidth / layout.worldWidth) * layout.worldHeight;
        const ratioX = (world.x - base.x) / base.w;
        const ratioY = (world.y - base.y) / base.h;
        return {
          x: world.x - nextWidth * ratioX,
          y: world.y - nextHeight * ratioY,
          w: nextWidth,
          h: nextHeight,
        };
      });
    };
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, [layout]);

  const selected = graph?.nodes.find((node) => node.id === selectedId) ?? null;

  const nodeById = useMemo(
    () => new Map((graph?.nodes ?? []).map((node) => [node.id, node])),
    [graph]
  );

  const connections = useMemo<Connection[]>(() => {
    if (!graph || !selectedId) return [];
    return graph.edges
      .filter(
        (edge) => edge.source === selectedId || edge.target === selectedId
      )
      .map((edge) => {
        const otherId = edge.source === selectedId ? edge.target : edge.source;
        const other = nodeById.get(otherId);
        return other ? { edge, other } : null;
      })
      .filter((item): item is Connection => item !== null);
  }, [graph, selectedId, nodeById]);

  const hasDirected = useMemo(
    () =>
      Boolean(
        graph?.edges.some((edge) => isDirectedRelation(edge.relation_type))
      ),
    [graph]
  );

  const normalizedQuery = query.trim().toLowerCase();
  const isDimmed = useCallback(
    (node: GraphNode) => {
      if (circleFilter !== "Todos" && node.circle !== circleFilter) {
        return true;
      }
      if (!normalizedQuery) return false;
      const haystack = [node.name, node.nickname, node.city]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return !haystack.includes(normalizedQuery);
    },
    [circleFilter, normalizedQuery]
  );

  const visibleCount = graph
    ? graph.nodes.filter((node) => !isDimmed(node)).length
    : 0;

  function zoomBy(factor: number) {
    setView((previous) => {
      const base = previous ?? layout.baseView;
      const nextWidth = clamp(
        base.w * factor,
        layout.minViewWidth,
        layout.maxViewWidth
      );
      const nextHeight = (nextWidth / layout.worldWidth) * layout.worldHeight;
      return {
        x: base.x + (base.w - nextWidth) / 2,
        y: base.y + (base.h - nextHeight) / 2,
        w: nextWidth,
        h: nextHeight,
      };
    });
  }

  function centerView() {
    setView(computeFitView(visibleNodes, positions, layout));
  }

  function resetLayout() {
    if (!graph) return;
    clearSavedPositions(layout.id);
    const next = computeLayout(graph.nodes, graph.edges, layout);
    positionsRef.current = next;
    setPositions(next);
    setView(computeFitView(visibleNodes, next, layout));
  }

  function handleCanvasPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = Math.min(rect.width / currentView.w, rect.height / currentView.h);
    panRef.current = {
      pointerId: event.pointerId,
      startClient: { x: event.clientX, y: event.clientY },
      startView: currentView,
      scale: scale || 1,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleCanvasPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const dx = (event.clientX - pan.startClient.x) / pan.scale;
    const dy = (event.clientY - pan.startClient.y) / pan.scale;
    setView({
      ...pan.startView,
      x: pan.startView.x - dx,
      y: pan.startView.y - dy,
    });
  }

  function endCanvasPan(event: ReactPointerEvent<SVGSVGElement>) {
    if (panRef.current?.pointerId !== event.pointerId) return;
    panRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleNodePointerDown(
    event: ReactPointerEvent<SVGGElement>,
    nodeId: string
  ) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.stopPropagation();
    const startWorld = toWorld(event.clientX, event.clientY);
    if (!startWorld) return;
    const origin = positions[nodeId] ?? { x: 0, y: 0 };
    dragRef.current = {
      nodeId,
      pointerId: event.pointerId,
      origin,
      startWorld,
      startClient: { x: event.clientX, y: event.clientY },
      moved: false,
    };
    setDraggingId(nodeId);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleNodePointerMove(event: ReactPointerEvent<SVGGElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const world = toWorld(event.clientX, event.clientY);
    if (!world) return;
    if (
      !drag.moved &&
      Math.hypot(
        event.clientX - drag.startClient.x,
        event.clientY - drag.startClient.y
      ) > 5
    ) {
      drag.moved = true;
    }
    setPositions((previous) => ({
      ...previous,
      [drag.nodeId]: {
        x: clamp(
          drag.origin.x + world.x - drag.startWorld.x,
          layout.nodeRadius + 6,
          layout.worldWidth - layout.nodeRadius - 6
        ),
        y: clamp(
          drag.origin.y + world.y - drag.startWorld.y,
          layout.nodeRadius + 6,
          layout.worldHeight - layout.nodeRadius - 6
        ),
      },
    }));
  }

  function endNodeDrag(event: ReactPointerEvent<SVGGElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDraggingId(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag.moved) {
      setSelectedId(drag.nodeId);
    } else {
      saveLayoutPositions(layout.id, positionsRef.current);
    }
  }

  if (loading && !graph) {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="h-3 w-20 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
          <div className="h-7 w-40 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
        </div>
        <SkeletonCard className="h-28" />
        <SkeletonCard className="h-[420px]" />
      </div>
    );
  }

  if (!graph) {
    return (
      <ErrorBanner
        message={error ?? "No se pudo cargar el mapa"}
        onRetry={() => setReloadToken((token) => token + 1)}
      />
    );
  }

  const isEmpty = graph.nodes.length === 0;
  const zoomPercent = Math.round((layout.worldWidth / currentView.w) * 100);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
            Mapa
          </p>
          <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.02em] text-stone-900 sm:text-[32px] dark:text-[#F5F2ED]">
            Relaciones
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            {graph.nodes.length}{" "}
            {graph.nodes.length === 1 ? "persona" : "personas"} ·{" "}
            {graph.edges.length}{" "}
            {graph.edges.length === 1 ? "conexión" : "conexiones"}
          </p>
        </div>
      </header>

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => setReloadToken((token) => token + 1)}
        />
      )}

      <section className={cx(cardCls, "overflow-hidden")}>
        <div className="flex flex-col gap-2.5 border-b border-stone-200/70 p-3 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={cx(inputCls, "pl-9")}
              placeholder="Buscar persona, apodo o ciudad…"
              aria-label="Buscar en el mapa"
            />
          </div>

          <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1">
            <FilterPill
              label="Todos"
              count={graph.nodes.length}
              active={circleFilter === "Todos"}
              onClick={() => setCircleFilter("Todos")}
            />
            {CIRCLES.map((circle) => (
              <FilterPill
                key={circle}
                label={circle}
                count={
                  graph.nodes.filter((node) => node.circle === circle).length
                }
                active={circleFilter === circle}
                onClick={() => setCircleFilter(circle)}
                dot={CLUSTER_STYLE[circle].dot}
              />
            ))}
          </div>
        </div>

        {(normalizedQuery || circleFilter !== "Todos") && (
          <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 bg-stone-50/70 px-3 py-1.5 text-[11px] text-stone-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-stone-400">
            <span>
              {visibleCount} de {graph.nodes.length} personas resaltadas
            </span>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setCircleFilter("Todos");
              }}
              className="font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-indigo-200"
            >
              Limpiar
            </button>
          </div>
        )}

        <div className="relative">
          {isEmpty ? (
            <div className="p-3">
              <EmptyState
                icon={Users}
                title="Todavía no hay personas en el mapa"
                description="Añade contactos al directorio y aparecerán aquí agrupados por su círculo."
              />
            </div>
          ) : (
            <>
              <svg
                ref={svgRef}
                viewBox={`${currentView.x} ${currentView.y} ${currentView.w} ${currentView.h}`}
                className="h-[60vh] min-h-[420px] w-full touch-none select-none lg:h-[58vh] lg:min-h-[430px]"
                style={{ backgroundColor: palette.canvas }}
                role="img"
                aria-label="Mapa visual de relaciones entre contactos"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={endCanvasPan}
                onPointerCancel={endCanvasPan}
              >
                <defs>
                  {CIRCLES.map((circle) => (
                    <linearGradient
                      key={circle}
                      id={`cluster-gradient-${circle}`}
                      x1="0"
                      y1="0"
                      x2="1"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor={CLUSTER_STYLE[circle].gradient[0]}
                      />
                      <stop
                        offset="100%"
                        stopColor={CLUSTER_STYLE[circle].gradient[1]}
                      />
                    </linearGradient>
                  ))}
                  <pattern
                    id="map-dot-grid"
                    width={layout.narrow ? 18 : 22}
                    height={layout.narrow ? 18 : 22}
                    patternUnits="userSpaceOnUse"
                  >
                    <circle
                      cx={1.4}
                      cy={1.4}
                      r={layout.narrow ? 0.9 : 1.1}
                      fill={palette.dots}
                    />
                  </pattern>
                  <filter
                    id="map-node-shadow"
                    x="-45%"
                    y="-45%"
                    width="190%"
                    height="190%"
                  >
                    <feDropShadow
                      dx="0"
                      dy={resolved === "dark" ? 3 : 2}
                      stdDeviation={resolved === "dark" ? 3.4 : 2.6}
                      floodColor={palette.shadow}
                      floodOpacity={resolved === "dark" ? 0.62 : 0.22}
                    />
                  </filter>
                  <marker
                    id="map-arrow"
                    viewBox="0 0 10 10"
                    refX={9.4}
                    refY={5}
                    markerWidth={layout.arrowSize}
                    markerHeight={layout.arrowSize}
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M 0.6 0.7 L 10 5 L 0.6 9.3 Z" fill={palette.edge} />
                  </marker>
                  <marker
                    id="map-arrow-active"
                    viewBox="0 0 10 10"
                    refX={9.4}
                    refY={5}
                    markerWidth={layout.arrowSize}
                    markerHeight={layout.arrowSize}
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path
                      d="M 0.6 0.7 L 10 5 L 0.6 9.3 Z"
                      fill={palette.edgeHighlight}
                    />
                  </marker>
                  {graph.nodes.map((node, index) => (
                    <clipPath key={node.id} id={`node-clip-${index}`}>
                      <circle r={layout.nodeRadius} />
                    </clipPath>
                  ))}
                </defs>

                <rect
                  x={0}
                  y={0}
                  width={layout.worldWidth}
                  height={layout.worldHeight}
                  fill={palette.canvas}
                />
                <rect
                  x={0}
                  y={0}
                  width={layout.worldWidth}
                  height={layout.worldHeight}
                  fill="url(#map-dot-grid)"
                />

                {layout.activeCircles.map((circle) => {
                  const cluster = layout.clusters[circle];
                  if (!cluster) return null;
                  const style = CLUSTER_STYLE[circle];
                  const colors = clusterColors(circle);
                  const count = graph.nodes.filter(
                    (node) => node.circle === circle
                  ).length;
                  return (
                    <g key={circle}>
                      <rect
                        x={cluster.x}
                        y={cluster.y}
                        width={cluster.w}
                        height={cluster.h}
                        rx={28}
                        fill={colors.soft}
                        stroke={colors.stroke}
                        strokeWidth={1.5}
                        strokeDasharray="7 8"
                      />
                      <circle
                        cx={cluster.x + 24}
                        cy={cluster.y + 28}
                        r={4}
                        fill={style.dot}
                      />
                      <text
                        x={cluster.x + 34}
                        y={cluster.y + 32}
                        fontSize={layout.clusterFont}
                        fontWeight={700}
                        fill={colors.text}
                      >
                        {circle} · {count}
                      </text>
                    </g>
                  );
                })}

                <g>
                  {graph.edges.map((edge, index) => {
                    const from = positions[edge.source];
                    const to = positions[edge.target];
                    if (!from || !to) return null;
                    const source = nodeById.get(edge.source);
                    const target = nodeById.get(edge.target);
                    const dimmed =
                      (source ? isDimmed(source) : false) ||
                      (target ? isDimmed(target) : false);
                    const highlighted =
                      Boolean(selectedId) &&
                      (edge.source === selectedId || edge.target === selectedId);
                    const directed = isDirectedRelation(edge.relation_type);
                    const geometry = edgeGeometry(
                      from,
                      to,
                      index,
                      layout.nodeRadius,
                      directed
                    );
                    const described = describeRelationship({
                      sourceId: edge.source,
                      targetId: edge.target,
                      sourceName: source?.name ?? "",
                      targetName: target?.name ?? "",
                      relationType: edge.relation_type,
                    });
                    const labelText = directed
                      ? to.x >= from.x
                        ? `${edge.relation_type} →`
                        : `← ${edge.relation_type}`
                      : edge.relation_type;
                    const labelWidth =
                      labelText.length * layout.relationCharWidth + 10;
                    const stroke = highlighted
                      ? palette.edgeHighlight
                      : palette.edge;
                    return (
                      <g
                        key={edge.id}
                        opacity={dimmed ? 0.08 : highlighted ? 1 : 0.55}
                      >
                        <path
                          d={geometry.path}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={highlighted ? 2.5 : 1.5}
                          strokeLinecap="round"
                          strokeDasharray={directed ? undefined : "7 6"}
                          markerEnd={
                            directed
                              ? highlighted
                                ? "url(#map-arrow-active)"
                                : "url(#map-arrow)"
                              : undefined
                          }
                        />
                        <g>
                          <title>{described.sentence}</title>
                          <rect
                            x={geometry.labelX - labelWidth / 2}
                            y={geometry.labelY - layout.relationLabelHeight / 2}
                            width={labelWidth}
                            height={layout.relationLabelHeight}
                            rx={layout.relationLabelHeight / 2}
                            fill={palette.labelBg}
                            stroke={
                              highlighted
                                ? palette.labelStrokeHighlight
                                : palette.labelStroke
                            }
                            strokeWidth={0.8}
                          />
                          <text
                            x={geometry.labelX}
                            y={geometry.labelY + 4}
                            textAnchor="middle"
                            fontSize={layout.relationFont}
                            fontWeight={600}
                            fill={
                              highlighted
                                ? palette.labelTextHighlight
                                : palette.labelText
                            }
                          >
                            {labelText}
                          </text>
                        </g>
                      </g>
                    );
                  })}
                </g>

                <g>
                  {graph.nodes.map((node, index) => {
                    const position = positions[node.id] ?? { x: 0, y: 0 };
                    const dimmed = isDimmed(node);
                    const selectedNode = node.id === selectedId;
                    const focusedNode = node.id === focusedId;
                    const colors = clusterColors(node.circle);
                    const avatarSrc = resolveAvatarSrc(node.avatar);
                    const showImage =
                      avatarSrc !== null && !failedAvatars.has(node.id);
                    const label = nodeLabel(node.name, layout.maxNameChars);
                    return (
                      <g
                        key={node.id}
                        transform={`translate(${position.x} ${position.y})`}
                        opacity={dimmed ? (selectedNode ? 0.5 : 0.18) : 1}
                        className={cx(
                          "cursor-grab",
                          draggingId === node.id && "cursor-grabbing"
                        )}
                        style={{ outline: "none" }}
                        role="button"
                        tabIndex={0}
                        aria-label={
                          node.is_me
                            ? `${node.name}, ${node.circle}, tu perfil`
                            : `${node.name}, ${node.circle}`
                        }
                        onFocus={() => setFocusedId(node.id)}
                        onBlur={() =>
                          setFocusedId((current) =>
                            current === node.id ? null : current
                          )
                        }
                        onPointerDown={(event) =>
                          handleNodePointerDown(event, node.id)
                        }
                        onPointerMove={handleNodePointerMove}
                        onPointerUp={endNodeDrag}
                        onPointerCancel={endNodeDrag}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedId(node.id);
                          }
                        }}
                      >
                        <title>{`${node.name} · ${node.circle}`}</title>
                        {node.is_me && (
                          <g pointerEvents="none">
                            <circle
                              r={layout.nodeRadius + 6}
                              fill="none"
                              stroke="#6366f1"
                              strokeWidth={layout.narrow ? 2 : 2.5}
                              opacity={0.92}
                            />
                            <circle
                              r={layout.nodeRadius + 10.5}
                              fill="none"
                              stroke="#d9a441"
                              strokeWidth={1.6}
                              strokeDasharray="4 3"
                              opacity={0.9}
                            />
                          </g>
                        )}
                        {(selectedNode || focusedNode) && (
                          <circle
                            r={layout.nodeRadius + 15}
                            fill="none"
                            stroke={
                              selectedNode ? palette.selection : palette.focusRing
                            }
                            strokeWidth={2.5}
                            strokeDasharray={selectedNode ? "5 4" : "2 3"}
                          />
                        )}
                        <g filter="url(#map-node-shadow)">
                          <circle
                            r={layout.nodeRadius + 2}
                            fill={palette.nodeHalo}
                            opacity={0.92}
                          />
                          <circle
                            r={layout.nodeRadius}
                            fill={
                              showImage
                                ? palette.nodeRing
                                : `url(#cluster-gradient-${node.circle})`
                            }
                            stroke={colors.stroke}
                            strokeWidth={showImage ? 2 : 0}
                          />
                          {showImage ? (
                            <image
                              href={avatarSrc ?? undefined}
                              x={-layout.nodeRadius}
                              y={-layout.nodeRadius}
                              width={layout.nodeRadius * 2}
                              height={layout.nodeRadius * 2}
                              preserveAspectRatio="xMidYMid slice"
                              clipPath={`url(#node-clip-${index})`}
                              onError={() => {
                                setFailedAvatars((previous) => {
                                  const next = new Set(previous);
                                  next.add(node.id);
                                  return next;
                                });
                              }}
                            />
                          ) : node.avatar && !isImageAvatar(node.avatar) ? (
                            <text
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={
                                node.avatar.length > 2
                                  ? layout.nodeRadius * 0.65
                                  : layout.nodeRadius * 0.85
                              }
                              fill="#ffffff"
                            >
                              {node.avatar}
                            </text>
                          ) : (
                            <text
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={layout.nodeRadius * 0.58}
                              fontWeight={700}
                              fill="#ffffff"
                            >
                              {initials(node.name)}
                            </text>
                          )}
                        </g>

                        {node.relation_count > 0 && (
                          <g
                            transform={`translate(${Math.round(
                              layout.nodeRadius * 0.7
                            )} ${-Math.round(layout.nodeRadius * 0.7)})`}
                          >
                            <circle
                              r={layout.narrow ? 7 : 9}
                              fill={palette.countBg}
                              stroke={colors.stroke}
                              strokeWidth={1.5}
                            />
                            <text
                              y={3}
                              textAnchor="middle"
                              fontSize={layout.countFont}
                              fontWeight={700}
                              fill={colors.text}
                            >
                              {node.relation_count}
                            </text>
                          </g>
                        )}

                        {node.is_me && (
                          <g
                            transform={`translate(0 ${-(
                              layout.nodeRadius +
                              (layout.narrow ? 17 : 20)
                            )})`}
                            pointerEvents="none"
                          >
                            <rect
                              x={-12}
                              y={-7.5}
                              width={24}
                              height={15}
                              rx={7.5}
                              fill="#4f46e5"
                              stroke={palette.nodeHalo}
                              strokeWidth={1.4}
                            />
                            <text
                              y={3.4}
                              textAnchor="middle"
                              fontSize={layout.narrow ? 8 : 9}
                              fontWeight={700}
                              fill="#ffffff"
                            >
                              Tú
                            </text>
                          </g>
                        )}

                        <text
                          y={layout.nameOffset}
                          textAnchor="middle"
                          fontSize={layout.nameFont}
                          fontWeight={700}
                          fill={palette.nameText}
                          stroke={palette.nameHalo}
                          strokeWidth={3}
                          paintOrder="stroke"
                        >
                          {label}
                        </text>
                        {node.nickname && (
                          <text
                            y={layout.nicknameOffset}
                            textAnchor="middle"
                            fontSize={layout.nicknameFont}
                            fill={palette.nicknameText}
                            stroke={palette.nicknameHalo}
                            strokeWidth={2.5}
                            paintOrder="stroke"
                          >
                            {truncateText(node.nickname, layout.narrow ? 14 : 18)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>

              {hasDirected && (
                <div className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full border border-stone-200/70 bg-white/85 px-2.5 py-1 text-[10px] font-medium text-stone-500 shadow-sm backdrop-blur dark:border-white/[0.08] dark:bg-[#211F1C]/85 dark:text-stone-400">
                  <span className="hidden font-semibold text-stone-600 sm:inline dark:text-stone-300">
                    A
                  </span>
                  <svg width="20" height="8" viewBox="0 0 20 8" aria-hidden="true">
                    <line
                      x1="0"
                      y1="4"
                      x2="14"
                      y2="4"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                    <path d="M13 1 L19 4 L13 7 Z" fill="currentColor" />
                  </svg>
                  <span className="hidden font-semibold text-stone-600 sm:inline dark:text-stone-300">
                    B
                  </span>
                  <span className="opacity-80">
                    <span className="hidden sm:inline">= </span>A es «rol» de B
                  </span>
                </div>
              )}

              <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl border border-stone-200/80 bg-white/95 p-1 shadow-sm backdrop-blur dark:border-white/[0.1] dark:bg-[#211F1C]/95">
                <button
                  type="button"
                  onClick={() => zoomBy(1.2)}
                  disabled={currentView.w >= layout.maxViewWidth - 1}
                  className="grid h-8 w-8 place-items-center rounded-lg text-stone-600 transition hover:bg-stone-100 disabled:opacity-40 dark:text-stone-300 dark:hover:bg-white/[0.08]"
                  aria-label="Alejar"
                  title="Alejar"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={centerView}
                  className="min-w-12 rounded-lg px-1.5 py-1 text-[11px] font-bold text-stone-600 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.08]"
                  aria-label="Restablecer zoom"
                  title="Restablecer zoom"
                >
                  {zoomPercent}%
                </button>
                <button
                  type="button"
                  onClick={() => zoomBy(0.8)}
                  disabled={currentView.w <= layout.minViewWidth + 1}
                  className="grid h-8 w-8 place-items-center rounded-lg text-stone-600 transition hover:bg-stone-100 disabled:opacity-40 dark:text-stone-300 dark:hover:bg-white/[0.08]"
                  aria-label="Acercar"
                  title="Acercar"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <span className="mx-0.5 h-5 w-px bg-stone-200 dark:bg-white/[0.12]" />
                <button
                  type="button"
                  onClick={centerView}
                  className="grid h-8 w-8 place-items-center rounded-lg text-stone-600 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.08]"
                  aria-label="Encuadrar personas visibles"
                  title="Encuadrar personas visibles"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={resetLayout}
                  className="grid h-8 w-8 place-items-center rounded-lg text-stone-600 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.08]"
                  aria-label="Restablecer posiciones"
                  title="Restablecer posiciones"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>

              <p className="pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 rounded-full bg-white/70 px-2.5 py-1 text-[10px] text-stone-400 backdrop-blur dark:bg-[#211F1C]/70 dark:text-stone-500 lg:block">
                Arrastra los nodos · rueda o botones para zoom
              </p>
            </>
          )}

          {selected && (
            <div
              ref={panelRef}
              className="mt-3 w-full px-0 lg:absolute lg:right-3 lg:top-3 lg:z-10 lg:mt-0 lg:max-h-[calc(100%-1.5rem)] lg:w-80 lg:overflow-y-auto lg:px-0"
            >
              <NodePanel
                key={selected.id}
                node={selected}
                connections={connections}
                candidates={graph.nodes.filter(
                  (node) => node.id !== selected.id
                )}
                panelScrollRef={panelRef}
                onClose={() => setSelectedId(null)}
                onSelectNode={(id) => setSelectedId(id)}
                onOpenContact={() => onOpenContact(selected.id)}
                onDataChange={onDataChange}
              />
            </div>
          )}
        </div>
      </section>

      {graph.nodes.length > 0 && graph.edges.length === 0 && (
        <EmptyState
          icon={Link2}
          title="Todavía no hay relaciones"
          description="Toca un nodo del mapa y crea la primera relación para unir a tu gente."
        />
      )}
    </div>
  );
}

function FilterPill({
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
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 ring-inset transition",
        active
          ? "bg-indigo-600 text-white ring-indigo-600 dark:bg-indigo-500 dark:ring-indigo-500"
          : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50 dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.1] dark:hover:bg-[#34302B]"
      )}
    >
      {dot && (
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: active ? "#ffffff" : dot }}
        />
      )}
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

function NodePanel({
  node,
  connections,
  candidates,
  panelScrollRef,
  onClose,
  onSelectNode,
  onOpenContact,
  onDataChange,
}: {
  node: GraphNode;
  connections: Connection[];
  candidates: GraphNode[];
  panelScrollRef?: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onOpenContact: () => void;
  onDataChange: () => void;
}) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [otherId, setOtherId] = useState("");
  const [relationType, setRelationType] = useState("");
  const [notes, setNotes] = useState("");
  const [inverted, setInverted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const other = candidates.find((candidate) => candidate.id === otherId) ?? null;

  // El panel lateral tiene scroll propio: al abrir el formulario bajamos su
  // scroll para que el desplegable de contactos quepa completo.
  useEffect(() => {
    if (!showForm) return;
    const scroller = panelScrollRef?.current;
    if (scroller && scroller.scrollHeight > scroller.clientHeight) {
      scroller.scrollTop = scroller.scrollHeight;
      return;
    }
    formRef.current?.scrollIntoView({ block: "nearest" });
  }, [showForm, panelScrollRef]);

  const preview = useMemo(() => {
    const type = relationType.trim();
    if (!other || !type) return null;
    const source = inverted ? other : node;
    const target = inverted ? node : other;
    return describeRelationship({
      sourceId: source.id,
      targetId: target.id,
      sourceName: source.name,
      targetName: target.name,
      relationType: type,
      viewerId: node.id,
    });
  }, [other, relationType, inverted, node]);

  async function addRelationship(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!otherId || !relationType.trim()) {
      setError("Elige una persona y escribe el tipo de relación.");
      return;
    }
    setSaving(true);
    try {
      await api.addRelationship({
        contact_a_id: inverted ? otherId : node.id,
        contact_b_id: inverted ? node.id : otherId,
        relation_type: relationType.trim(),
        notes: notes.trim() || null,
      });
      toast.success("Relación creada");
      setOtherId("");
      setRelationType("");
      setNotes("");
      setInverted(false);
      setShowForm(false);
      onDataChange();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo crear la relación"
      );
    } finally {
      setSaving(false);
    }
  }

  async function swapDirection(id: string) {
    setSwappingId(id);
    setError(null);
    try {
      await api.updateRelationship(id, { swap_direction: true });
      toast.success("Dirección invertida");
      onDataChange();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo invertir la dirección"
      );
    } finally {
      setSwappingId(null);
    }
  }

  return (
    <div
      className={cx(
        cardCls,
        "bg-white/95 p-4 shadow-lg backdrop-blur dark:bg-[#211F1C]/95"
      )}
    >
      <div className="flex items-start gap-3">
        <Avatar
          name={node.name}
          avatar={node.avatar}
          circle={node.circle}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-stone-900 dark:text-[#F5F2ED]">
            {node.name}
          </p>
          {node.nickname && (
            <p className="truncate text-xs text-stone-500 dark:text-stone-400">
              «{node.nickname}»
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {node.is_me ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Tú
              </span>
            ) : (
              node.me_relation && (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25">
                  {formatTuRelation(node.me_relation)}
                </span>
              )
            )}
            <CircleBadge circle={node.circle} />
            <span className="text-[11px] text-stone-400 dark:text-stone-500">
              {node.relation_count}{" "}
              {node.relation_count === 1 ? "conexión" : "conexiones"}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel"
          className="rounded-lg p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {node.city && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
          <MapPin className="h-3.5 w-3.5 text-stone-400 dark:text-stone-500" />
          {node.city}
        </p>
      )}

      <button
        type="button"
        onClick={onOpenContact}
        className={cx(btnPrimary, "mt-3 w-full py-1.5 text-xs")}
      >
        Ver ficha
        <ArrowRight className="h-3.5 w-3.5" />
      </button>

      <div className="mt-4">
        <div className="flex items-center gap-2">
          <Users className="h-3.5 w-3.5 text-stone-400 dark:text-stone-500" />
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Personas conectadas
          </h3>
        </div>
        {connections.length === 0 ? (
          <div className="mt-2">
            <EmptyState
              icon={Link2}
              title="Sin conexiones"
              description="Añade una relación para empezar a tejer el mapa."
            />
          </div>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {connections.map(({ edge, other: relative }) => {
              const described = describeRelationship({
                sourceId: edge.source,
                targetId: edge.target,
                sourceName: edge.source === node.id ? node.name : relative.name,
                targetName: edge.target === node.id ? node.name : relative.name,
                relationType: edge.relation_type,
                viewerId: node.id,
              });
              const swapping = swappingId === edge.id;
              return (
                <li
                  key={edge.id}
                  className="flex items-start gap-1.5 rounded-xl p-1.5 transition hover:bg-stone-50 dark:hover:bg-white/[0.05]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectNode(relative.id)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg text-left"
                  >
                    <Avatar
                      name={relative.name}
                      avatar={relative.avatar}
                      circle={relative.circle}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-stone-800 dark:text-stone-100">
                          {relative.name}
                        </span>
                        <span
                          className={cx(
                            "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                            described.directed
                              ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                              : "bg-stone-100 text-stone-600 dark:bg-white/[0.08] dark:text-stone-300"
                          )}
                        >
                          {described.roleOfOther}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                        {described.sentence}
                      </span>
                      {edge.notes && (
                        <span className="mt-0.5 block truncate text-[10px] italic text-stone-400 dark:text-stone-500">
                          {edge.notes}
                        </span>
                      )}
                    </span>
                  </button>
                  {described.directed && (
                    <button
                      type="button"
                      onClick={() => void swapDirection(edge.id)}
                      disabled={swapping}
                      title="Invertir dirección"
                      aria-label="Invertir dirección"
                      className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-white hover:text-indigo-600 disabled:opacity-50 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-indigo-300"
                    >
                      {swapping ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {error && (
        <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
          {error}
        </p>
      )}

      {!showForm ? (
        <button
          type="button"
          onClick={() => {
            setShowForm(true);
            setError(null);
          }}
          disabled={candidates.length === 0}
          className={cx(btnSecondary, "mt-3 w-full py-1.5 text-xs")}
        >
          <Plus className="h-3.5 w-3.5" />
          Nueva relación
        </button>
      ) : (
        <form
          ref={formRef}
          onSubmit={addRelationship}
          className="mt-3 space-y-2 rounded-xl border border-dashed border-stone-200 bg-stone-50/60 p-3 dark:border-white/[0.1] dark:bg-white/[0.03]"
        >
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-stone-600 dark:text-stone-300">
            <Link2 className="h-3.5 w-3.5" />
            Nueva relación
          </p>
          <Field label="Persona">
            <ContactPicker
              contacts={candidates}
              value={otherId}
              onChange={setOtherId}
              compact
              emptyLabel="Elige un contacto"
              ariaLabel="Persona"
            />
          </Field>
          <Field label="Tipo de relación">
            <input
              value={relationType}
              onChange={(event) => setRelationType(event.target.value)}
              className={cx(inputCls, "py-1.5 text-xs")}
              placeholder="Ej. Hermana, Colega"
              list="map-relation-types"
            />
            <datalist id="map-relation-types">
              {RELATION_TYPES.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </Field>

          {preview && (
            <div className="rounded-lg border border-stone-200 bg-white/80 p-2.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
              <p className="text-[11px] leading-4 text-stone-600 dark:text-stone-300">
                {preview.sentence}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] text-stone-400 dark:text-stone-500">
                  {preview.directed
                    ? "El sentido importa"
                    : "Relación simétrica"}
                </span>
                <button
                  type="button"
                  onClick={() => setInverted((value) => !value)}
                  title="Invertir dirección"
                  aria-label="Invertir dirección"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  Invertir
                </button>
              </div>
            </div>
          )}

          <Field label="Notas">
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              className={cx(inputCls, "py-1.5 text-xs")}
              placeholder="Opcional"
            />
          </Field>
          {error && (
            <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className={cx(btnPrimary, "flex-1 py-1.5 text-xs")}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Guardar
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setError(null);
              }}
              className={cx(btnSecondary, "px-3 py-1.5 text-xs")}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
