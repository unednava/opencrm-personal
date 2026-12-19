import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index";
import {
  classifyRelationRole,
  describeRelationship,
  groupRelationshipsForTree,
  inverseRelationLabel,
  isDirectedRelation,
  shortFirstName,
  type TreeRelationInput,
} from "../src/client/lib/relationships";
import {
  composePhone,
  DEFAULT_DIAL_CODE,
  formatPhoneDisplay,
  getPhoneCountry,
  parsePhone,
  telHref,
  whatsappHref,
} from "../src/client/lib/phone";
import {
  filterContactOptions,
  type ContactOption,
} from "../src/client/components/ContactPicker";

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

describe("PATCH /api/relationships/:id", () => {
  let db: D1Database;
  let claraId: string;
  let alexId: string;
  let relId: string;

  beforeEach(async () => {
    db = createInMemoryD1();

    const r1 = await req(db, "/api/contacts", {
      method: "POST",
      body: JSON.stringify({ name: "Clara", circle: "Familia" }),
    });
    claraId = ((await r1.json()) as { contact: { id: string } }).contact.id;

    const r2 = await req(db, "/api/contacts", {
      method: "POST",
      body: JSON.stringify({ name: "Alex", circle: "Familia" }),
    });
    alexId = ((await r2.json()) as { contact: { id: string } }).contact.id;

    const r3 = await req(db, "/api/relationships", {
      method: "POST",
      body: JSON.stringify({
        contact_a_id: alexId,
        contact_b_id: claraId,
        relation_type: "Madre",
        notes: "Nota inicial",
      }),
    });
    relId = ((await r3.json()) as { relationship: { id: string } }).relationship.id;
  });

  it("invierte la dirección (swap_direction: true) preservando tipo y notas", async () => {
    const res = await req(db, `/api/relationships/${relId}`, {
      method: "PATCH",
      body: JSON.stringify({ swap_direction: true }),
    });
    expect(res.status).toBe(200);
    const { relationship } = (await res.json()) as {
      relationship: {
        id: string;
        contact_a_id: string;
        contact_b_id: string;
        relation_type: string;
        notes: string | null;
      };
    };
    expect(relationship.contact_a_id).toBe(claraId);
    expect(relationship.contact_b_id).toBe(alexId);
    expect(relationship.relation_type).toBe("Madre");
    expect(relationship.notes).toBe("Nota inicial");
  });

  it("actualiza relation_type y notes (incluyendo limpiar notas con null)", async () => {
    const res = await req(db, `/api/relationships/${relId}`, {
      method: "PATCH",
      body: JSON.stringify({
        swap_direction: true,
        relation_type: "  Hijo/a  ",
        notes: null,
      }),
    });
    expect(res.status).toBe(200);
    const { relationship } = (await res.json()) as {
      relationship: {
        contact_a_id: string;
        contact_b_id: string;
        relation_type: string;
        notes: string | null;
      };
    };
    expect(relationship.contact_a_id).toBe(claraId);
    expect(relationship.contact_b_id).toBe(alexId);
    expect(relationship.relation_type).toBe("Hijo/a");
    expect(relationship.notes).toBeNull();
  });

  it("devuelve 404 si la relación no existe", async () => {
    const res = await req(db, "/api/relationships/inexistente", {
      method: "PATCH",
      body: JSON.stringify({ swap_direction: true }),
    });
    expect(res.status).toBe(404);
  });

  it("devuelve 400 si el JSON es inválido o relation_type está vacío", async () => {
    const badJson = await req(db, `/api/relationships/${relId}`, {
      method: "PATCH",
      body: "{json-roto",
    });
    expect(badJson.status).toBe(400);

    const emptyType = await req(db, `/api/relationships/${relId}`, {
      method: "PATCH",
      body: JSON.stringify({ relation_type: "   " }),
    });
    expect(emptyType.status).toBe(400);
  });
});

describe("relationships.ts", () => {
  it("detecta correctamente relaciones direccionales y simétricas", () => {
    expect(isDirectedRelation("Madre")).toBe(true);
    expect(isDirectedRelation("mamá")).toBe(true);
    expect(isDirectedRelation("Hijo/a")).toBe(true);
    expect(isDirectedRelation("Jefe/a")).toBe(true);
    expect(isDirectedRelation("Mentor/a")).toBe(true);
    expect(isDirectedRelation("Pareja")).toBe(false);
    expect(isDirectedRelation("Hermano/a")).toBe(false);
    expect(isDirectedRelation("Amigo/a")).toBe(false);
    expect(isDirectedRelation("Colega")).toBe(false);
  });

  it("calcula etiquetas inversas correctamente", () => {
    expect(inverseRelationLabel("Madre")).toBe("Hijo/a");
    expect(inverseRelationLabel("Hijo/a")).toBe("Padre/Madre");
    expect(inverseRelationLabel("Jefe/a")).toBe("Equipo");
    expect(inverseRelationLabel("Equipo")).toBe("Jefe/a");
    expect(inverseRelationLabel("Amigo/a")).toBe("Amigo/a");
  });

  it("describe relaciones direccionales desde ambos puntos de vista", () => {
    const asAlex = describeRelationship({
      sourceId: "clara",
      targetId: "alex",
      sourceName: "Clara Pérez",
      targetName: "Alex Noguera",
      relationType: "Madre",
      viewerId: "alex",
    });
    expect(asAlex).toEqual({
      directed: true,
      sentence: "Clara es Madre de Alex",
      roleOfOther: "Madre",
    });

    const asClara = describeRelationship({
      sourceId: "clara",
      targetId: "alex",
      sourceName: "Clara Pérez",
      targetName: "Alex Noguera",
      relationType: "Madre",
      viewerId: "clara",
    });
    expect(asClara).toEqual({
      directed: true,
      sentence: "Clara es Madre de Alex",
      roleOfOther: "Hijo/a",
    });

    const reversedAsAlex = describeRelationship({
      sourceId: "alex",
      targetId: "clara",
      sourceName: "Alex Noguera",
      targetName: "Clara Pérez",
      relationType: "Hijo/a",
      viewerId: "alex",
    });
    expect(reversedAsAlex).toEqual({
      directed: true,
      sentence: "Alex es Hijo/a de Clara",
      roleOfOther: "Padre/Madre",
    });
  });

  it("describe relaciones simétricas sin dirección y extrae primer nombre", () => {
    expect(shortFirstName("  Alex   Noguera ")).toBe("Alex");
    expect(shortFirstName("")).toBe("");

    const sym = describeRelationship({
      sourceId: "alex",
      targetId: "valeria",
      sourceName: "Alex Noguera",
      targetName: "Valeria",
      relationType: "Pareja",
      viewerId: "alex",
    });
    expect(sym).toEqual({
      directed: false,
      sentence: "Alex y Valeria · Pareja",
      roleOfOther: "Pareja",
    });
  });
});

describe("phone.ts", () => {
  it("parsePhone resuelve por defecto +58, prefijos largos (+593), 00 y códigos personalizados", () => {
    expect(parsePhone("")).toEqual({
      dialCode: DEFAULT_DIAL_CODE,
      localNumber: "",
      isCustom: false,
    });

    expect(parsePhone("+584141234567")).toEqual({
      dialCode: "+58",
      localNumber: "414 123 4567",
      isCustom: false,
    });

    expect(parsePhone("00584141234567")).toEqual({
      dialCode: "+58",
      localNumber: "414 123 4567",
      isCustom: false,
    });

    // Prefijo largo +593 no debe confundirse con códigos más cortos
    expect(parsePhone("+593 99 123 4567")).toEqual({
      dialCode: "+593",
      localNumber: "991 234 567",
      isCustom: false,
    });

    // Prefijo personalizado ("Otro")
    expect(parsePhone("+999 1234567")).toEqual({
      dialCode: "+999",
      localNumber: "1234567",
      isCustom: true,
    });
  });

  it("composePhone y formatPhoneDisplay normalizan y formatean correctamente", () => {
    expect(composePhone("+58", "")).toBeNull();
    expect(composePhone("+58", "4141234567")).toBe("+58 414 123 4567");
    expect(composePhone("+58", "+52 5512345678")).toBe("+52 55 1234 5678");
    expect(composePhone("999", "12345678")).toBe("+999 1234 5678");

    expect(formatPhoneDisplay("+34612345678")).toBe("+34 612 345 678");
    expect(formatPhoneDisplay("0414-0277848")).toBe("0414-0277848");
    expect(getPhoneCountry("+593991234567")?.code).toBe("EC");
    expect(getPhoneCountry("+9991234567")).toBeNull();
  });

  it("telHref y whatsappHref sanitizan entradas y bloquean URLs maliciosas", () => {
    expect(telHref("+58 414 123 4567")).toBe("tel:+584141234567");
    expect(telHref("123")).toBeNull();
    expect(telHref("javascript:alert(1)")).toBeNull();
    expect(telHref("javascript:alert(12345)")).toBe("tel:12345");

    expect(whatsappHref("+58 414 123 4567")).toBe("https://wa.me/584141234567");
    expect(whatsappHref("123456")).toBeNull();
    expect(whatsappHref("javascript:alert(1)")).toBeNull();
  });
});

describe("ContactPicker filterContactOptions", () => {
  const sample: ContactOption[] = [
    {
      id: "1",
      name: "Clara Noguera",
      nickname: "Mamá",
      circle: "Familia",
      city: "Caracas",
    },
    {
      id: "2",
      name: "María José Pérez",
      nickname: "Majo",
      circle: "Amigos",
      city: "Madrid",
    },
    {
      id: "3",
      name: "Carlos Méndez",
      nickname: "Charly",
      circle: "Trabajo",
      city: "Bogotá",
    },
  ];

  it("busca sin acentos por nombre, apodo, ciudad y círculo", () => {
    expect(filterContactOptions(sample, "mama").map((c) => c.id)).toEqual(["1"]);
    expect(filterContactOptions(sample, "maria").map((c) => c.id)).toEqual(["2"]);
    expect(filterContactOptions(sample, "charly").map((c) => c.id)).toEqual(["3"]);
    expect(filterContactOptions(sample, "bogota").map((c) => c.id)).toEqual(["3"]);
    expect(filterContactOptions(sample, "caracas").map((c) => c.id)).toEqual(["1"]);
  });

  it("filtra por círculo y combina con búsqueda", () => {
    expect(filterContactOptions(sample, "", "Amigos").map((c) => c.id)).toEqual(["2"]);
    expect(filterContactOptions(sample, "maria", "Familia")).toEqual([]);
    expect(filterContactOptions(sample, "", "Todos")).toHaveLength(3);
  });

  it("funciona con listas grandes (100+ contactos)", () => {
    const large: ContactOption[] = Array.from({ length: 120 }, (_, i) => ({
      id: `c-${i}`,
      name: i === 87 ? "Sofía Álvarez" : `Contacto ${i}`,
      nickname: i === 87 ? "Sofi" : null,
      circle: i % 2 === 0 ? "Amigos" : "Trabajo",
      city: i === 87 ? "Valencia" : "Caracas",
    }));

    const found = filterContactOptions(large, "sofia", "Trabajo");
    expect(found).toHaveLength(1);
    expect(found[0].id).toBe("c-87");
    expect(filterContactOptions(large, "", "Amigos")).toHaveLength(60);
  });
});

describe("relationships.ts — Árbol genealógico (classifyRelationRole y groupRelationshipsForTree)", () => {
  it("classifyRelationRole clasifica ascendientes, pareja/hermanos, descendientes, otros y acentos/mayúsculas", () => {
    expect(classifyRelationRole("  MAMÁ  ")).toEqual({
      tier: "ascendant",
      tone: "family",
      priority: 0,
    });
    expect(classifyRelationRole("TÍO")).toEqual({
      tier: "ascendant",
      tone: "family",
      priority: 1,
    });
    expect(classifyRelationRole("Cónyuge")).toEqual({
      tier: "peer",
      tone: "partner",
      priority: 0,
    });
    expect(classifyRelationRole("Hermana")).toEqual({
      tier: "peer",
      tone: "family",
      priority: 1,
    });
    expect(classifyRelationRole("PRIMO/A")).toEqual({
      tier: "peer",
      tone: "family",
      priority: 2,
    });
    expect(classifyRelationRole("Hija")).toEqual({
      tier: "descendant",
      tone: "family",
      priority: 0,
    });
    expect(classifyRelationRole("Sobrino/a")).toEqual({
      tier: "descendant",
      tone: "family",
      priority: 1,
    });
    expect(classifyRelationRole("Colega")).toEqual({
      tier: "other",
      tone: "other",
      priority: 0,
    });
  });

  it("groupRelationshipsForTree agrupa niveles y ordena pareja antes que hermanos/primos", () => {
    const relations: TreeRelationInput[] = [
      {
        id: "r-sibling",
        contact_a_id: "alex",
        contact_b_id: "ana",
        relation_type: "Hermano/a",
        notes: null,
        other_contact: {
          id: "ana",
          name: "Ana Noguera",
          nickname: null,
          avatar: null,
          circle: "Familia",
        },
      },
      {
        id: "r-partner",
        contact_a_id: "alex",
        contact_b_id: "valeria",
        relation_type: "Pareja",
        notes: null,
        other_contact: {
          id: "valeria",
          name: "Valeria",
          nickname: null,
          avatar: null,
          circle: "Familia",
        },
      },
      {
        id: "r-parent",
        contact_a_id: "alex",
        contact_b_id: "alex",
        relation_type: "Madre",
        notes: null,
        other_contact: {
          id: "alex",
          name: "Clara",
          nickname: null,
          avatar: null,
          circle: "Familia",
        },
      },
      {
        id: "r-child",
        contact_a_id: "alex",
        contact_b_id: "leo",
        relation_type: "Padre",
        notes: null,
        other_contact: {
          id: "leo",
          name: "Leo Noguera",
          nickname: null,
          avatar: null,
          circle: "Familia",
        },
      },
      {
        id: "r-friend",
        contact_a_id: "alex",
        contact_b_id: "carlos",
        relation_type: "Amigo/a",
        notes: "Universidad",
        other_contact: {
          id: "carlos",
          name: "Carlos Méndez",
          nickname: null,
          avatar: null,
          circle: "Amigos",
        },
      },
    ];

    const groups = groupRelationshipsForTree("alex", "Alex Noguera", relations);

    expect(groups.all).toHaveLength(5);
    expect(groups.ascendants.map((i) => i.relationship.id)).toEqual(["r-parent"]);
    expect(groups.peers.map((i) => i.relationship.id)).toEqual([
      "r-partner",
      "r-sibling",
    ]);
    expect(groups.descendants.map((i) => i.relationship.id)).toEqual(["r-child"]);
    expect(groups.descendants[0]?.described.roleOfOther).toBe("Hijo/a");
    expect(groups.others.map((i) => i.relationship.id)).toEqual(["r-friend"]);
  });
});
