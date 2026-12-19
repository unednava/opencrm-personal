import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import type { Preference } from "../src/shared/types";
import {
  BASE_DISCOVERY_CATEGORIES,
  buildDiscoveryAlbum,
  resolveBaseCategory,
} from "../src/client/lib/discoveryAlbum";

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
        const res = stmt.run(...params());
        return {
          results: [],
          success: true,
          meta: { changes: Number(res.changes ?? 0) },
        };
      },
    };
  }

  return {
    prepare(sql: string) {
      return makeStatement(sql);
    },
    async batch(statements: Array<{ run(): Promise<unknown> }>) {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;
}

function makePref(
  id: string,
  category: string,
  value: string,
  notes: string | null = null
): Preference {
  return {
    id,
    contact_id: "c1",
    category,
    value,
    notes,
    created_at: "2026-12-13T12:00:00Z",
  };
}

describe("PATCH /api/preferences/:id", () => {
  let env: Env;
  let contactId: string;
  let prefId: string;

  async function req(path: string, init?: RequestInit) {
    return app.request(path, init, env);
  }

  beforeEach(async () => {
    env = { DB: createInMemoryD1() };
    const createContact = await req("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Ana", circle: "Amigos" }),
    });
    const contactData = (await createContact.json()) as { contact: { id: string } };
    contactId = contactData.contact.id;

    const createPref = await req(`/api/contacts/${contactId}/preferences`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: "Comida y café",
        value: "Sushi de salmón",
        notes: "Sin queso crema",
      }),
    });
    const prefData = (await createPref.json()) as { preference: Preference };
    prefId = prefData.preference.id;
  });

  it("actualiza valor, notas y categoría de un gusto existente", async () => {
    const res = await req(`/api/preferences/${prefId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        value: "Sushi de salmón y aguacate",
        notes: null,
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { preference: Preference };
    expect(data.preference.value).toBe("Sushi de salmón y aguacate");
    expect(data.preference.notes).toBeNull();
    expect(data.preference.category).toBe("Comida y café");
  });

  it("rechaza cuerpos inválidos, campos vacíos o textos demasiado largos", async () => {
    const badArray = await req(`/api/preferences/${prefId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(["nope"]),
    });
    expect(badArray.status).toBe(400);

    const emptyVal = await req(`/api/preferences/${prefId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "   " }),
    });
    expect(emptyVal.status).toBe(400);

    const tooLong = await req(`/api/preferences/${prefId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "x".repeat(201) }),
    });
    expect(tooLong.status).toBe(400);
  });

  it("devuelve 404 cuando el gusto no existe", async () => {
    const res = await req("/api/preferences/no-existe", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "Café" }),
    });
    expect(res.status).toBe(404);
  });
});

describe("buildDiscoveryAlbum", () => {
  it("unifica sinónimos heredados dentro de las 6 categorías base y conserva personalizadas", () => {
    expect(resolveBaseCategory("Comida")?.key).toBe("comida");
    expect(resolveBaseCategory("Bebida")?.key).toBe("comida");
    expect(resolveBaseCategory("Libros")?.key).toBe("entretenimiento");
    expect(resolveBaseCategory("Ropa")?.key).toBe("estilo");
    expect(resolveBaseCategory("Deportes")).toBeNull();

    const album = buildDiscoveryAlbum(
      [
        makePref("1", "Comida", "Sushi"),
        makePref("2", "Bebida", "Café con leche de almendras"),
        makePref("3", "Libros", "Dune"),
        makePref("4", "Deportes", "Pádel"),
      ],
      ["Mascotas", "Deportes", "Comida"]
    );

    expect(album.categories.length).toBe(BASE_DISCOVERY_CATEGORIES.length + 2);
    const comida = album.categories.find((c) => c.baseKey === "comida")!;
    expect(comida.items.map((i) => i.value)).toEqual([
      "Sushi",
      "Café con leche de almendras",
    ]);
    expect(comida.almostMastered).toBe(true);
    expect(comida.mastered).toBe(false);

    const deportes = album.categories.find((c) => c.label === "Deportes")!;
    expect(deportes.isCustom).toBe(true);
    expect(deportes.items.length).toBe(1);

    const mascotas = album.categories.find((c) => c.label === "Mascotas")!;
    expect(mascotas.isCustom).toBe(true);
    expect(mascotas.items.length).toBe(0);
  });

  it("calcula los 4 niveles de conocimiento y prioriza el tip de casi dominada", () => {
    const lvl1 = buildDiscoveryAlbum([makePref("1", "Comida", "Sushi")]);
    expect(lvl1.summary.level).toBe(1);
    expect(lvl1.summary.title).toBe("Primeros pasos");

    const lvl2 = buildDiscoveryAlbum([
      makePref("1", "Comida", "Sushi"),
      makePref("2", "Comida", "Café"),
      makePref("3", "Música", "Soda Stereo"),
    ]);
    expect(lvl2.summary.level).toBe(2);
    expect(lvl2.summary.title).toBe("Conociendo sus gustos");
    expect(lvl2.summary.tip.highlight).toBe("¡Casi listo!");
    expect(lvl2.summary.tip.text).toContain("Comida y café");

    const lvl3 = buildDiscoveryAlbum([
      makePref("1", "Comida", "A"),
      makePref("2", "Comida", "B"),
      makePref("3", "Comida", "C"),
      makePref("4", "Música", "D"),
      makePref("5", "Música", "E"),
      makePref("6", "Música", "F"),
      makePref("7", "Planes y lugares", "G"),
      makePref("8", "Planes y lugares", "H"),
      makePref("9", "Planes y lugares", "I"),
    ]);
    expect(lvl3.summary.level).toBe(3);
    expect(lvl3.summary.masteredCount).toBe(3);
    expect(lvl3.summary.title).toBe("Buen cómplice");

    const lvl4 = buildDiscoveryAlbum(
      Array.from({ length: 15 }, (_, idx) =>
        makePref(`p-${idx}`, "Comida y café", `Gusto ${idx}`)
      )
    );
    expect(lvl4.summary.level).toBe(4);
    expect(lvl4.summary.title).toBe("Lo conoces al detalle");
  });

  it("adapta textos y preguntas a primera persona cuando isMe es true", () => {
    const album = buildDiscoveryAlbum([], [], true);
    const comida = album.categories.find((c) => c.baseKey === "comida")!;
    expect(comida.prompts[0]).toBe("¿Tu plato favorito?");
    expect(album.summary.tip.highlight).toBe("Siguiente paso:");
  });
});
