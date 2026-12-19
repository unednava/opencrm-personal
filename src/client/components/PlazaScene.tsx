import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type {
  Circle,
  Contact,
  TaskArea,
  TaskMonster,
} from "../../shared/types";
import { resolveAvatarSrc } from "../lib/avatar";
import { initials } from "../lib/format";
import {
  PLAZA_HEIGHT,
  PLAZA_WIDTH,
  PLAZA_ZONES,
  type AmbientMode,
  type PlazaAgent,
  type PlazaContactSummary,
  type PlazaMonsterAgent,
} from "../lib/plazaEngine";
import {
  MONSTER_MOOD_META,
  renderClayMonsterDataUri,
} from "../lib/clayMonster";
import { cx } from "../lib/ui";

/* ---------- Props ---------- */

export interface PlazaSceneProps {
  agents: PlazaAgent[];
  summaries: Map<string, PlazaContactSummary>;
  ambient: AmbientMode;
  selectedId: string | null;
  matchIds: Set<string>;
  destination: { x: number; y: number; key: number } | null;
  onSelectAgent: (id: string) => void;
  onGroundClick: (x: number, y: number) => void;
  /** Monstruos Clay de Tareas (nombre + receta) por categoría. */
  monsters?: TaskMonster[];
  /** Posiciones animadas de los monstruos; la página las mueve cada frame. */
  monsterAgents?: PlazaMonsterAgent[];
  selectedMonsterArea?: TaskArea | null;
  onSelectMonster?: (area: TaskArea) => void;
  /** Modo pequeño (Hoy): sin globos de tareas. */
  compact?: boolean;
  /** Escala visual de la escena (0.75 a 1.6) con desplazamiento interno. */
  zoom?: number;
}

interface AvatarVisual {
  src: string | null;
  emoji: string | null;
  initials: string;
  label: string;
}

/* ---------- Ilustración de fondo ---------- */

const PLAZA_BG = "/plaza/plaza-bg.webp";

const AMBIENT_FILTER: Record<AmbientMode, string> = {
  day: "brightness(1.01) saturate(1.02)",
  sunset: "brightness(0.94) saturate(1.12) sepia(0.18)",
  night: "brightness(0.56) saturate(0.88) hue-rotate(-14deg)",
};

const AMBIENT_TINT: Record<AmbientMode, string> = {
  day: "linear-gradient(180deg, rgba(255,250,238,0.05), rgba(255,244,224,0.02))",
  sunset:
    "radial-gradient(85% 70% at 84% 4%, rgba(255,188,110,0.30) 0%, rgba(255,170,96,0.08) 45%, rgba(255,150,80,0) 72%), linear-gradient(186deg, rgba(255,178,102,0.14) 0%, rgba(255,206,140,0.03) 46%, rgba(224,116,66,0.16) 100%)",
  night:
    "linear-gradient(180deg, rgba(10,26,46,0.34) 0%, rgba(14,30,46,0.16) 44%, rgba(6,16,28,0.4) 100%)",
};

const CIRCLE_GRADIENT: Record<Circle, [string, string]> = {
  Familia: ["#fb7185", "#be123c"],
  Amigos: ["#c084fc", "#6d28d9"],
  Trabajo: ["#60a5fa", "#1d4ed8"],
  Conocidos: ["#fbbf24", "#b45309"],
};

/** Píldoras discretas en las 4 esquinas de la ilustración. */
const ZONE_PILLS: { circle: Circle; short: string; position: string }[] = [
  { circle: "Amigos", short: "Cafetería", position: "left-2 top-2" },
  { circle: "Trabajo", short: "Pérgola", position: "right-2 top-2" },
  { circle: "Familia", short: "Jardín", position: "left-2 bottom-2" },
  { circle: "Conocidos", short: "Glorieta", position: "right-2 bottom-2" },
];

/** Faroles dibujados en la ilustración (coordenadas del lienzo). */
const LAMPS: { x: number; y: number; r: number; core: boolean }[] = [
  { x: 58, y: 330, r: 92, core: true },
  { x: 665, y: 512, r: 92, core: true },
  { x: 745, y: 456, r: 92, core: true },
  { x: 500, y: 340, r: 62, core: false },
];

const FIREFLIES: [number, number][] = [
  [180, 320],
  [300, 420],
  [420, 200],
  [610, 250],
  [700, 380],
  [820, 300],
  [480, 470],
  [350, 560],
  [650, 540],
  [880, 560],
  [120, 520],
  [540, 130],
];

const MONSTER_AREA_ACCENT: Record<TaskArea, string> = {
  Trabajo: "#0ea5e9",
  Personal: "#10b981",
  Proyectos: "#8b5cf6",
};

const FOUNTAIN = { x: 500, y: 342 } as const;
const LAMP_HALO_ID = "plaza-lamp-halo";

/* ---------- Escena ---------- */

export function PlazaScene({
  agents,
  summaries,
  ambient,
  selectedId,
  matchIds,
  destination,
  onSelectAgent,
  onGroundClick,
  monsters,
  monsterAgents,
  selectedMonsterArea = null,
  onSelectMonster,
  compact = false,
  zoom = 1,
}: PlazaSceneProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  const monsterMap = useMemo(() => {
    const map = new Map<TaskArea, TaskMonster>();
    for (const monster of monsters ?? []) map.set(monster.area, monster);
    return map;
  }, [monsters]);

  const visuals = useMemo(() => {
    const map = new Map<string, AvatarVisual>();
    for (const [id, summary] of summaries) {
      const contact = summary.contact;
      const raw = contact.avatar?.trim() ?? "";
      const src = resolveAvatarSrc(contact.avatar);
      const nickname = contact.nickname?.trim();
      const first = contact.name.trim().split(/\s+/)[0] ?? contact.name;
      map.set(id, {
        src,
        emoji: !src && raw ? raw : null,
        initials: initials(contact.name),
        label: truncate(nickname || first, 13),
      });
    }
    return map;
  }, [summaries]);

  const selectedAgent = selectedId
    ? (agents.find((agent) => agent.id === selectedId) ?? null)
    : null;
  const selectedSummary = selectedId ? summaries.get(selectedId) : undefined;

  const relatedPaths: { id: string; d: string }[] = [];
  if (selectedAgent && selectedSummary) {
    for (const relId of selectedSummary.relatedIds) {
      const rel = agents.find((agent) => agent.id === relId);
      if (!rel) continue;
      const mx = (selectedAgent.x + rel.x) / 2;
      const my = (selectedAgent.y + rel.y) / 2;
      const dx = rel.x - selectedAgent.x;
      const dy = rel.y - selectedAgent.y;
      const len = Math.hypot(dx, dy) || 1;
      const cx = mx - (dy / len) * 34;
      const cy = my + (dx / len) * 34;
      relatedPaths.push({
        id: relId,
        d: `M ${selectedAgent.x} ${selectedAgent.y} Q ${cx} ${cy} ${rel.x} ${rel.y}`,
      });
    }
  }

  function handleGroundClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (!selectedId) return;
    const element = stageRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * PLAZA_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * PLAZA_HEIGHT;
    onGroundClick(x, y);
  }

  const night = ambient === "night";
  const clampedZoom = Math.min(1.6, Math.max(0.75, zoom));

  return (
    <div
      className={cx(
        "relative mx-auto w-full min-w-0 max-w-[1000px]",
        !compact && "overflow-auto overscroll-contain rounded-[26px]"
      )}
      style={
        !compact && clampedZoom > 1 ? { maxHeight: "78vh" } : undefined
      }
    >
      <div
        className="relative mx-auto"
        style={
          compact
            ? undefined
            : {
                width: `${clampedZoom * 100}%`,
                aspectRatio: `${PLAZA_WIDTH} / ${PLAZA_HEIGHT}`,
              }
        }
      >
    <div
      ref={stageRef}
      className="isolate relative z-0 aspect-[1000/680] w-full max-w-[1000px] select-none overflow-hidden rounded-[26px] border border-[#d9c6a6]/70 bg-[#e7e2d3] shadow-[0_2px_4px_rgba(68,44,20,0.08),0_18px_40px_-24px_rgba(68,44,20,0.45)] dark:border-white/[0.08] dark:shadow-none"
      style={
        compact
          ? undefined
          : {
              position: "absolute",
              left: "50%",
              top: "50%",
              width: `${100 / clampedZoom}%`,
              transform: `translate(-50%, -50%) scale(${clampedZoom})`,
              transformOrigin: "center center",
              transition: reducedMotion
                ? undefined
                : "transform 180ms cubic-bezier(0.22,1,0.36,1), width 180ms cubic-bezier(0.22,1,0.36,1)",
            }
      }
    >
      {/* Ilustración base de la plaza */}
      <img
        src={PLAZA_BG}
        alt=""
        draggable={false}
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover transition-[filter] duration-500"
        style={{ filter: AMBIENT_FILTER[ambient] }}
      />

      {/* Tinte de ambiente y viñeta suave */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{ backgroundImage: AMBIENT_TINT[ambient] }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 rounded-[26px] shadow-[inset_0_0_70px_rgba(58,40,20,0.18)]"
        aria-hidden="true"
      />

      {/* Capa dinámica: faroles, luciérnagas, ondas, relaciones y destino */}
      <svg
        viewBox={`0 0 ${PLAZA_WIDTH} ${PLAZA_HEIGHT}`}
        className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={LAMP_HALO_ID}>
            <stop offset="0%" stopColor="#ffeab5" stopOpacity="0.9" />
            <stop offset="45%" stopColor="#ffd489" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#ffbe63" stopOpacity="0" />
          </radialGradient>
        </defs>

        {ambient !== "day" &&
          LAMPS.map((lamp, index) => (
            <g
              key={`lamp-${index}`}
              opacity={lamp.core ? (night ? 0.85 : 0.45) : night ? 0.5 : 0.3}
            >
              <circle
                cx={lamp.x}
                cy={lamp.y}
                r={lamp.core ? (night ? lamp.r : lamp.r - 16) : lamp.r}
                fill={`url(#${LAMP_HALO_ID})`}
              />
              {lamp.core && (
                <circle cx={lamp.x} cy={lamp.y} r="3" fill="#fff4ce" opacity="0.9" />
              )}
            </g>
          ))}

        {night &&
          FIREFLIES.map(([x, y], index) => (
            <circle
              key={`fly-${index}`}
              cx={x}
              cy={y}
              r={2.2}
              fill="#ffe9a8"
              opacity="0.9"
            >
              <animate
                attributeName="opacity"
                values="0;0.95;0"
                dur={`${3.4 + (index % 4) * 0.6}s`}
                begin={`${index * 0.45}s`}
                repeatCount="indefinite"
              />
              <animate
                attributeName="cy"
                values={`${y};${y - 14};${y}`}
                dur={`${5.5 + (index % 5) * 0.7}s`}
                begin={`${index * 0.3}s`}
                repeatCount="indefinite"
              />
            </circle>
          ))}

        {/* Ondas suaves en el agua de la fuente central */}
        <g>
          {[0, 1.5, 3].map((begin, index) => (
            <circle
              key={`ripple-${index}`}
              cx={FOUNTAIN.x}
              cy={FOUNTAIN.y}
              r="16"
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.2"
              opacity="0.62"
            >
              <animate
                attributeName="r"
                values="10;36"
                dur="4.2s"
                begin={`${begin}s`}
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                values="0.55;0"
                dur="4.2s"
                begin={`${begin}s`}
                repeatCount="indefinite"
              />
            </circle>
          ))}
          <circle cx={FOUNTAIN.x} cy={FOUNTAIN.y - 4} r="2" fill="#ffffff" opacity="0.7">
            <animate
              attributeName="opacity"
              values="0.2;0.8;0.2"
              dur="3.2s"
              repeatCount="indefinite"
            />
          </circle>
        </g>

        {relatedPaths.map((path) => (
          <g key={path.id}>
            <path
              d={path.d}
              fill="none"
              stroke="#fff3d6"
              strokeWidth="6"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d={path.d}
              fill="none"
              stroke="#e0902f"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray="1 9"
              opacity="0.95"
            >
              <animate
                attributeName="stroke-dashoffset"
                values="0;-40"
                dur="2.4s"
                repeatCount="indefinite"
              />
            </path>
          </g>
        ))}

        {destination && (
          <g
            transform={`translate(${destination.x} ${destination.y})`}
            key={destination.key}
          >
            <circle r="9" fill="none" stroke="#fffaf0" strokeWidth="7" opacity="0.7" />
            <circle r="9" fill="none" stroke="#e0902f" strokeWidth="2.4">
              <animate
                attributeName="r"
                values="6;26"
                dur="1.4s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                values="0.9;0"
                dur="1.4s"
                repeatCount="indefinite"
              />
            </circle>
            <circle r="5" fill="#fffaf0" opacity="0.8" />
            <circle r="3.6" fill="#e0902f" opacity="0.95" />
          </g>
        )}
      </svg>

      {/* Zona clicable del suelo (por debajo de los avatares) */}
      <div
        className={cx(
          "absolute inset-0 z-[2]",
          selectedId ? "cursor-crosshair" : "cursor-default"
        )}
        onClick={handleGroundClick}
        aria-hidden="true"
      />

      {/* Carteles de zona */}
      {ZONE_PILLS.map(({ circle, short, position }) => {
        const zone = PLAZA_ZONES[circle];
        return (
          <div
            key={circle}
            className={cx(
              "pointer-events-none absolute z-[35] flex items-center gap-1 rounded-full px-2 py-[3px] text-[8.5px] font-semibold shadow-sm backdrop-blur-sm sm:text-[10px]",
              night
                ? "bg-[#0f1a26]/80 text-stone-100 ring-1 ring-inset ring-white/10"
                : "bg-white/90 text-stone-800 ring-1 ring-inset ring-stone-900/[0.06]",
              position
            )}
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: zone.accent }}
            />
            <span className="whitespace-nowrap">
              {short} · {zone.subtitle}
            </span>
          </div>
        );
      })}

      {/* Contactos */}
      <div className="pointer-events-none absolute inset-0 z-[3]">
        {agents.map((agent) => {
          const summary = summaries.get(agent.id);
          const contact = summary?.contact;
          const visual = visuals.get(agent.id);
          if (!contact || !visual) return null;

          const dimmed = !matchIds.has(agent.id);
          const selected = selectedId === agent.id;
          const celebrate = agent.state === "celebrating";
          const bounce =
            Math.abs(Math.sin(agent.bouncePhase)) * (celebrate ? 9 : 4);
          // El perfil dueño no necesita que le recuerdes hablar consigo mismo.
          const signal =
            contact.is_me && summary?.primarySignal?.kind === "followup"
              ? null
              : (summary?.primarySignal ?? null);
          const emoji =
            agent.state === "chatting" || celebrate
              ? agent.chatEmoji
              : (signal?.emoji ?? null);
          const festive = Boolean(summary?.primarySignal?.isToday);
          const [gradA, gradB] = CIRCLE_GRADIENT[agent.circle];
          const accent = PLAZA_ZONES[agent.circle].accent;

          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => onSelectAgent(agent.id)}
              aria-pressed={selected}
              aria-label={ariaLabelFor(contact, summary)}
              title={contact.nickname || contact.name}
              className={cx(
                "group pointer-events-auto absolute flex w-12 -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-2xl transition-opacity duration-300 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:w-16",
                dimmed ? "opacity-[0.24]" : "opacity-100"
              )}
              style={{
                left: `${(agent.x / PLAZA_WIDTH) * 100}%`,
                top: `${(agent.y / PLAZA_HEIGHT) * 100}%`,
                zIndex: 10 + Math.round((agent.y / PLAZA_HEIGHT) * 20),
              }}
            >
              <span
                className="relative block"
                style={{
                  transform: `translateY(${-bounce}px)`,
                  transition: "transform 70ms linear",
                }}
              >
                <span
                  className={cx(
                    "absolute -inset-1.5 rounded-full transition",
                    selected
                      ? "border-2 border-amber-300/95 shadow-[0_0_20px_rgba(251,191,36,0.6)]"
                      : "border-2 border-[#fffaf0]/70 group-hover:border-[#fffaf0]"
                  )}
                  aria-hidden="true"
                />
                <span
                  className="relative grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-[#fffaf0] sm:h-10 sm:w-10"
                  style={{
                    boxShadow: `0 0 0 2.5px ${contact.is_me ? "#6366f1" : accent}, 0 4px 10px rgba(35,24,12,0.28)`,
                  }}
                >
                  {visual.src ? (
                    <img
                      src={visual.src}
                      alt=""
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  ) : visual.emoji ? (
                    <span className="text-[15px] leading-none sm:text-[19px]">
                      {visual.emoji}
                    </span>
                  ) : (
                    <span
                      className="grid h-full w-full place-items-center text-[11px] font-bold text-white sm:text-[13px]"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${gradA}, ${gradB})`,
                      }}
                    >
                      {visual.initials}
                    </span>
                  )}
                </span>

                {emoji && (
                  <span
                    className={cx(
                      "absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-white text-[8px] leading-none shadow sm:-right-1.5 sm:-top-1.5 sm:h-[19px] sm:w-[19px] sm:text-[10px] dark:bg-[#2A2723]",
                      festive
                        ? "ring-2 ring-amber-300 dark:ring-amber-300/80"
                        : "ring-1 ring-black/[0.06] dark:ring-white/[0.12]"
                    )}
                    aria-hidden="true"
                  >
                    {emoji}
                  </span>
                )}
                {festive && (
                  <span
                    className="absolute -left-1.5 top-4 h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]"
                    aria-hidden="true"
                  >
                    <span className="absolute inset-0 animate-ping rounded-full bg-amber-300/70" />
                  </span>
                )}
              </span>

              <span
                className="mt-[3px] flex max-w-[74px] items-center gap-1 rounded-full bg-[#fffaf0]/95 px-1.5 py-[1px] text-[8px] font-semibold leading-tight text-stone-700 shadow-sm ring-1 ring-black/[0.05] sm:max-w-[92px] sm:text-[9.5px] dark:bg-[#211F1C]/92 dark:text-stone-100 dark:ring-white/[0.08]"
                aria-hidden="true"
              >
                <span
                  className="h-1 w-1 shrink-0 rounded-full"
                  style={{ backgroundColor: accent }}
                />
                <span className="truncate">{visual.label}</span>
                {contact.is_me && (
                  <span className="shrink-0 rounded-full bg-indigo-600 px-1 text-[7px] font-bold uppercase leading-[1.35] tracking-wide text-white sm:text-[8px]">
                    Tú
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Monstruos Clay de Tareas: rondan si hay pendientes, duermen si no */}
      {monsterAgents && monsterAgents.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-[4]">
          {monsterAgents.map((agent) => {
            const monster = monsterMap.get(agent.area);
            if (!monster) return null;
            const selected = selectedMonsterArea === agent.area;
            const calm = agent.mood === "calm";
            const accent = MONSTER_AREA_ACCENT[agent.area];
            const moodMeta = MONSTER_MOOD_META[agent.mood];
            const bounce =
              Math.abs(Math.sin(agent.bobPhase)) * (calm ? 1.4 : 5);
            const src = renderClayMonsterDataUri(monster.avatar_recipe, {
              animated: !reducedMotion && !calm,
              speed: agent.mood === "rowdy" ? 1.3 : 1,
            });
            const areaLabel = `${agent.area}`;
            const openLabel =
              agent.openCount === 0
                ? "sin tareas abiertas"
                : agent.openCount === 1
                  ? "1 tarea abierta"
                  : `${agent.openCount} tareas abiertas`;

            return (
              <button
                key={agent.area}
                type="button"
                onClick={() => onSelectMonster?.(agent.area)}
                aria-pressed={selected}
                aria-label={`Monstruo ${monster.name}, ${areaLabel}, ${moodMeta.label}, ${openLabel}`}
                title={`${monster.name} · ${areaLabel} · ${moodMeta.label}`}
                disabled={!onSelectMonster}
                className={cx(
                  "group pointer-events-auto absolute flex w-[42px] -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-2xl outline-none transition-opacity duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:w-[64px]",
                  onSelectMonster ? "cursor-pointer" : "cursor-default"
                )}
                style={{
                  left: `${(agent.x / PLAZA_WIDTH) * 100}%`,
                  top: `${(agent.y / PLAZA_HEIGHT) * 100}%`,
                  zIndex: 10 + Math.round((agent.y / PLAZA_HEIGHT) * 20),
                }}
              >
                <span
                  className="relative block"
                  style={{
                    transform: `translateY(${-bounce}px)`,
                    transition: "transform 90ms linear",
                  }}
                >
                  <span
                    className={cx(
                      "absolute -inset-2 rounded-full transition",
                      selected
                        ? "border-2 border-amber-300/95 shadow-[0_0_22px_rgba(251,191,36,0.55)]"
                        : "border-2 border-transparent group-hover:border-[#fffaf0]/80"
                    )}
                    aria-hidden="true"
                  />

                  <img
                    src={src}
                    alt=""
                    draggable={false}
                    className={cx(
                      "relative h-8 w-8 object-contain drop-shadow-[0_3px_5px_rgba(35,24,12,0.3)] transition-transform duration-300 group-hover:scale-105 sm:h-[52px] sm:w-[52px]",
                      calm && "opacity-95",
                      night && "brightness-[0.85] saturate-[0.9]"
                    )}
                  />

                  {calm ? (
                    <span
                      className="absolute -right-1.5 -top-2.5 select-none font-black leading-none tracking-tighter text-indigo-500/95 [text-shadow:0_1px_0_rgba(255,255,255,0.85)] dark:text-indigo-300/95 dark:[text-shadow:0_1px_2px_rgba(0,0,0,0.65)]"
                      aria-hidden="true"
                    >
                      <span className="text-[10px] sm:text-[12px]">z</span>
                      <span className="text-[8px] sm:text-[9px]">z</span>
                      <span className="text-[6px] sm:text-[7px]">z</span>
                    </span>
                  ) : (
                    !compact && (
                      <span
                        className={cx(
                          "absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[8.5px] font-bold leading-none text-white shadow-sm ring-2 ring-[#fffaf0] sm:h-[17px] sm:min-w-[17px] sm:text-[9.5px] dark:ring-[#211F1C]",
                          agent.mood === "rowdy" ? "bg-rose-500" : "bg-amber-500"
                        )}
                        aria-hidden="true"
                      >
                        {agent.openCount}
                      </span>
                    )
                  )}
                </span>

                <span
                  className={cx(
                    "mt-[2px] max-w-[58px] items-center gap-1 rounded-full bg-[#fffaf0]/95 px-1 py-[1px] text-[7px] font-bold leading-tight text-stone-700 shadow-sm ring-1 ring-black/[0.05] sm:flex sm:max-w-[92px] sm:px-1.5 sm:text-[9.5px] dark:bg-[#211F1C]/92 dark:text-stone-100 dark:ring-white/[0.08]",
                    selected ? "flex" : "hidden"
                  )}
                  aria-hidden="true"
                >
                  <span
                    className="h-1 w-1 shrink-0 rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                  <span className="truncate">{monster.name}</span>
                </span>

                {!compact &&
                  agent.openCount > 0 &&
                  agent.topTaskTitle && (
                    <span
                      className={cx(
                        "pointer-events-none absolute left-1/2 top-full mt-0.5 w-max max-w-[148px] -translate-x-1/2 rounded-xl bg-white/96 px-2 py-1 text-left text-[9px] font-medium leading-tight text-stone-700 shadow-md ring-1 ring-black/[0.06] transition dark:bg-[#211F1C]/96 dark:text-stone-100 dark:ring-white/[0.1]",
                        selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                      )}
                      aria-hidden="true"
                    >
                      <span className="line-clamp-2 break-words">
                        {agent.topTaskTitle}
                      </span>
                    </span>
                  )}
              </button>
            );
          })}
        </div>
      )}
    </div>
      </div>
    </div>
  );
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function ariaLabelFor(
  contact: Contact,
  summary: PlazaContactSummary | undefined
): string {
  const parts = [contact.name, contact.circle];
  if (contact.is_me) parts.push("Tu perfil");
  const signal = summary?.primarySignal;
  if (signal) parts.push(signal.label);
  return parts.join(", ");
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handle = () => setReduced(media.matches);
    handle();
    media.addEventListener("change", handle);
    return () => media.removeEventListener("change", handle);
  }, []);

  return reduced;
}
