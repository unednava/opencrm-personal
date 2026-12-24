import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index";
import type { ContactDetail } from "../src/shared/types";
import {
  parseAdventurerRecipe,
  renderAdventurerDataUri,
  renderAdventurerPartDataUri,
  serializeAdventurerRecipe,
  type AdventurerConfig,
} from "../src/client/lib/dicebear";
import {
  avatarModeOf,
  isDiceBearAvatar,
  resolveAvatarSrc,
} from "../src/client/lib/avatar";

function createInMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  for (const file of [
    "migrations/0001_init.sql",
    "migrations/0002_tasks.sql",
    "migrations/0003_finance.sql",
    "migrations/0004_security.sql",
    "migrations/0005_finance_monthly_goals.sql",
  ]) {
    sqlite.exec(readFileSync(resolve(process.cwd(), file), "utf8"));
  }

  function createStatement(
    sql: string,
    boundValues: SQLInputValue[] = []
  ): D1PreparedStatement {
    return {
      bind(...values: unknown[]) {
        const normalized = values.map((v) =>
          v === undefined ? null : (v as SQLInputValue)
        );
        return createStatement(sql, normalized);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const row = sqlite.prepare(sql).get(...boundValues) as
          | Record<string, unknown>
          | undefined;
        if (!row) return null;
        if (colName !== undefined) return (row[colName] as T) ?? null;
        return row as T;
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const results = sqlite.prepare(sql).all(...boundValues) as T[];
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
        const info = sqlite.prepare(sql).run(...boundValues);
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
  }

  return {
    prepare(query: string) {
      return createStatement(query);
    },
    async batch<T = unknown>(
      statements: D1PreparedStatement[]
    ): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = [];
      for (const s of statements) results.push(await s.run<T>());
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

describe("DiceBear Adventurer — Backend sanitizeAvatar", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createInMemoryD1();
  });

  it("crea y actualiza contacto con receta dicebear:adventurer válida", async () => {
    const recipe =
      "dicebear:adventurer?hair=short05&hairColor=0e0e0e&skin=ecad80&eyes=variant04&eyebrows=variant02&mouth=variant10&glasses=variant01&earrings=none&features=freckles&bg=b6e3f4";

    const createRes = await req(db, "/api/contacts", {
      method: "POST",
      body: JSON.stringify({
        name: "Lucía",
        circle: "Amigos",
        avatar: recipe,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { contact: ContactDetail };
    expect(created.contact.avatar).toBe(recipe);

    const updatedRecipe =
      "dicebear:adventurer?hair=none&hairColor=562306&skin=f2d3b1&eyes=variant01&eyebrows=variant01&mouth=variant01&glasses=none&earrings=variant02&features=none&bg=transparent";

    const patchRes = await req(db, `/api/contacts/${created.contact.id}`, {
      method: "PATCH",
      body: JSON.stringify({ avatar: updatedRecipe }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as { contact: ContactDetail };
    expect(updated.contact.avatar).toBe(updatedRecipe);
  });

  it("rechaza con 400 recetas DiceBear inválidas, de otro estilo o demasiado largas", async () => {
    const badPayloads = [
      "dicebear:adventurer?hair=<script>",
      "dicebear:avataaars?seed=x",
      `dicebear:adventurer?seed=${"a".repeat(905)}`,
    ];

    for (const badAvatar of badPayloads) {
      const res = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Prueba",
          circle: "Amigos",
          avatar: badAvatar,
        }),
      });
      expect(res.status).toBe(400);
    }
  });
});

describe("DiceBear Adventurer — Motor cliente (dicebear.ts y avatar.ts)", () => {
  it("realiza ida y vuelta serializeAdventurerRecipe -> parseAdventurerRecipe conservando todos los rasgos", () => {
    const config: AdventurerConfig = {
      hair: "none",
      hairColor: "ac6511",
      skinColor: "d89c72",
      eyes: "variant12",
      eyebrows: "variant07",
      mouth: "variant19",
      glasses: "variant03",
      earrings: "variant04",
      features: "blush",
      backgroundColor: "transparent",
    };

    const recipe = serializeAdventurerRecipe(config);
    expect(isDiceBearAvatar(recipe)).toBe(true);
    expect(parseAdventurerRecipe(recipe)).toEqual(config);
  });

  it("renderAdventurerDataUri devuelve un data URI SVG válido", () => {
    const recipe =
      "dicebear:adventurer?hair=long04&hairColor=0e0e0e&skin=f7e2cb&eyes=variant02&eyebrows=variant03&mouth=variant05&glasses=none&earrings=none&features=none&bg=d8f3dc";
    const uri = renderAdventurerDataUri(recipe);
    expect(uri.startsWith("data:image/svg+xml")).toBe(true);
    expect(decodeURIComponent(uri)).toContain("<svg");
  });

  it("renderAdventurerPartDataUri renderiza solo la pieza aislada con su viewBox nativo", () => {
    const parts = [
      ["hair", "short01"],
      ["eyes", "variant01"],
      ["eyebrows", "variant01"],
      ["mouth", "variant01"],
      ["glasses", "variant01"],
      ["earrings", "variant01"],
      ["features", "mustache"],
    ] as const;

    for (const [part, variant] of parts) {
      const uri = renderAdventurerPartDataUri(part, variant, {
        hairColor: "cb6820",
        skinColor: "ecad80",
      });
      expect(uri.startsWith("data:image/svg+xml")).toBe(true);
      const decoded = decodeURIComponent(uri);
      expect(decoded).toContain("<svg");
      // No debe usar el lienzo completo 762x762 del avatar entero
      expect(decoded).not.toContain('viewBox="0 0 762 762"');
    }
  });

  it("resolveAvatarSrc resuelve DiceBear/foto/URL y devuelve null para emojis o vacío", () => {
    const recipe = "dicebear:adventurer?hair=short01&bg=b6e3f4";
    const photo = "data:image/png;base64,iVBORw0KGgo=";
    const url = "https://example.com/avatar.jpg";

    expect(resolveAvatarSrc(recipe)?.startsWith("data:image/svg+xml")).toBe(
      true
    );
    expect(resolveAvatarSrc(photo)).toBe(photo);
    expect(resolveAvatarSrc(url)).toBe(url);
    expect(resolveAvatarSrc("😀")).toBeNull();
    expect(resolveAvatarSrc("")).toBeNull();
    expect(resolveAvatarSrc(null)).toBeNull();
  });

  it("avatarModeOf clasifica correctamente los 4 modos", () => {
    expect(avatarModeOf("dicebear:adventurer?hair=short01")).toBe("avatar");
    expect(avatarModeOf("data:image/webp;base64,AAAA")).toBe("photo");
    expect(avatarModeOf("https://example.com/a.png")).toBe("link");
    expect(avatarModeOf("☕")).toBe("emoji");
    expect(avatarModeOf(null)).toBe("avatar");
  });
});
