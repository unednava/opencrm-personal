import type {
  Circle,
  Contact,
  DashboardData,
  Debt,
  GraphData,
  MonsterMood,
  Task,
  TaskArea,
} from "../../shared/types";
import { getMonsterMood } from "./clayMonster";

export const PLAZA_WIDTH = 1000;
export const PLAZA_HEIGHT = 680;
export const PLAZA_CENTER = { x: 500, y: 340 } as const;
export const FOUNTAIN_RADIUS = 64;

export type AmbientPreference = "auto" | "day" | "sunset" | "night";
export type AmbientMode = "day" | "sunset" | "night";

export type PlazaSignalKind = "birthday" | "followup" | "task" | "debt";

export interface PlazaSignal {
  kind: PlazaSignalKind;
  emoji: string;
  label: string;
  isToday?: boolean;
}

export interface PlazaContactSummary {
  contact: Contact;
  signals: PlazaSignal[];
  primarySignal: PlazaSignal | null;
  hasPending: boolean;
  openTasksCount: number;
  openDebtsCount: number;
  daysUntilBirthday: number | null;
  overdueDays: number | null;
  relatedIds: string[];
}

export interface PlazaZone {
  id: Circle | "center";
  label: string;
  subtitle: string;
  x: number;
  y: number;
  radius: number;
  accent: string;
}

export const PLAZA_ZONES: Record<Circle, PlazaZone> = {
  Amigos: {
    id: "Amigos",
    label: "Cafetería",
    subtitle: "Amigos",
    x: 215,
    y: 185,
    radius: 112,
    accent: "#d97706",
  },
  Trabajo: {
    id: "Trabajo",
    label: "Pérgola",
    subtitle: "Trabajo",
    x: 785,
    y: 185,
    radius: 112,
    accent: "#2563eb",
  },
  Familia: {
    id: "Familia",
    label: "Jardín Familiar",
    subtitle: "Familia",
    x: 215,
    y: 500,
    radius: 112,
    accent: "#e11d48",
  },
  Conocidos: {
    id: "Conocidos",
    label: "Glorieta",
    subtitle: "Conocidos",
    x: 785,
    y: 500,
    radius: 112,
    accent: "#0d9488",
  },
};

export type PlazaAgentState = "walking" | "idle" | "chatting" | "celebrating";

export interface PlazaAgent {
  id: string;
  circle: Circle;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  state: PlazaAgentState;
  stateTimer: number;
  bouncePhase: number;
  facing: -1 | 1;
  chatEmoji: string | null;
  chatPartnerId: string | null;
  celebrateTimer: number;
  manualTarget: boolean;
  speed: number;
}

export interface PlazaActivityItem {
  id: string;
  text: string;
  emoji: string;
  timestamp: number;
}

const CHAT_EMOJIS_BY_CIRCLE: Record<Circle, readonly string[]> = {
  Familia: ["💬", "🏡", "💛", "🍲", "🌿"],
  Amigos: ["☕", "🎵", "😄", "💬", "✨"],
  Trabajo: ["💡", "📋", "☕", "💬", "🚀"],
  Conocidos: ["👋", "💬", "🌿", "☕", "😊"],
};

const SHARED_CHAT_EMOJIS = ["💬", "☕", "💡", "🎵", "✨", "😄"] as const;

export function resolveAmbientMode(
  pref: AmbientPreference,
  hour: number = new Date().getHours()
): AmbientMode {
  if (pref !== "auto") return pref;
  if (hour >= 6 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "sunset";
  return "night";
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Clamps any point inside the walkable plaza area and pushes it outside the central fountain.
 */
export function clampToWalkablePlaza(
  x: number,
  y: number
): { x: number; y: number } {
  const marginX = 56;
  const marginY = 58;
  let cx = Math.max(marginX, Math.min(PLAZA_WIDTH - marginX, x));
  let cy = Math.max(marginY, Math.min(PLAZA_HEIGHT - marginY, y));

  const dx = cx - PLAZA_CENTER.x;
  const dy = cy - PLAZA_CENTER.y;
  const dist = Math.hypot(dx, dy);
  const minFountainDist = FOUNTAIN_RADIUS + 26;

  if (dist < minFountainDist) {
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    cx = PLAZA_CENTER.x + Math.cos(angle) * minFountainDist;
    cy = PLAZA_CENTER.y + Math.sin(angle) * minFountainDist;
  }

  return { x: cx, y: cy };
}

export function buildRelationshipMap(
  graph: GraphData | null
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  if (!graph) return map;
  for (const edge of graph.edges) {
    if (!map.has(edge.source)) map.set(edge.source, new Set());
    if (!map.has(edge.target)) map.set(edge.target, new Set());
    map.get(edge.source)!.add(edge.target);
    map.get(edge.target)!.add(edge.source);
  }
  return map;
}

export function computePlazaSummaries(params: {
  contacts: Contact[];
  dashboard: DashboardData | null;
  tasks: Task[];
  debts: Debt[];
  relationMap: Map<string, Set<string>>;
}): Map<string, PlazaContactSummary> {
  const { contacts, dashboard, tasks, debts, relationMap } = params;

  const birthdayMap = new Map<string, number>();
  for (const item of dashboard?.upcoming_birthdays ?? []) {
    birthdayMap.set(item.id, item.days_until);
  }

  const followupMap = new Map<string, number>();
  for (const item of dashboard?.follow_up_alerts ?? []) {
    followupMap.set(item.id, item.days_overdue);
  }

  const openTasksByContact = new Map<string, number>();
  for (const task of tasks) {
    if (task.contact_id && task.status !== "done") {
      openTasksByContact.set(
        task.contact_id,
        (openTasksByContact.get(task.contact_id) ?? 0) + 1
      );
    }
  }

  const openDebtsByContact = new Map<string, number>();
  for (const debt of debts) {
    if (debt.contact_id && debt.status === "open") {
      openDebtsByContact.set(
        debt.contact_id,
        (openDebtsByContact.get(debt.contact_id) ?? 0) + 1
      );
    }
  }

  const result = new Map<string, PlazaContactSummary>();

  for (const contact of contacts) {
    const signals: PlazaSignal[] = [];
    const daysUntilBirthday = birthdayMap.get(contact.id) ?? null;
    const overdueDays = followupMap.get(contact.id) ?? null;
    const openTasksCount = openTasksByContact.get(contact.id) ?? 0;
    const openDebtsCount = openDebtsByContact.get(contact.id) ?? 0;

    if (daysUntilBirthday !== null && daysUntilBirthday <= 7) {
      signals.push({
        kind: "birthday",
        emoji: "🎂",
        label:
          daysUntilBirthday === 0
            ? "¡Cumpleaños hoy!"
            : daysUntilBirthday === 1
              ? "Cumpleaños mañana"
              : `Cumpleaños en ${daysUntilBirthday} días`,
        isToday: daysUntilBirthday === 0,
      });
    }

    if (overdueDays !== null) {
      signals.push({
        kind: "followup",
        emoji: overdueDays > 14 ? "💤" : "👋",
        label:
          overdueDays <= 1
            ? "Pendiente de saludar"
            : `Hace ${overdueDays} días sin hablar`,
      });
    }

    if (openTasksCount > 0) {
      signals.push({
        kind: "task",
        emoji: "📋",
        label:
          openTasksCount === 1
            ? "1 tarea pendiente"
            : `${openTasksCount} tareas pendientes`,
      });
    }

    if (openDebtsCount > 0) {
      signals.push({
        kind: "debt",
        emoji: "💸",
        label:
          openDebtsCount === 1
            ? "1 deuda abierta"
            : `${openDebtsCount} deudas abiertas`,
      });
    }

    result.set(contact.id, {
      contact,
      signals,
      primarySignal: signals[0] ?? null,
      hasPending: signals.length > 0,
      openTasksCount,
      openDebtsCount,
      daysUntilBirthday,
      overdueDays,
      relatedIds: Array.from(relationMap.get(contact.id) ?? []),
    });
  }

  return result;
}

function pickZoneTarget(
  circle: Circle,
  rand: () => number,
  preferCenter = false
): { x: number; y: number } {
  const goToCenter = preferCenter || rand() < 0.28;
  if (goToCenter) {
    const angle = rand() * Math.PI * 2;
    const dist = FOUNTAIN_RADIUS + 40 + rand() * 58;
    return clampToWalkablePlaza(
      PLAZA_CENTER.x + Math.cos(angle) * dist,
      PLAZA_CENTER.y + Math.sin(angle) * dist
    );
  }
  const zone = PLAZA_ZONES[circle];
  const angle = rand() * Math.PI * 2;
  const dist = Math.sqrt(rand()) * zone.radius;
  return clampToWalkablePlaza(
    zone.x + Math.cos(angle) * dist,
    zone.y + Math.sin(angle) * dist
  );
}

export function createInitialAgents(
  contacts: Contact[],
  existing?: Map<string, PlazaAgent>
): PlazaAgent[] {
  return contacts.map((contact) => {
    const prev = existing?.get(contact.id);
    if (prev) {
      return { ...prev, circle: contact.circle };
    }
    const rand = seededRand(hashString(contact.id));
    const start = pickZoneTarget(contact.circle, rand, false);
    const next = pickZoneTarget(contact.circle, rand, false);
    return {
      id: contact.id,
      circle: contact.circle,
      x: start.x,
      y: start.y,
      targetX: next.x,
      targetY: next.y,
      state: rand() < 0.45 ? "idle" : "walking",
      stateTimer: 1.5 + rand() * 3.5,
      bouncePhase: rand() * Math.PI * 2,
      facing: next.x >= start.x ? 1 : -1,
      chatEmoji: null,
      chatPartnerId: null,
      celebrateTimer: 0,
      manualTarget: false,
      speed: 32 + rand() * 14,
    };
  });
}

export function commandAgentToPoint(
  agents: PlazaAgent[],
  agentId: string,
  rawX: number,
  rawY: number
): PlazaAgent[] {
  const target = clampToWalkablePlaza(rawX, rawY);
  return agents.map((agent) => {
    if (agent.id !== agentId) return agent;
    return {
      ...agent,
      targetX: target.x,
      targetY: target.y,
      state: "walking",
      stateTimer: 10,
      chatEmoji: null,
      chatPartnerId: null,
      manualTarget: true,
      facing: target.x >= agent.x ? 1 : -1,
    };
  });
}

export function triggerCelebration(
  agents: PlazaAgent[],
  agentId: string
): PlazaAgent[] {
  return agents.map((agent) => {
    if (agent.id !== agentId) return agent;
    return {
      ...agent,
      state: "celebrating",
      celebrateTimer: 2.6,
      stateTimer: 2.6,
      chatEmoji: "✨",
      chatPartnerId: null,
      manualTarget: false,
    };
  });
}

/**
 * Arranges contacts matching a tag around the central fountain ("Reunión en la fuente")
 * while non-matching contacts gently drift to their outer zone edges.
 */
export function applyTagGathering(
  agents: PlazaAgent[],
  matchingIds: Set<string>
): PlazaAgent[] {
  const matched = agents.filter((a) => matchingIds.has(a.id));
  const total = Math.max(1, matched.length);
  const indexById = new Map<string, number>();
  matched.forEach((a, idx) => indexById.set(a.id, idx));

  return agents.map((agent) => {
    const matchIndex = indexById.get(agent.id);
    if (matchIndex !== undefined) {
      const angle = (matchIndex / total) * Math.PI * 2 - Math.PI / 2;
      const ringRadius = FOUNTAIN_RADIUS + 46 + (matchIndex % 2) * 20;
      const target = clampToWalkablePlaza(
        PLAZA_CENTER.x + Math.cos(angle) * ringRadius,
        PLAZA_CENTER.y + Math.sin(angle) * ringRadius
      );
      return {
        ...agent,
        targetX: target.x,
        targetY: target.y,
        state: "walking",
        stateTimer: 8,
        chatEmoji: null,
        chatPartnerId: null,
        manualTarget: false,
      };
    }

    const zone = PLAZA_ZONES[agent.circle];
    const angle = (hashString(agent.id) % 360) * (Math.PI / 180);
    const target = clampToWalkablePlaza(
      zone.x + Math.cos(angle) * (zone.radius * 0.9),
      zone.y + Math.sin(angle) * (zone.radius * 0.9)
    );
    return {
      ...agent,
      targetX: target.x,
      targetY: target.y,
      state: "walking",
      stateTimer: 6,
      manualTarget: false,
    };
  });
}

export interface StepResult {
  agents: PlazaAgent[];
  newActivity: PlazaActivityItem | null;
}

export function stepPlazaSimulation(params: {
  agents: PlazaAgent[];
  dt: number;
  relationMap: Map<string, Set<string>>;
  contactNames: Map<string, string>;
  activeTagMatchingIds?: Set<string> | null;
  rand?: () => number;
}): StepResult {
  const {
    agents,
    dt,
    relationMap,
    contactNames,
    activeTagMatchingIds,
    rand = Math.random,
  } = params;

  const clampedDt = Math.min(0.08, Math.max(0.001, dt));
  let newActivity: PlazaActivityItem | null = null;

  const nextAgents = agents.map((agent) => {
    const a = { ...agent };

    if (a.state === "celebrating") {
      a.celebrateTimer -= clampedDt;
      a.bouncePhase += clampedDt * 14;
      if (a.celebrateTimer <= 0) {
        a.state = "idle";
        a.stateTimer = 2 + rand() * 2;
        a.chatEmoji = null;
      }
      return a;
    }

    if (a.state === "chatting") {
      a.stateTimer -= clampedDt;
      a.bouncePhase += clampedDt * 3.5;
      if (a.stateTimer <= 0) {
        a.state = "idle";
        a.stateTimer = 1.2 + rand() * 2.2;
        a.chatEmoji = null;
        a.chatPartnerId = null;
      }
      return a;
    }

    if (a.state === "idle") {
      a.stateTimer -= clampedDt;
      if (a.stateTimer <= 0) {
        const isTagFocused =
          activeTagMatchingIds && activeTagMatchingIds.has(a.id);
        const target = pickZoneTarget(a.circle, rand, Boolean(isTagFocused));
        a.targetX = target.x;
        a.targetY = target.y;
        a.state = "walking";
        a.stateTimer = 8;
        a.manualTarget = false;
      }
      return a;
    }

    // Walking state
    const dx = a.targetX - a.x;
    const dy = a.targetY - a.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 6) {
      a.x = a.targetX;
      a.y = a.targetY;
      a.state = "idle";
      a.stateTimer = a.manualTarget ? 4.5 : 2 + rand() * 4;
      a.manualTarget = false;
      return a;
    }

    const step = Math.min(dist, a.speed * clampedDt);
    let nx = a.x + (dx / dist) * step;
    let ny = a.y + (dy / dist) * step;

    // Gentle steer around fountain
    const fdx = nx - PLAZA_CENTER.x;
    const fdy = ny - PLAZA_CENTER.y;
    const fdist = Math.hypot(fdx, fdy);
    const minDist = FOUNTAIN_RADIUS + 24;
    if (fdist < minDist && fdist > 0.001) {
      const push = minDist - fdist;
      nx += (fdx / fdist) * push;
      ny += (fdy / fdist) * push;
    }

    const clamped = clampToWalkablePlaza(nx, ny);
    a.x = clamped.x;
    a.y = clamped.y;
    a.facing = dx >= 0 ? 1 : -1;
    a.bouncePhase += clampedDt * 9;
    return a;
  });

  // Gentle soft separation so avatars don't completely overlap
  for (let i = 0; i < nextAgents.length; i += 1) {
    for (let j = i + 1; j < nextAgents.length; j += 1) {
      const a = nextAgents[i]!;
      const b = nextAgents[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.01 && dist < 44) {
        const push = (44 - dist) * 0.08;
        const ux = dx / dist;
        const uy = dy / dist;
        const pa = clampToWalkablePlaza(a.x - ux * push, a.y - uy * push);
        const pb = clampToWalkablePlaza(b.x + ux * push, b.y + uy * push);
        a.x = pa.x;
        a.y = pa.y;
        b.x = pb.x;
        b.y = pb.y;
      }

      // Spontaneous chats when two walking/idle avatars pass close by
      if (
        !newActivity &&
        dist > 34 &&
        dist < 82 &&
        (a.state === "walking" || a.state === "idle") &&
        (b.state === "walking" || b.state === "idle") &&
        !a.manualTarget &&
        !b.manualTarget
      ) {
        const areRelated = relationMap.get(a.id)?.has(b.id) ?? false;
        const sameCircle = a.circle === b.circle;
        const chance = areRelated
          ? 0.055 * clampedDt * 60
          : sameCircle
            ? 0.02 * clampedDt * 60
            : 0.008 * clampedDt * 60;

        if (rand() < chance) {
          const emojiPool = areRelated
            ? ["💛", "💬", "☕", "✨"]
            : sameCircle
              ? CHAT_EMOJIS_BY_CIRCLE[a.circle]
              : SHARED_CHAT_EMOJIS;
          const emoji =
            emojiPool[Math.floor(rand() * emojiPool.length)] ?? "💬";
          const duration = areRelated ? 4.8 : 3.4;

          a.state = "chatting";
          a.stateTimer = duration;
          a.chatEmoji = emoji;
          a.chatPartnerId = b.id;
          a.facing = b.x >= a.x ? 1 : -1;

          b.state = "chatting";
          b.stateTimer = duration;
          b.chatEmoji = emoji;
          b.chatPartnerId = a.id;
          b.facing = a.x >= b.x ? 1 : -1;

          const nameA = contactNames.get(a.id) ?? "Alguien";
          const nameB = contactNames.get(b.id) ?? "alguien";
          const zoneLabel = describeLocation((a.x + b.x) / 2, (a.y + b.y) / 2);

          newActivity = {
            id: `${a.id}-${b.id}-${Date.now()}`,
            text: `${nameA} y ${nameB} charlan en ${zoneLabel}`,
            emoji,
            timestamp: Date.now(),
          };
        }
      }
    }
  }

  return { agents: nextAgents, newActivity };
}

export function describeLocation(x: number, y: number): string {
  const distCenter = Math.hypot(x - PLAZA_CENTER.x, y - PLAZA_CENTER.y);
  if (distCenter < 145) return "la Fuente Central";

  let closest: PlazaZone = PLAZA_ZONES.Amigos;
  let best = Infinity;
  for (const zone of Object.values(PLAZA_ZONES)) {
    const d = Math.hypot(x - zone.x, y - zone.y);
    if (d < best) {
      best = d;
      closest = zone;
    }
  }
  return closest.label;
}

/* ---------- Monstruos Clay de Tareas ---------- */

export const PLAZA_MONSTER_AREAS: readonly TaskArea[] = [
  "Trabajo",
  "Personal",
  "Proyectos",
] as const;

/**
 * Rincones tranquilos donde cada monstruo duerme la siesta cuando ya no
 * le queda ninguna tarea abierta. Evitan las cuatro zonas de contactos.
 */
export const PLAZA_MONSTER_SLEEP_SPOTS: Record<TaskArea, { x: number; y: number }> =
  {
    Trabajo: { x: 500, y: 118 },
    Personal: { x: 500, y: 566 },
    Proyectos: { x: 858, y: 336 },
  };

/** Ángulos base separados 120° para que orbiten sin amontonarse. */
const MONSTER_ORBIT_BASE: Record<TaskArea, number> = {
  Trabajo: -Math.PI / 2,
  Personal: Math.PI / 6,
  Proyectos: (Math.PI * 5) / 6,
};

const PRIORITY_RANK: Record<Task["priority"], number> = {
  alta: 0,
  media: 1,
  baja: 2,
};

export type PlazaMonsterPhase = "patrol" | "returning" | "resting" | "sleeping";

export interface PlazaMonsterAgent {
  area: TaskArea;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  mood: MonsterMood;
  openCount: number;
  topTaskTitle: string | null;
  targetContactId: string | null;
  phase: PlazaMonsterPhase;
  phaseTimer: number;
  orbitAngle: number;
  bobPhase: number;
  sleepSpot: { x: number; y: number };
}

interface MonsterAreaSummary {
  open: Task[];
  mood: MonsterMood;
  openCount: number;
  topTaskTitle: string | null;
  targetContactId: string | null;
}

function summarizeArea(tasks: Task[], area: TaskArea): MonsterAreaSummary {
  const open = tasks.filter(
    (task) => task.area === area && task.status !== "done"
  );
  const sorted = [...open].sort(
    (a, b) =>
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31")
  );
  return {
    open,
    mood: getMonsterMood(tasks, area),
    openCount: open.length,
    topTaskTitle: sorted[0]?.title ?? null,
    targetContactId: sorted[0]?.contact_id ?? null,
  };
}

function patrolDuration(mood: MonsterMood, index: number): number {
  return mood === "rowdy" ? 16 + index * 2 : 12 + index * 2;
}

function restDuration(mood: MonsterMood, index: number): number {
  return mood === "rowdy" ? 3.5 + index * 0.75 : 7.5 + index * 1.25;
}

/**
 * Crea (o reconcilia) los tres monstruos de la plaza. Si recibe agentes
 * previos conserva sus posiciones y fase para no reiniciar el paseo.
 */
export function initPlazaMonsters(
  tasks: Task[],
  existing?: PlazaMonsterAgent[] | Map<TaskArea, PlazaMonsterAgent>
): PlazaMonsterAgent[] {
  const previous = new Map<TaskArea, PlazaMonsterAgent>();
  if (existing) {
    const list =
      existing instanceof Map ? Array.from(existing.values()) : existing;
    for (const agent of list) previous.set(agent.area, agent);
  }

  return PLAZA_MONSTER_AREAS.map((area, index) => {
    const summary = summarizeArea(tasks, area);
    const sleepSpot = PLAZA_MONSTER_SLEEP_SPOTS[area];
    const orbitAngle = MONSTER_ORBIT_BASE[area];
    const prev = previous.get(area);

    const nextPhase: PlazaMonsterPhase =
      summary.openCount === 0
        ? prev && Math.hypot(prev.x - sleepSpot.x, prev.y - sleepSpot.y) > 3
          ? "returning"
          : "sleeping"
        : prev && prev.phase !== "sleeping"
          ? prev.phase
          : "patrol";

    const nextTimer =
      summary.openCount === 0
        ? 0
        : prev && prev.phase !== "sleeping"
          ? prev.phaseTimer
          : patrolDuration(summary.mood, index);

    const base = {
      area,
      mood: summary.mood,
      openCount: summary.openCount,
      topTaskTitle: summary.topTaskTitle,
      targetContactId: summary.targetContactId,
      phase: nextPhase,
      phaseTimer: nextTimer,
      sleepSpot,
      orbitAngle: prev?.orbitAngle ?? orbitAngle,
      bobPhase: prev?.bobPhase ?? (index * Math.PI * 2) / 3,
    };

    if (prev) return { ...prev, ...base };

    const start =
      summary.openCount === 0
        ? sleepSpot
        : clampToWalkablePlaza(
            PLAZA_CENTER.x + Math.cos(orbitAngle) * 120,
            PLAZA_CENTER.y + Math.sin(orbitAngle) * 120 * 0.78
          );

    return { ...base, x: start.x, y: start.y, targetX: start.x, targetY: start.y };
  });
}

/**
 * Un paso de simulación:
 * - Si el monstruo no tiene tareas abiertas: vuelve a su rincón y duerme (`sleeping`).
 * - Si tiene tareas abiertas: alterna entre rondar al contacto asignado a su tarea
 *   principal (o a tu avatar / fuente central si no tiene contacto), volver a su rincón
 *   (`returning`) y hacer una breve pausa allí (`resting`) antes de volver a salir.
 */
export function stepPlazaMonsters(
  monsters: PlazaMonsterAgent[],
  tasks: Task[],
  ownerPos: { x: number; y: number } | null,
  dt: number,
  contactPositions?: Map<string, { x: number; y: number }>
): PlazaMonsterAgent[] {
  if (monsters.length === 0) return monsters;
  const step = Math.min(0.1, Math.max(0.001, dt));
  const owner = ownerPos
    ? clampToWalkablePlaza(ownerPos.x, ownerPos.y)
    : PLAZA_CENTER;

  const summaries = new Map<TaskArea, MonsterAreaSummary>();
  for (const agent of monsters) {
    if (!summaries.has(agent.area)) {
      summaries.set(agent.area, summarizeArea(tasks, agent.area));
    }
  }

  const next = monsters.map((agent, index) => {
    const summary = summaries.get(agent.area)!;
    const mood = summary.mood;

    const a: PlazaMonsterAgent = {
      ...agent,
      mood,
      openCount: summary.openCount,
      topTaskTitle: summary.topTaskTitle,
      targetContactId: summary.targetContactId,
    };

    // Sin tareas: vuelve tranquilo a su rincón y se queda dormido.
    if (a.openCount === 0) {
      a.bobPhase = agent.bobPhase + step * 1.3;
      const target = a.sleepSpot;
      a.targetX = target.x;
      a.targetY = target.y;
      const dist = Math.hypot(target.x - a.x, target.y - a.y);
      if (dist > 2.5) {
        a.phase = "returning";
        const travel = Math.min(dist, 38 * step);
        a.x += ((target.x - a.x) / dist) * travel;
        a.y += ((target.y - a.y) / dist) * travel;
      } else {
        a.x = target.x;
        a.y = target.y;
        a.phase = "sleeping";
        a.phaseTimer = 0;
      }
      return a;
    }

    // Si estaba dormido y apareció una tarea nueva, despierta a rondar.
    if (a.phase === "sleeping") {
      a.phase = "patrol";
      a.phaseTimer = patrolDuration(mood, index);
    }

    // Pausa en su rincón antes de salir de nuevo.
    if (a.phase === "resting") {
      a.bobPhase = agent.bobPhase + step * (mood === "rowdy" ? 2.8 : 1.7);
      a.targetX = a.sleepSpot.x;
      a.targetY = a.sleepSpot.y;
      a.phaseTimer = Math.max(0, a.phaseTimer - step);
      if (a.phaseTimer <= 0) {
        a.phase = "patrol";
        a.phaseTimer = patrolDuration(mood, index);
      }
      return a;
    }

    // Regresando a su rincón para tomar un respiro.
    if (a.phase === "returning") {
      a.bobPhase = agent.bobPhase + step * (mood === "rowdy" ? 4.6 : 2.8);
      const target = a.sleepSpot;
      a.targetX = target.x;
      a.targetY = target.y;
      const dist = Math.hypot(target.x - a.x, target.y - a.y);
      if (dist > 3) {
        const speed = mood === "rowdy" ? 68 : 48;
        const travel = Math.min(dist, speed * step);
        a.x += ((target.x - a.x) / dist) * travel;
        a.y += ((target.y - a.y) / dist) * travel;
      } else {
        a.x = target.x;
        a.y = target.y;
        a.phase = "resting";
        a.phaseTimer = restDuration(mood, index);
      }
      return a;
    }

    // Fase "patrol": ronda al contacto asignado a su tarea principal, o a ti si no tiene.
    const bobSpeed = mood === "rowdy" ? 6.4 : 3.2;
    a.bobPhase = agent.bobPhase + step * bobSpeed;
    a.phaseTimer = Math.max(0, a.phaseTimer - step);

    const assignedPos =
      a.targetContactId && contactPositions?.has(a.targetContactId)
        ? clampToWalkablePlaza(
            contactPositions.get(a.targetContactId)!.x,
            contactPositions.get(a.targetContactId)!.y
          )
        : null;
    const anchor = assignedPos ?? owner;

    const spin = mood === "rowdy" ? 0.46 : 0.24;
    a.orbitAngle = (agent.orbitAngle + spin * step) % (Math.PI * 2);
    const radius = (mood === "rowdy" ? 116 : 96) + index * 8;
    const target = clampToWalkablePlaza(
      anchor.x + Math.cos(a.orbitAngle) * radius,
      anchor.y + Math.sin(a.orbitAngle) * radius * 0.78
    );
    a.targetX = target.x;
    a.targetY = target.y;

    const dx = target.x - a.x;
    const dy = target.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      const speed = mood === "rowdy" ? 80 : 58;
      const travel = Math.min(dist, speed * step);
      a.x += (dx / dist) * travel;
      a.y += (dy / dist) * travel;
    }

    if (a.phaseTimer <= 0) {
      a.phase = "returning";
    }
    return a;
  });

  // Separación suave para que nunca se monten unos encima de otros.
  for (let i = 0; i < next.length; i += 1) {
    for (let j = i + 1; j < next.length; j += 1) {
      const a = next[i]!;
      const b = next[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.01 && dist < 54) {
        const push = (54 - dist) * 0.14;
        const ux = dx / dist;
        const uy = dy / dist;
        const pa = clampToWalkablePlaza(a.x - ux * push, a.y - uy * push);
        const pb = clampToWalkablePlaza(b.x + ux * push, b.y + uy * push);
        a.x = pa.x;
        a.y = pa.y;
        b.x = pb.x;
        b.y = pb.y;
      }
    }
  }

  return next;
}

/* ---------- Aforo inteligente (Smart Capacity) ---------- */

export const PLAZA_CAPACITY_DESKTOP = 24;
export const PLAZA_CAPACITY_MOBILE = 16;
export const PLAZA_CAPACITY_COMPACT = 12;

export interface PlazaVisitorSelection {
  visibleContacts: Contact[];
  pinnedIds: Set<string>;
  totalMatching: number;
  hiddenCount: number;
  capacityLimited: boolean;
}

function pendingUrgencyScore(summary: PlazaContactSummary | undefined): number {
  if (!summary || !summary.hasPending) return 0;
  let score = 0;
  if (summary.daysUntilBirthday !== null && summary.daysUntilBirthday <= 7) {
    score += 1000 - summary.daysUntilBirthday * 50;
  }
  if (summary.openTasksCount > 0) {
    score += 200 + Math.min(summary.openTasksCount, 10) * 20;
  }
  if (summary.overdueDays !== null) {
    score += 100 + Math.min(summary.overdueDays, 120);
  }
  if (summary.openDebtsCount > 0) {
    score += 50 + Math.min(summary.openDebtsCount, 10) * 10;
  }
  return score;
}

function visitorPoolScore(contact: Contact, rotationSeed: number): number {
  const jitter = hashString(`${contact.id}:${rotationSeed}`) / 0xffffffff;
  if (rotationSeed > 0) return jitter;
  // En el turno inicial (0), damos un pequeño empuje a contactos recientes
  // o de alta frecuencia sin perder variedad entre círculos.
  let boost = 0;
  if (contact.last_contact_at) boost += 0.22;
  if (
    contact.ideal_contact_frequency_days !== null &&
    contact.ideal_contact_frequency_days <= 14
  ) {
    boost += 0.14;
  }
  return jitter * 0.7 + boost;
}

/**
 * Selecciona qué contactos pasean en Plaza respetando un aforo cómodo.
 * Orden de prioridad:
 * 1. Anclados («Mi perfil», contacto seleccionado/buscado, objetivo de monstruos).
 * 2. Contactos con señales activas (cumpleaños, tareas, seguimiento, deudas).
 * 3. Visitantes rotativos del resto del grupo según `rotationSeed`.
 */
export function selectPlazaVisitors(params: {
  contacts: Contact[];
  summaries: Map<string, PlazaContactSummary>;
  capacity: number;
  rotationSeed?: number;
  pinnedIds?: ReadonlySet<string>;
  showAll?: boolean;
}): PlazaVisitorSelection {
  const {
    contacts,
    summaries,
    capacity,
    rotationSeed = 0,
    pinnedIds,
    showAll = false,
  } = params;

  const safeCapacity = Math.max(1, Math.floor(capacity));
  const resolvedPinned = new Set<string>();
  for (const contact of contacts) {
    if (contact.is_me || pinnedIds?.has(contact.id)) {
      resolvedPinned.add(contact.id);
    }
  }

  if (showAll || contacts.length <= safeCapacity) {
    return {
      visibleContacts: contacts,
      pinnedIds: resolvedPinned,
      totalMatching: contacts.length,
      hiddenCount: 0,
      capacityLimited: false,
    };
  }

  const pinned: Contact[] = [];
  const pending: Contact[] = [];
  const regular: Contact[] = [];

  for (const contact of contacts) {
    if (resolvedPinned.has(contact.id)) {
      pinned.push(contact);
    } else if (summaries.get(contact.id)?.hasPending) {
      pending.push(contact);
    } else {
      regular.push(contact);
    }
  }

  pending.sort(
    (a, b) =>
      pendingUrgencyScore(summaries.get(b.id)) -
      pendingUrgencyScore(summaries.get(a.id))
  );

  regular.sort(
    (a, b) =>
      visitorPoolScore(b, rotationSeed) - visitorPoolScore(a, rotationSeed)
  );

  const visibleContacts: Contact[] = [...pinned];
  const remainingSlots = Math.max(0, safeCapacity - visibleContacts.length);
  if (remainingSlots > 0) {
    const candidates = [...pending, ...regular];
    visibleContacts.push(...candidates.slice(0, remainingSlots));
  }

  const hiddenCount = Math.max(0, contacts.length - visibleContacts.length);
  return {
    visibleContacts,
    pinnedIds: resolvedPinned,
    totalMatching: contacts.length,
    hiddenCount,
    capacityLimited: hiddenCount > 0,
  };
}
