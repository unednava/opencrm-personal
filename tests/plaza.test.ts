import { describe, expect, it } from "vitest";
import type {
  Contact,
  DashboardData,
  Debt,
  GraphData,
  Task,
} from "../src/shared/types";
import { parseHash, routeToHash } from "../src/client/lib/routes";
import {
  FOUNTAIN_RADIUS,
  PLAZA_CENTER,
  PLAZA_HEIGHT,
  PLAZA_MONSTER_SLEEP_SPOTS,
  PLAZA_WIDTH,
  PLAZA_ZONES,
  applyTagGathering,
  buildRelationshipMap,
  clampToWalkablePlaza,
  commandAgentToPoint,
  computePlazaSummaries,
  createInitialAgents,
  initPlazaMonsters,
  resolveAmbientMode,
  selectPlazaVisitors,
  stepPlazaMonsters,
  stepPlazaSimulation,
  triggerCelebration,
  type PlazaAgent,
} from "../src/client/lib/plazaEngine";

function makeContact(
  id: string,
  name: string,
  circle: Contact["circle"] = "Amigos"
): Contact {
  return {
    id,
    name,
    nickname: null,
    avatar: null,
    circle,
    birthday: null,
    phone: null,
    email: null,
    city: null,
    how_we_met: null,
    ideal_contact_frequency_days: 30,
    last_contact_at: null,
    notes: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  };
}

describe("Plaza CRM — Rutas (#/plaza)", () => {
  it("parsea #/plaza y serializa { name: 'plaza' }", () => {
    expect(parseHash("#/plaza")).toEqual({ name: "plaza" });
    expect(parseHash("plaza")).toEqual({ name: "plaza" });
    expect(routeToHash({ name: "plaza" })).toBe("#/plaza");
  });
});

describe("Plaza CRM — Motor (plazaEngine.ts)", () => {
  it("resolveAmbientMode resuelve auto según la hora y respeta modos manuales", () => {
    expect(resolveAmbientMode("auto", 10)).toBe("day");
    expect(resolveAmbientMode("auto", 18)).toBe("sunset");
    expect(resolveAmbientMode("auto", 22)).toBe("night");
    expect(resolveAmbientMode("auto", 3)).toBe("night");

    expect(resolveAmbientMode("day", 23)).toBe("day");
    expect(resolveAmbientMode("sunset", 10)).toBe("sunset");
    expect(resolveAmbientMode("night", 12)).toBe("night");
  });

  it("clampToWalkablePlaza respeta márgenes y expulsa puntos dentro de la fuente central", () => {
    const topLeft = clampToWalkablePlaza(-50, -20);
    expect(topLeft.x).toBeGreaterThanOrEqual(56);
    expect(topLeft.y).toBeGreaterThanOrEqual(58);

    const bottomRight = clampToWalkablePlaza(
      PLAZA_WIDTH + 100,
      PLAZA_HEIGHT + 100
    );
    expect(bottomRight.x).toBeLessThanOrEqual(PLAZA_WIDTH - 56);
    expect(bottomRight.y).toBeLessThanOrEqual(PLAZA_HEIGHT - 58);

    const insideFountain = clampToWalkablePlaza(
      PLAZA_CENTER.x + 10,
      PLAZA_CENTER.y + 5
    );
    const dist = Math.hypot(
      insideFountain.x - PLAZA_CENTER.x,
      insideFountain.y - PLAZA_CENTER.y
    );
    expect(dist).toBeGreaterThanOrEqual(FOUNTAIN_RADIUS + 26 - 0.001);

    const exactCenter = clampToWalkablePlaza(PLAZA_CENTER.x, PLAZA_CENTER.y);
    const centerDist = Math.hypot(
      exactCenter.x - PLAZA_CENTER.x,
      exactCenter.y - PLAZA_CENTER.y
    );
    expect(centerDist).toBeGreaterThanOrEqual(FOUNTAIN_RADIUS + 26 - 0.001);
  });

  it("computePlazaSummaries prioriza señales (birthday > followup > task > debt), calcula hasPending y relatedIds", () => {
    const c1 = makeContact("c1", "Elena", "Familia");
    const c2 = makeContact("c2", "Carlos", "Amigos");
    const c3 = makeContact("c3", "Sofía", "Trabajo");
    const c4 = makeContact("c4", "Mateo", "Conocidos");
    const c5 = makeContact("c5", "Lucía", "Amigos");

    const dashboard: DashboardData = {
      today: "2026-12-13",
      stats: {
        total_contacts: 5,
        by_circle: { Familia: 1, Amigos: 2, Trabajo: 1, Conocidos: 1 },
        overdue_count: 2,
        upcoming_birthdays_count: 1,
        open_tasks_count: 1,
        active_subscriptions_count: 0,
        open_debts_count: 1,
      },
      upcoming_birthdays: [
        {
          id: "c1",
          name: "Elena",
          nickname: null,
          avatar: null,
          circle: "Familia",
          birthday: "1992-12-13",
          days_until: 0,
          next_birthday: "2026-12-13",
        },
      ],
      follow_up_alerts: [
        {
          id: "c1",
          name: "Elena",
          nickname: null,
          avatar: null,
          circle: "Familia",
          ideal_contact_frequency_days: 15,
          last_contact_at: "2026-11-01",
          days_since_contact: 42,
          days_overdue: 27,
        },
        {
          id: "c2",
          name: "Carlos",
          nickname: null,
          avatar: null,
          circle: "Amigos",
          ideal_contact_frequency_days: 15,
          last_contact_at: "2026-11-20",
          days_since_contact: 23,
          days_overdue: 8,
        },
        {
          id: "c4",
          name: "Mateo",
          nickname: null,
          avatar: null,
          circle: "Conocidos",
          ideal_contact_frequency_days: 30,
          last_contact_at: "2026-10-01",
          days_since_contact: 73,
          days_overdue: 43,
        },
      ],
      pending_topics: [],
      due_tasks: [],
      upcoming_subscriptions: [],
      open_debts: [],
    };

    const tasks: Task[] = [
      {
        id: "t1",
        title: "Enviar propuesta",
        description: null,
        status: "todo",
        area: "Trabajo",
        priority: "high",
        due_date: null,
        contact_id: "c3",
        position: 0,
        created_at: "",
        updated_at: "",
      },
    ];

    const debts: Debt[] = [
      {
        id: "d1",
        contact_id: "c4",
        direction: "owed_to_me",
        amount: 25,
        currency: "USD",
        concept: "Café",
        date: "2026-12-10",
        due_date: null,
        status: "open",
        settled_at: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "d2",
        contact_id: "c5",
        direction: "owed_by_me",
        amount: 10,
        currency: "USD",
        concept: "Taxi",
        date: "2026-12-10",
        due_date: null,
        status: "open",
        settled_at: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
    ];

    const graph: GraphData = {
      nodes: [],
      edges: [
        {
          id: "e1",
          source: "c1",
          target: "c2",
          relation_type: "Amigos",
          notes: null,
        },
      ],
    };

    const relationMap = buildRelationshipMap(graph);
    const summaries = computePlazaSummaries({
      contacts: [c1, c2, c3, c4, c5],
      dashboard,
      tasks,
      debts,
      relationMap,
    });

    const s1 = summaries.get("c1")!;
    expect(s1.primarySignal?.kind).toBe("birthday");
    expect(s1.primarySignal?.emoji).toBe("🎂");
    expect(s1.primarySignal?.isToday).toBe(true);
    expect(s1.signals.map((s) => s.kind)).toEqual(["birthday", "followup"]);
    expect(s1.hasPending).toBe(true);
    expect(s1.relatedIds).toEqual(["c2"]);

    const s2 = summaries.get("c2")!;
    expect(s2.primarySignal?.kind).toBe("followup");
    expect(s2.primarySignal?.emoji).toBe("👋");
    expect(s2.relatedIds).toEqual(["c1"]);

    const s3 = summaries.get("c3")!;
    expect(s3.primarySignal?.kind).toBe("task");
    expect(s3.primarySignal?.emoji).toBe("📋");

    const s4 = summaries.get("c4")!;
    expect(s4.primarySignal?.kind).toBe("followup");
    expect(s4.primarySignal?.emoji).toBe("💤");
    expect(s4.signals.map((s) => s.kind)).toEqual(["followup", "debt"]);

    const s5 = summaries.get("c5")!;
    expect(s5.primarySignal?.kind).toBe("debt");
    expect(s5.primarySignal?.emoji).toBe("💸");
    expect(s5.hasPending).toBe(true);
  });

  it("commandAgentToPoint mueve solo al avatar seleccionado respetando bordes y fuente", () => {
    const contacts = [
      makeContact("c1", "Elena", "Familia"),
      makeContact("c2", "Carlos", "Amigos"),
    ];
    const initial = createInitialAgents(contacts);
    const otherBefore = initial.find((a) => a.id === "c2")!;

    const updated = commandAgentToPoint(
      initial,
      "c1",
      PLAZA_CENTER.x,
      PLAZA_CENTER.y
    );
    const moved = updated.find((a) => a.id === "c1")!;
    const otherAfter = updated.find((a) => a.id === "c2")!;

    expect(moved.manualTarget).toBe(true);
    expect(moved.state).toBe("walking");
    const dist = Math.hypot(
      moved.targetX - PLAZA_CENTER.x,
      moved.targetY - PLAZA_CENTER.y
    );
    expect(dist).toBeGreaterThanOrEqual(FOUNTAIN_RADIUS + 26 - 0.001);
    expect(otherAfter).toEqual(otherBefore);
  });

  it("triggerCelebration activa celebrating con ✨ y vuelve a idle tras >2.6s de simulación", () => {
    const initial = createInitialAgents([makeContact("c1", "Elena")]);
    const celebrating = triggerCelebration(initial, "c1");
    expect(celebrating[0]?.state).toBe("celebrating");
    expect(celebrating[0]?.chatEmoji).toBe("✨");

    let agents = celebrating;
    const emptyMap = new Map<string, Set<string>>();
    const names = new Map([["c1", "Elena"]]);
    // Avanzar 2.8s en pasos de 0.08s (35 pasos = 2.8s > 2.6s)
    for (let i = 0; i < 35; i += 1) {
      agents = stepPlazaSimulation({
        agents,
        dt: 0.08,
        relationMap: emptyMap,
        contactNames: names,
        rand: () => 0.5,
      }).agents;
    }

    expect(agents[0]?.state).toBe("idle");
    expect(agents[0]?.chatEmoji).toBeNull();
  });

  it("applyTagGathering agrupa contactos con la etiqueta alrededor de la fuente y aleja a los demás a sus zonas", () => {
    const contacts = [
      makeContact("c1", "Elena", "Familia"),
      makeContact("c2", "Carlos", "Amigos"),
      makeContact("c3", "Sofía", "Trabajo"),
    ];
    const initial = createInitialAgents(contacts);
    const gathered = applyTagGathering(initial, new Set(["c1", "c2"]));

    const a1 = gathered.find((a) => a.id === "c1")!;
    const a2 = gathered.find((a) => a.id === "c2")!;
    const a3 = gathered.find((a) => a.id === "c3")!;

    const d1 = Math.hypot(
      a1.targetX - PLAZA_CENTER.x,
      a1.targetY - PLAZA_CENTER.y
    );
    const d2 = Math.hypot(
      a2.targetX - PLAZA_CENTER.x,
      a2.targetY - PLAZA_CENTER.y
    );
    expect(d1).toBeGreaterThanOrEqual(FOUNTAIN_RADIUS + 26 - 0.001);
    expect(d1).toBeLessThanOrEqual(FOUNTAIN_RADIUS + 70);
    expect(d2).toBeGreaterThanOrEqual(FOUNTAIN_RADIUS + 26 - 0.001);
    expect(d2).toBeLessThanOrEqual(FOUNTAIN_RADIUS + 70);

    const workZone = PLAZA_ZONES.Trabajo;
    const d3ToWork = Math.hypot(
      a3.targetX - workZone.x,
      a3.targetY - workZone.y
    );
    expect(d3ToWork).toBeLessThanOrEqual(workZone.radius + 1);
  });

  it("stepPlazaSimulation avanza el movimiento y dispara charlas espontáneas devolviendo newActivity", () => {
    const agents: PlazaAgent[] = [
      {
        id: "c1",
        circle: "Amigos",
        x: 750,
        y: 185,
        targetX: 820,
        targetY: 185,
        state: "walking",
        stateTimer: 5,
        bouncePhase: 0,
        facing: 1,
        chatEmoji: null,
        chatPartnerId: null,
        celebrateTimer: 0,
        manualTarget: false,
        speed: 40,
      },
      {
        id: "c2",
        circle: "Amigos",
        x: 795,
        y: 185,
        targetX: 795,
        targetY: 185,
        state: "idle",
        stateTimer: 5,
        bouncePhase: 0,
        facing: -1,
        chatEmoji: null,
        chatPartnerId: null,
        celebrateTimer: 0,
        manualTarget: false,
        speed: 40,
      },
    ];

    const relationMap = new Map<string, Set<string>>([
      ["c1", new Set(["c2"])],
      ["c2", new Set(["c1"])],
    ]);
    const contactNames = new Map([
      ["c1", "Elena"],
      ["c2", "Carlos"],
    ]);

    const res = stepPlazaSimulation({
      agents,
      dt: 0.05,
      relationMap,
      contactNames,
      rand: () => 0.01,
    });

    const a1 = res.agents.find((a) => a.id === "c1")!;
    const a2 = res.agents.find((a) => a.id === "c2")!;

    expect(a1.x).toBeGreaterThan(750);
    expect(a1.state).toBe("chatting");
    expect(a2.state).toBe("chatting");
    expect(a1.chatPartnerId).toBe("c2");
    expect(a2.chatPartnerId).toBe("c1");
    expect(res.newActivity).not.toBeNull();
    expect(res.newActivity?.text).toContain("Elena y Carlos charlan");
  });

  it("roams assigned contact when task has contact_id and cycles patrol -> returning -> resting -> patrol", () => {
    const tasks: Task[] = [
      {
        id: "t-assigned",
        title: "Revisar proyecto con Ana",
        description: null,
        status: "todo",
        area: "Trabajo",
        priority: "media",
        due_date: "2099-01-01",
        contact_id: "c-ana",
        position: 0,
        created_at: "",
        updated_at: "",
      },
    ];

    const contactPositions = new Map([
      ["c-ana", { x: 240, y: 200 }],
      ["me", { x: 760, y: 500 }],
    ]);

    let monsters = initPlazaMonsters(tasks);
    const workInit = monsters.find((m) => m.area === "Trabajo")!;
    expect(workInit.phase).toBe("patrol");
    expect(workInit.targetContactId).toBe("c-ana");

    // Personal has 0 open tasks -> sleeping at its corner
    const personalInit = monsters.find((m) => m.area === "Personal")!;
    expect(personalInit.phase).toBe("sleeping");
    expect(personalInit.x).toBe(PLAZA_MONSTER_SLEEP_SPOTS.Personal.x);

    // Step forward so Trabajo orbits near c-ana (not me)
    for (let i = 0; i < 60; i += 1) {
      monsters = stepPlazaMonsters(monsters, tasks, { x: 760, y: 500 }, 0.1, contactPositions);
    }
    const workPatrol = monsters.find((m) => m.area === "Trabajo")!;
    const distToAna = Math.hypot(workPatrol.x - 240, workPatrol.y - 200);
    const distToMe = Math.hypot(workPatrol.x - 760, workPatrol.y - 500);
    expect(distToAna).toBeLessThan(distToMe);

    // Advance past patrol timer -> returning -> resting -> back to patrol
    let sawReturning = false;
    let sawResting = false;
    let sawPatrolAgain = false;
    for (let i = 0; i < 320; i += 1) {
      monsters = stepPlazaMonsters(monsters, tasks, { x: 760, y: 500 }, 0.1, contactPositions);
      const w = monsters.find((m) => m.area === "Trabajo")!;
      if (w.phase === "returning") sawReturning = true;
      if (sawReturning && w.phase === "resting") sawResting = true;
      if (sawResting && w.phase === "patrol") {
        sawPatrolAgain = true;
        break;
      }
    }
    expect(sawReturning).toBe(true);
    expect(sawResting).toBe(true);
    expect(sawPatrolAgain).toBe(true);
  });

  it("selectPlazaVisitors prioriza Mi perfil, anclados y pendientes, respeta aforo y rota visitantes", () => {
    const me: Contact = { ...makeContact("me", "Yo", "Familia"), is_me: true };
    const bday = makeContact("bday", "Cumpleañera", "Amigos");
    const overdue = makeContact("overdue", "Atrasado", "Trabajo");
    const summoned = makeContact("summoned", "Buscado", "Conocidos");
    const others = Array.from({ length: 30 }, (_, i) =>
      makeContact(`c-${i}`, `Persona ${i}`, i % 2 === 0 ? "Amigos" : "Conocidos")
    );
    const allContacts = [me, bday, overdue, summoned, ...others];

    const dashboard: DashboardData = {
      today: "2026-12-13",
      stats: {
        total_contacts: allContacts.length,
        by_circle: { Familia: 1, Amigos: 16, Trabajo: 1, Conocidos: 16 },
        overdue_count: 1,
        upcoming_birthdays_count: 1,
        open_tasks_count: 0,
        active_subscriptions_count: 0,
        open_debts_count: 0,
      },
      upcoming_birthdays: [
        {
          id: "bday",
          name: "Cumpleañera",
          nickname: null,
          avatar: null,
          circle: "Amigos",
          birthday: "1995-12-13",
          days_until: 0,
          next_birthday: "2026-12-13",
        },
      ],
      follow_up_alerts: [
        {
          id: "overdue",
          name: "Atrasado",
          nickname: null,
          avatar: null,
          circle: "Trabajo",
          ideal_contact_frequency_days: 15,
          last_contact_at: "2026-10-01",
          days_since_contact: 73,
          days_overdue: 58,
        },
      ],
      pending_topics: [],
      due_tasks: [],
      upcoming_subscriptions: [],
      open_debts: [],
    };

    const summaries = computePlazaSummaries({
      contacts: allContacts,
      dashboard,
      tasks: [],
      debts: [],
      relationMap: new Map(),
    });

    const turn0 = selectPlazaVisitors({
      contacts: allContacts,
      summaries,
      capacity: 10,
      rotationSeed: 0,
      pinnedIds: new Set(["summoned"]),
    });

    expect(turn0.visibleContacts.length).toBe(10);
    expect(turn0.capacityLimited).toBe(true);
    expect(turn0.hiddenCount).toBe(allContacts.length - 10);

    const ids0 = new Set(turn0.visibleContacts.map((c) => c.id));
    expect(ids0.has("me")).toBe(true);
    expect(ids0.has("summoned")).toBe(true);
    expect(ids0.has("bday")).toBe(true);
    expect(ids0.has("overdue")).toBe(true);

    // Rotar visitantes cambia el grupo regular sin perder a los prioritarios
    const turn1 = selectPlazaVisitors({
      contacts: allContacts,
      summaries,
      capacity: 10,
      rotationSeed: 1,
      pinnedIds: new Set(["summoned"]),
    });
    const ids1 = new Set(turn1.visibleContacts.map((c) => c.id));
    expect(ids1.has("me")).toBe(true);
    expect(ids1.has("summoned")).toBe(true);
    expect(ids1.has("bday")).toBe(true);
    expect(ids1.has("overdue")).toBe(true);
    expect([...ids0].sort().join(",")).not.toBe([...ids1].sort().join(","));

    // showAll desactiva el límite
    const allShown = selectPlazaVisitors({
      contacts: allContacts,
      summaries,
      capacity: 10,
      showAll: true,
    });
    expect(allShown.visibleContacts.length).toBe(allContacts.length);
    expect(allShown.capacityLimited).toBe(false);
    expect(allShown.hiddenCount).toBe(0);
  });
});
