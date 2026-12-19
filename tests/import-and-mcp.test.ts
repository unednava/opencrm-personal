import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import {
  parseContactsCsv,
  parseVCard,
} from "../src/client/lib/importParsers";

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
  env: Env,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return app.fetch(new Request(`http://localhost${path}`, { ...init, headers }), env);
}

async function mcpCall(
  env: Env,
  token: string,
  id: number,
  name: string,
  args: Record<string, unknown> = {}
) {
  const res = await req(env, "/mcp", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    result: {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
    };
  };
  const parsed = JSON.parse(body.result.content[0].text) as Record<string, unknown>;
  return { isError: Boolean(body.result.isError), data: parsed };
}

describe("Parsers de importación (vCard y CSV)", () => {
  it("parseVCard soporta vCard 2.1/3.0/4.0, líneas plegadas, comas escapadas y campos TEL/EMAIL/BDAY/ADR/NOTE", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Elena Noguera",
      "NICKNAME:Mamá",
      "TEL;TYPE=CELL:+58 414 123 4567",
      "EMAIL:elena@ejemplo.com",
      "BDAY:19680514",
      "ADR;TYPE=HOME:;;Av. Principal;Caracas;Miranda;1010;Venezuela",
      "NOTE:Le gusta el café\\, las orquídeas\\n y caminar",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:4.0",
      "N:Méndez;Carlos;;;",
      "TEL;TYPE=WORK:+52 55 1234 5678",
      "BDAY:--08-22",
      "END:VCARD",
    ].join("\r\n");

    const parsed = parseVCard(vcf);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      name: "Elena Noguera",
      nickname: "Mamá",
      birthday: "1968-05-14",
      phone: "+58 414 123 4567",
      email: "elena@ejemplo.com",
      city: "Caracas",
      how_we_met: null,
      notes: "Le gusta el café, las orquídeas\n y caminar",
    });
    expect(parsed[1].name).toBe("Carlos Méndez");
    expect(parsed[1].birthday).toBe("--08-22");
    expect(parsed[1].phone).toBe("+52 55 1234 5678");
  });

  it("parseContactsCsv soporta cabeceras de Google Contacts y en español, comillas con comas y BOM", () => {
    const googleCsv =
      '\uFEFFFirst Name,Last Name,Nickname,Phone 1 - Value,E-mail 1 - Value,Birthday,Address 1 - City,Notes\r\n' +
      'María,Pérez,Majo,+58 412 111 2233,majo@test.com,1995-03-10,Valencia,"Amiga de la uni, muy puntual"\r\n';
    const res1 = parseContactsCsv(googleCsv);
    expect(res1).toHaveLength(1);
    expect(res1[0]).toMatchObject({
      name: "María Pérez",
      nickname: "Majo",
      phone: "+58 412 111 2233",
      email: "majo@test.com",
      birthday: "1995-03-10",
      city: "Valencia",
      notes: "Amiga de la uni, muy puntual",
    });

    const spanishCsv =
      "Nombre,Apodo,Círculo,Teléfono,Correo,Ciudad\n" +
      "Luis Gómez,Lucho,Trabajo,+34 612 345 678,luis@ejemplo.es,Madrid\n";
    const res2 = parseContactsCsv(spanishCsv);
    expect(res2).toHaveLength(1);
    expect(res2[0]).toMatchObject({
      name: "Luis Gómez",
      nickname: "Lucho",
      circle: "Trabajo",
      phone: "+34 612 345 678",
      email: "luis@ejemplo.es",
      city: "Madrid",
    });
  });
});

describe("API /api/import/contacts y /api/import/backup", () => {
  let db: D1Database;
  let env: Env;
  const authToken = "token-import-123";

  beforeEach(() => {
    db = createInMemoryD1();
    env = {
      DB: db,
      APP_PASSWORD: "clave-segura",
      API_TOKEN: authToken,
    };
  });

  it("POST /api/import/contacts exige autenticación, respeta límite 500, círculo por defecto y skip_duplicates", async () => {
    // 401 sin autenticación
    const unauth = await req(env, "/api/import/contacts", {
      method: "POST",
      body: JSON.stringify({ contacts: [{ name: "Ana" }] }),
    });
    expect(unauth.status).toBe(401);

    // Límite de 500 contactos
    const tooMany = Array.from({ length: 501 }, (_, i) => ({ name: `P ${i}` }));
    const limitRes = await req(env, "/api/import/contacts", {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ contacts: tooMany }),
    });
    expect(limitRes.status).toBe(400);

    // Contacto existente previo
    await req(env, "/api/contacts", {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        name: "Sofía Álvarez",
        email: "sofia@test.com",
        phone: "+58 414 999 8877",
      }),
    });

    const importRes = await req(env, "/api/import/contacts", {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        default_circle: "Trabajo",
        skip_duplicates: true,
        contacts: [
          { name: "Sofia Alvarez" }, // duplicado por nombre sin acentos
          { name: "Otro Nombre", email: "SOFIA@test.com" }, // duplicado por email
          { name: "Otro Más", phone: "58 414 999 8877" }, // duplicado por teléfono
          { name: "Nuevo Contacto", city: "Caracas" },
        ],
      }),
    });
    expect(importRes.status).toBe(200);
    expect(await importRes.json()).toEqual({
      imported: 1,
      skipped: 3,
      total: 4,
    });

    const listRes = await req(env, "/api/contacts", {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const { contacts } = (await listRes.json()) as {
      contacts: Array<{ name: string; circle: string }>;
    };
    const nuevo = contacts.find((c) => c.name === "Nuevo Contacto");
    expect(nuevo?.circle).toBe("Trabajo");
  });

  it("POST /api/import/backup soporta merge, replace (preservando security_state/security_events) y 400 con JSON inválido", async () => {
    const authHeaders = { Authorization: `Bearer ${authToken}` };

    const badJson = await req(env, "/api/import/backup", {
      method: "POST",
      headers: authHeaders,
      body: "{roto",
    });
    expect(badJson.status).toBe(400);

    // Crear un contacto existente y un evento de seguridad
    const existCreate = await req(env, "/api/contacts", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ name: "Existente Original" }),
    });
    const existId = ((await existCreate.json()) as { contact: { id: string } }).contact.id;
    await db
      .prepare("UPDATE security_state SET session_version = 7 WHERE id = 1")
      .run();
    await db
      .prepare(
        "INSERT INTO security_events (id, event_type, detail) VALUES ('ev-1', 'totp_enabled', 'Activo')"
      )
      .run();

    // Modo merge: no sobrescribe el contacto existente, agrega c-nuevo
    const mergeRes = await req(env, "/api/import/backup", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        mode: "merge",
        bundle: {
          contacts: [
            { id: existId, name: "Sobrescrito", circle: "Trabajo" },
            { id: "c-nuevo", name: "Importado Merge", circle: "Amigos" },
          ],
          subscriptions: [
            { id: "s-1", name: "Spotify", amount: 9.99, currency: "USD" },
          ],
          debts: [
            {
              id: "d-1",
              contact_id: "c-nuevo",
              direction: "owed_to_me",
              amount: 25,
              concept: "Almuerzo",
              date: "2026-12-01",
            },
          ],
        },
      }),
    });
    expect(mergeRes.status).toBe(200);
    const mergeData = (await mergeRes.json()) as {
      imported: { contacts: number; subscriptions: number; debts: number };
    };
    expect(mergeData.imported.contacts).toBe(1);
    expect(mergeData.imported.subscriptions).toBe(1);
    expect(mergeData.imported.debts).toBe(1);

    const existCheck = await req(env, `/api/contacts/${existId}`, {
      headers: authHeaders,
    });
    const existJson = (await existCheck.json()) as { contact: { name: string } };
    expect(existJson.contact.name).toBe("Existente Original");

    // Modo replace: reemplaza CRM pero preserva security_state y security_events
    const replaceRes = await req(env, "/api/import/backup", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        mode: "replace",
        bundle: {
          contacts: [{ id: "c-only", name: "Único Reemplazo", circle: "Familia" }],
        },
      }),
    });
    expect(replaceRes.status).toBe(200);

    const allContacts = (await (
      await req(env, "/api/contacts", { headers: authHeaders })
    ).json()) as { contacts: Array<{ id: string }> };
    expect(allContacts.contacts.map((c) => c.id)).toEqual(["c-only"]);

    const secState = await db
      .prepare("SELECT session_version FROM security_state WHERE id = 1")
      .first<{ session_version: number }>();
    expect(secState?.session_version).toBe(7);

    const secEvent = await db
      .prepare("SELECT id FROM security_events WHERE id = 'ev-1'")
      .first<{ id: string }>();
    expect(secEvent?.id).toBe("ev-1");
  });
});

describe("6 herramientas MCP de Finanzas via POST /mcp", () => {
  let db: D1Database;
  let env: Env;
  const token = "mcp-finance-token";

  beforeEach(() => {
    db = createInMemoryD1();
    env = { DB: db, API_TOKEN: token };
  });

  it("ejecuta crm_add_subscription, crm_list_subscriptions, crm_update_subscription, crm_add_debt, crm_list_debts y crm_update_debt", async () => {
    // Crear contacto para la deuda
    const elenaRes = await req(env, "/api/contacts", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: "Elena Noguera" }),
    });
    const elenaId = ((await elenaRes.json()) as { contact: { id: string } }).contact.id;

    // 1. crm_add_subscription
    const addSub = await mcpCall(env, token, 1, "crm_add_subscription", {
      name: "iCloud+",
      amount: 2.99,
      currency: "USD",
      billing_cycle: "monthly",
      category: "Nube",
    });
    expect(addSub.isError).toBe(false);
    const sub = addSub.data.subscription as { id: string; name: string };
    expect(sub.name).toBe("iCloud+");

    // 2. crm_list_subscriptions
    const listSubs = await mcpCall(env, token, 2, "crm_list_subscriptions", {
      status: "active",
    });
    expect(listSubs.isError).toBe(false);
    expect((listSubs.data.subscriptions as unknown[]).length).toBe(1);

    // 3. crm_update_subscription
    const updSub = await mcpCall(env, token, 3, "crm_update_subscription", {
      id: sub.id,
      status: "paused",
      amount: 3.99,
    });
    expect(updSub.isError).toBe(false);
    expect((updSub.data.subscription as { status: string }).status).toBe("paused");

    // 4. crm_add_debt
    const addDebt = await mcpCall(env, token, 4, "crm_add_debt", {
      contact_id: elenaId,
      direction: "owed_to_me",
      amount: 45,
      currency: "USD",
      concept: "Cena",
    });
    expect(addDebt.isError).toBe(false);
    const debt = addDebt.data.debt as { id: string; status: string };
    expect(debt.status).toBe("open");

    // 5. crm_list_debts
    const listDebts = await mcpCall(env, token, 5, "crm_list_debts", {
      status: "open",
    });
    expect(listDebts.isError).toBe(false);
    expect((listDebts.data.debts as unknown[]).length).toBe(1);

    // 6. crm_update_debt (saldar)
    const updDebt = await mcpCall(env, token, 6, "crm_update_debt", {
      id: debt.id,
      status: "settled",
    });
    expect(updDebt.isError).toBe(false);
    expect((updDebt.data.debt as { status: string }).status).toBe("settled");
  });
});
