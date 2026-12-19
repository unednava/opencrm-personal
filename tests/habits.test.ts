import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index";
import type { Habit, HabitLog, HabitsTodaySummary } from "../src/shared/types";
import {
  buildLast28Days,
  buildLogMap,
  computeGardenStreak,
  computeHabitStreak,
  computeHabitWeekStats,
  formatWeekRangeLabel,
  getMondayOfWeek,
  getNextHabitLogValue,
  getPlantStage,
  getPulseMessage,
  getWeekDays,
} from "../src/client/lib/habits";

function createInMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  for (const file of [
    "migrations/0001_init.sql",
    "migrations/0002_tasks.sql",
    "migrations/0003_finance.sql",
    "migrations/0004_security.sql",
    "migrations/0005_finance_monthly_goals.sql",
    "migrations/0006_owner_profile.sql",
    "migrations/0007_interactions_chat.sql",
    "migrations/0008_task_monsters_subtasks.sql",
    "migrations/0009_gifts_store.sql",
    "migrations/0010_debts_partial_payments.sql",
    "migrations/0011_habits.sql",
  ]) {
    const migrationPath = resolve(process.cwd(), file);
    sqlite.exec(readFileSync(migrationPath, "utf8"));
  }

  function createStatement(
    sql: string,
    boundValues: SQLInputValue[] = []
  ): D1PreparedStatement {
    const stmt: D1PreparedStatement = {
      bind(...values: unknown[]) {
        const normalized = values.map((v) =>
          v === undefined ? null : (v as SQLInputValue)
        );
        return createStatement(sql, normalized);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const prepared = sqlite.prepare(sql);
        const row = prepared.get(...boundValues) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName !== undefined) {
          return (row[colName] as T) ?? null;
        }
        return row as T;
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const prepared = sqlite.prepare(sql);
        const results = prepared.all(...boundValues) as T[];
        return {
          results,
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: results.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
        };
      },
      async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const prepared = sqlite.prepare(sql);
        const info = prepared.run(...boundValues);
        const changes = Number(info.changes ?? 0);
        const lastRowId = Number(info.lastInsertRowid ?? 0);
        return {
          results: [],
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: changes,
            last_row_id: lastRowId,
            changed_db: changes > 0,
            changes,
          },
        };
      },
      async raw<T = unknown[]>(): Promise<T[]> {
        return [] as T[];
      },
    };
    return stmt;
  }

  return {
    prepare(query: string) {
      return createStatement(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = [];
      for (const s of statements) {
        results.push(await s.run<T>());
      }
      return results;
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    withSession() {
      return this;
    },
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
  } as unknown as D1Database;
}

async function req(
  db: D1Database,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return app.fetch(
    new Request(`http://localhost${path}`, { ...init, headers }),
    { DB: db }
  );
}

describe("API /api/habits (El Jardín de Hábitos)", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createInMemoryD1();
  });

  it("crea hábitos de los 3 tipos, registra/actualiza/borra logs y refleja habits_today en /api/me", async () => {
    const today = new Date().toISOString().slice(0, 10);

    // 1. Sí / No
    const r1 = await req(db, "/api/habits", {
      method: "POST",
      body: JSON.stringify({
        name: "Rutina de despertar",
        area: "Mañana",
        kind: "boolean",
        color: "emerald",
      }),
    });
    expect(r1.status).toBe(201);
    const hBool = ((await r1.json()) as { habit: Habit }).habit;
    expect(hBool.target_value).toBe(1);

    // 2. Contador
    const r2 = await req(db, "/api/habits", {
      method: "POST",
      body: JSON.stringify({
        name: "Practicar programación",
        area: "Aprendizaje",
        kind: "counter",
        target_value: 3,
        unit_label: "bloques",
        color: "violet",
      }),
    });
    expect(r2.status).toBe(201);
    const hCount = ((await r2.json()) as { habit: Habit }).habit;
    expect(hCount.target_value).toBe(3);

    // 3. Porcentaje
    const r3 = await req(db, "/api/habits", {
      method: "POST",
      body: JSON.stringify({
        name: "Practicar inglés",
        area: "Aprendizaje",
        kind: "percent",
        unit_label: "30 min",
        color: "sky",
      }),
    });
    expect(r3.status).toBe(201);
    const hPct = ((await r3.json()) as { habit: Habit }).habit;
    expect(hPct.target_value).toBe(100);

    // Marcar hBool hoy -> completed = true
    const l1 = await req(db, `/api/habits/${hBool.id}/logs/${today}`, {
      method: "PUT",
      body: JSON.stringify({ value: 1 }),
    });
    expect(l1.status).toBe(200);
    expect(((await l1.json()) as { log: HabitLog }).log.completed).toBe(true);

    // Avanzar hCount a 2/3 -> completed = false
    const l2 = await req(db, `/api/habits/${hCount.id}/logs/${today}`, {
      method: "PUT",
      body: JSON.stringify({ value: 2 }),
    });
    expect(l2.status).toBe(200);
    expect(((await l2.json()) as { log: HabitLog }).log.completed).toBe(false);

    // Avanzar hPct a 100% -> completed = true
    const l3 = await req(db, `/api/habits/${hPct.id}/logs/${today}`, {
      method: "PUT",
      body: JSON.stringify({ value: 100 }),
    });
    expect(l3.status).toBe(200);
    expect(((await l3.json()) as { log: HabitLog }).log.completed).toBe(true);

    // /api/me refleja 2 de 3 completados hoy
    const meRes = await req(db, "/api/me");
    expect(meRes.status).toBe(200);
    const meData = (await meRes.json()) as { habits_today: HabitsTodaySummary };
    expect(meData.habits_today).toEqual({ completed: 2, total: 3 });

    // Desmarcar hBool poniendo value=0 borra el log
    const clearRes = await req(db, `/api/habits/${hBool.id}/logs/${today}`, {
      method: "PUT",
      body: JSON.stringify({ value: 0 }),
    });
    expect(clearRes.status).toBe(200);
    const clearData = (await clearRes.json()) as { log: HabitLog | null };
    expect(clearData.log).toBeNull();

    // Listar hábitos y logs
    const listRes = await req(db, "/api/habits");
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as {
      habits: Habit[];
      logs: HabitLog[];
    };
    expect(listData.habits).toHaveLength(3);
    expect(listData.logs).toHaveLength(2);

    // Eliminar hábito borra en cascada
    const delRes = await req(db, `/api/habits/${hPct.id}`, { method: "DELETE" });
    expect(delRes.status).toBe(200);

    const afterDel = await req(db, "/api/habits");
    const afterData = (await afterDel.json()) as { habits: Habit[] };
    expect(afterData.habits).toHaveLength(2);
  });

  it("rechaza entradas inválidas con 400 y recursos inexistentes con 404", async () => {
    const badName = await req(db, "/api/habits", {
      method: "POST",
      body: JSON.stringify({ name: "  ", area: "Mañana", kind: "boolean" }),
    });
    expect(badName.status).toBe(400);

    const badArea = await req(db, "/api/habits", {
      method: "POST",
      body: JSON.stringify({ name: "Leer", area: "Tarde", kind: "boolean" }),
    });
    expect(badArea.status).toBe(400);

    const badKind = await req(db, "/api/habits", {
      method: "POST",
      body: JSON.stringify({ name: "Leer", area: "Noche", kind: "hours" }),
    });
    expect(badKind.status).toBe(400);

    const badDate = await req(db, "/api/habits/no-existe/logs/2026-99-99", {
      method: "PUT",
      body: JSON.stringify({ value: 1 }),
    });
    expect(badDate.status).toBe(400);

    const missingHabit = await req(db, "/api/habits/no-existe/logs/2026-12-14", {
      method: "PUT",
      body: JSON.stringify({ value: 1 }),
    });
    expect(missingHabit.status).toBe(404);
  });

  it("calcula etapas de planta, ciclos de clic, semanas, rachas y mapa de calor de 28 días", () => {
    expect(getPlantStage(0).emoji).toBe("🌰");
    expect(getPlantStage(1).emoji).toBe("🌰");
    expect(getPlantStage(2).emoji).toBe("🌱");
    expect(getPlantStage(3).emoji).toBe("🌱");
    expect(getPlantStage(4).emoji).toBe("🪴");
    expect(getPlantStage(5).emoji).toBe("🪴");
    expect(getPlantStage(6).emoji).toBe("🌸");
    expect(getPlantStage(7).emoji).toBe("🌸");

    expect(getNextHabitLogValue({ kind: "boolean", target_value: 1 }, 0)).toBe(1);
    expect(getNextHabitLogValue({ kind: "boolean", target_value: 1 }, 1)).toBe(0);
    expect(getNextHabitLogValue({ kind: "counter", target_value: 3 }, 2)).toBe(3);
    expect(getNextHabitLogValue({ kind: "counter", target_value: 3 }, 3)).toBe(0);
    expect(getNextHabitLogValue({ kind: "percent", target_value: 100 }, 50)).toBe(75);
    expect(getNextHabitLogValue({ kind: "percent", target_value: 100 }, 100)).toBe(0);

    // 2026-12-13 es domingo -> lunes es 2026-12-07
    const monday = getMondayOfWeek("2026-12-13");
    expect(monday).toBe("2026-12-07");
    const days = getWeekDays(monday, "2026-12-13");
    expect(days).toHaveLength(7);
    expect(days[6].isToday).toBe(true);
    expect(formatWeekRangeLabel(monday, "2026-12-13")).toContain("Esta semana");

    const habit: Habit = {
      id: "h1",
      name: "Practicar inglés",
      area: "Aprendizaje",
      kind: "percent",
      target_value: 100,
      unit_label: "30 min",
      color: "sky",
      sort_order: 1,
      archived: false,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    };

    const logs: HabitLog[] = [
      { id: "l1", habit_id: "h1", date: "2026-12-11", value: 100, completed: true, updated_at: "" },
      { id: "l2", habit_id: "h1", date: "2026-12-12", value: 100, completed: true, updated_at: "" },
      { id: "l3", habit_id: "h1", date: "2026-12-13", value: 50, completed: false, updated_at: "" },
    ];
    const logMap = buildLogMap(logs);
    expect(computeHabitStreak("h1", logMap, "2026-12-13")).toBe(2);
    expect(computeGardenStreak([habit], logMap, "2026-12-13")).toBe(2);

    const stats = computeHabitWeekStats(habit, days, logMap);
    expect(stats.completedDays).toBe(2);
    expect(stats.badgeLabel).toBe("36%");

    const cells = buildLast28Days("2026-12-13", habit, logMap);
    expect(cells).toHaveLength(28);
    expect(cells[27].isToday).toBe(true);
    expect(cells[27].progress).toBe(0.5);

    expect(getPulseMessage(0, 3)).toContain("Nuevo día");
    expect(getPulseMessage(100, 3)).toContain("100%");
  });
});
