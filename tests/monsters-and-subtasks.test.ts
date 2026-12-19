import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import type { Task, TaskMonster } from "../src/shared/types";
import {
  DEFAULT_MONSTERS_BY_AREA,
  getLooseMonstersCount,
  getMonsterMood,
  isClayMonsterRecipe,
  parseClayMonsterRecipe,
  randomClayMonsterConfig,
  renderClayMonsterDataUri,
  serializeClayMonsterRecipe,
} from "../src/client/lib/clayMonster";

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
  ]) {
    sqlite.exec(readFileSync(resolve(process.cwd(), file), "utf8"));
  }

  function makeStatement(sql: string, bound: unknown[] = []) {
    const params = () => bound as SQLInputValue[];
    return {
      bind(...values: unknown[]) {
        return makeStatement(sql, values);
      },
      async first<T = Record<string, unknown>>() {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...params());
        return (row ?? null) as T | null;
      },
      async all<T = Record<string, unknown>>() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...params()) as T[];
        return { results, success: true, meta: {} };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...params());
        return {
          success: true,
          meta: { changes: Number(info.changes ?? 0) },
        };
      },
    };
  }

  return {
    prepare(sql: string) {
      return makeStatement(sql);
    },
  } as unknown as D1Database;
}

describe("DiceBear Clay Monsters & Task Subtasks", () => {
  let env: Env;

  beforeEach(() => {
    env = { DB: createInMemoryD1() };
  });

  async function apiFetch(path: string, init?: RequestInit) {
    return app.fetch(new Request(`http://localhost${path}`, init), env);
  }

  it("renders valid SVG data URIs for Clay monsters (static and animated)", () => {
    const cfg = randomClayMonsterConfig("Trabajo");
    const recipe = serializeClayMonsterRecipe(cfg);
    expect(isClayMonsterRecipe(recipe)).toBe(true);
    expect(parseClayMonsterRecipe(recipe)).toEqual(cfg);

    const staticUri = renderClayMonsterDataUri(recipe, { animated: false });
    expect(staticUri.startsWith("data:image/svg+xml")).toBe(true);

    const animUri = renderClayMonsterDataUri(recipe, { animated: true });
    expect(animUri.startsWith("data:image/svg+xml")).toBe(true);
    expect(decodeURIComponent(animUri)).toContain("@keyframes");
  });

  it("computes monster mood accurately (calm, restless, rowdy)", () => {
    const base: Task = {
      id: "t1",
      title: "Hacer algo",
      description: null,
      status: "todo",
      area: "Trabajo",
      priority: "media",
      due_date: "2099-01-01",
      contact_id: null,
      position: 0,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    expect(getMonsterMood([], "Trabajo")).toBe("calm");
    expect(getMonsterMood([{ ...base, status: "done" }], "Trabajo")).toBe("calm");
    expect(getMonsterMood([base], "Trabajo")).toBe("restless");
    expect(getMonsterMood([{ ...base, priority: "alta" }], "Trabajo")).toBe("rowdy");
    expect(getMonsterMood([{ ...base, due_date: "2020-01-01" }], "Trabajo")).toBe("rowdy");
    expect(getLooseMonstersCount([base, { ...base, id: "t2", area: "Personal", status: "done" }])).toBe(1);
  });

  it("returns default task monsters and updates name & recipe via PATCH", async () => {
    const listRes = await apiFetch("/api/task-monsters");
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { monsters: TaskMonster[] };
    expect(listJson.monsters).toHaveLength(3);
    expect(listJson.monsters.map((m) => m.area)).toEqual([
      "Trabajo",
      "Personal",
      "Proyectos",
    ]);
    expect(listJson.monsters[0]?.name).toBe(DEFAULT_MONSTERS_BY_AREA.Trabajo.name);

    const newRecipe =
      "dicebear:clay?body=cube&eyes=wink&mouth=laugh&top=horns&pattern=spiral&bodyColor=86a5c3&accentColor=cf9f52&bg=transparent";
    const patchRes = await apiFetch("/api/task-monsters/Trabajo", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Oficinín", avatar_recipe: newRecipe }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { monster: TaskMonster };
    expect(patched.monster.name).toBe("Oficinín");
    expect(patched.monster.avatar_recipe).toBe(newRecipe);

    // Rejects invalid area or invalid recipe
    const badArea = await apiFetch("/api/task-monsters/Otro", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "X" }),
    });
    expect(badArea.status).toBe(400);

    const badRecipe = await apiFetch("/api/task-monsters/Personal", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ avatar_recipe: "javascript:alert(1)" }),
    });
    expect(badRecipe.status).toBe(400);
  });

  it("persists and updates task subtasks via POST and PATCH /api/tasks", async () => {
    const createRes = await apiFetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Instalar cableado",
        area: "Proyectos",
        priority: "alta",
        subtasks: [
          { id: "s1", title: "Comprar cable Cat6", done: true },
          { id: "s2", title: "Ponchar conectores", done: false },
          { id: "s3", title: "   ", done: false },
        ],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { task: Task };
    expect(created.task.subtasks).toEqual([
      { id: "s1", title: "Comprar cable Cat6", done: true },
      { id: "s2", title: "Ponchar conectores", done: false },
    ]);

    const patchRes = await apiFetch(`/api/tasks/${created.task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subtasks: [
          { id: "s1", title: "Comprar cable Cat6", done: true },
          { id: "s2", title: "Ponchar conectores", done: true },
        ],
      }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as { task: Task };
    expect(updated.task.subtasks?.filter((s) => s.done)).toHaveLength(2);
  });
});
