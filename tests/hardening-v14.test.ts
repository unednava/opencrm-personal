import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import { createSessionToken, verifySessionToken } from "../src/worker/auth";
import { isEncryptedSecret } from "../src/worker/crypto";
import { generateTotpCode } from "../src/worker/totp";
import type { ExportBundle } from "../src/shared/types";

function createFullInMemoryD1(): { db: D1Database; sqlite: DatabaseSync } {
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
    "migrations/0012_security_hardening.sql",
  ]) {
    sqlite.exec(readFileSync(resolve(process.cwd(), file), "utf8"));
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
      async first<T = Record<string, unknown>>(
        colName?: string
      ): Promise<T | null> {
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
        return {
          results: [],
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: changes,
            last_row_id: Number(info.lastInsertRowid ?? 0),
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

  const db = {
    prepare(query: string) {
      return createStatement(query);
    },
    async batch<T = unknown>(
      statements: D1PreparedStatement[]
    ): Promise<D1Result<T>[]> {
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

  return { db, sqlite };
}

async function req(
  env: Env,
  path: string,
  init: RequestInit = {},
  baseUrl = "https://crm-personal.example.workers.dev"
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return app.fetch(new Request(`${baseUrl}${path}`, { ...init, headers }), env);
}

function extractCookie(res: Response): string {
  const raw = res.headers.get("Set-Cookie") ?? "";
  const m = /crm_session=([^;]+)/.exec(raw);
  if (!m) throw new Error("Missing crm_session cookie");
  return `crm_session=${m[1]}`;
}

describe("Endurecimiento de Seguridad y Respaldo Integral v1.4", () => {
  let db: D1Database;
  let env: Env;

  beforeEach(() => {
    const created = createFullInMemoryD1();
    db = created.db;
    env = {
      DB: db,
      APP_PASSWORD: "clave-maestra-segura",
      SESSION_SECRET: "secreto-servidor-aes-hmac-2026",
      API_TOKEN: "token-lectura-escritura",
      API_TOKEN_READONLY: "token-solo-lectura",
    };
  });

  it("cifra semillas TOTP con AES-256-GCM en D1, firma códigos de respaldo con HMAC y bloquea reutilización (replay) del mismo código 2FA", async () => {
    const loginRes = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password: "clave-maestra-segura" }),
    });
    const cookie = extractCookie(loginRes);

    // 1. Setup cifra totp_pending_secret en D1
    const setupRes = await req(env, "/api/security/totp/setup", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const { secret } = (await setupRes.json()) as { secret: string };

    const pendingRow = await db
      .prepare("SELECT totp_pending_secret FROM security_state WHERE id = 1")
      .first<{ totp_pending_secret: string | null }>();
    expect(isEncryptedSecret(pendingRow?.totp_pending_secret)).toBe(true);
    expect(pendingRow?.totp_pending_secret).not.toContain(secret);

    // 2. Enable cifra totp_secret con AES-GCM y firma recovery_hashes con HMAC
    const codeNow = await generateTotpCode(secret);
    const enableRes = await req(env, "/api/security/totp/enable", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({ code: codeNow }),
    });
    expect(enableRes.status).toBe(200);

    const activeRow = await db
      .prepare(
        "SELECT totp_secret, totp_pending_secret, recovery_hashes FROM security_state WHERE id = 1"
      )
      .first<{
        totp_secret: string | null;
        totp_pending_secret: string | null;
        recovery_hashes: string | null;
      }>();
    expect(activeRow?.totp_pending_secret).toBeNull();
    expect(isEncryptedSecret(activeRow?.totp_secret)).toBe(true);
    expect(activeRow?.totp_secret).not.toContain(secret);
    expect(activeRow?.recovery_hashes).toContain("hmac:v1:");

    // 3. Primer login con el código 2FA actual pasa (200), segundo login inmediato con el mismo código se bloquea (401 replay)
    const login1 = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        password: "clave-maestra-segura",
        totp_code: codeNow,
      }),
    });
    expect(login1.status).toBe(200);

    const replayLogin = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        password: "clave-maestra-segura",
        totp_code: codeNow,
      }),
    });
    expect(replayLogin.status).toBe(401);
    const replayBody = (await replayLogin.json()) as { error: string };
    expect(replayBody.error).toContain("ya fue utilizado");
  });

  it("aplica fallo cerrado (fail-closed) al verificar sesión si D1 falla, CSP sin unsafe-inline en scripts y URLs de avatar solo HTTPS", async () => {
    // 1. CSP estricta
    const health = await req(env, "/api/health");
    const csp = health.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("script-src 'self';");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("http:");

    // 2. Fallo cerrado si D1 lanza excepción al leer session_version
    const token = await createSessionToken(env, 1);
    expect(await verifySessionToken(token, env)).toBe(true);

    const brokenDb = {
      prepare() {
        return {
          async first() {
            throw new Error("D1 network timeout");
          },
        };
      },
    } as unknown as D1Database;
    expect(
      await verifySessionToken(token, { ...env, DB: brokenDb })
    ).toBe(false);

    // 3. Avatar http:// rechazado, https:// aceptado
    const badAvatar = await req(env, "/api/contacts", {
      method: "POST",
      headers: { Authorization: "Bearer token-lectura-escritura" },
      body: JSON.stringify({
        name: "Inseguro",
        avatar: "http://ejemplo.com/foto.jpg",
      }),
    });
    expect(badAvatar.status).toBe(400);

    const okAvatar = await req(env, "/api/contacts", {
      method: "POST",
      headers: { Authorization: "Bearer token-lectura-escritura" },
      body: JSON.stringify({
        name: "Seguro",
        avatar: "https://ejemplo.com/foto.jpg",
      }),
    });
    expect(okAvatar.status).toBe(201);
  });

  it("restringe CORS/CSRF en /mcp y aplica alcances separados entre API_TOKEN_READONLY y API_TOKEN", async () => {
    // 1. CORS externo no permitido en /mcp y Sec-Fetch-Site: cross-site sin Bearer bloqueado con 403
    const evilGet = await req(env, "/mcp", {
      headers: {
        Origin: "https://malicioso.example",
        Authorization: "Bearer token-solo-lectura",
      },
    });
    expect(evilGet.headers.get("Access-Control-Allow-Origin")).toBeNull();

    const crossSiteMcp = await req(
      { DB: db, APP_PASSWORD: "pass" },
      "/mcp",
      {
        method: "POST",
        headers: { "Sec-Fetch-Site": "cross-site" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }
    );
    expect(crossSiteMcp.status).toBe(403);

    // 2. Token de solo lectura permite lecturas en /api/* y /mcp, pero bloquea escrituras
    const roGet = await req(env, "/api/contacts", {
      headers: { Authorization: "Bearer token-solo-lectura" },
    });
    expect(roGet.status).toBe(200);

    const roPostApi = await req(env, "/api/contacts", {
      method: "POST",
      headers: { Authorization: "Bearer token-solo-lectura" },
      body: JSON.stringify({ name: "Intento Escritura" }),
    });
    expect(roPostApi.status).toBe(403);

    const roMcpRead = await req(env, "/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer token-solo-lectura" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "crm_dashboard", arguments: {} },
      }),
    });
    expect(roMcpRead.status).toBe(200);
    const roMcpReadJson = (await roMcpRead.json()) as {
      result: { isError: boolean };
    };
    expect(roMcpReadJson.result.isError).toBe(false);

    const roMcpWrite = await req(env, "/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer token-solo-lectura" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "crm_create_contact", arguments: { name: "Bloqueado" } },
      }),
    });
    expect(roMcpWrite.status).toBe(200);
    const roMcpWriteJson = (await roMcpWrite.json()) as {
      result: { isError: boolean; content: Array<{ text: string }> };
    };
    expect(roMcpWriteJson.result.isError).toBe(true);
    expect(roMcpWriteJson.result.content[0].text).toContain("solo lectura");
  });

  it("exporta y restaura íntegramente el respaldo v1.4 (Mi perfil, Hábitos, Logs, Monstruos, Subtareas, Regalos v2, Abonos de deuda y Finanzas)", async () => {
    const auth = { Authorization: "Bearer token-lectura-escritura" };

    // 1. Poblar datos de todos los módulos recientes
    const meRes = await req(env, "/api/contacts", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ name: "Alex Noguera", circle: "Familia" }),
    });
    const meId = ((await meRes.json()) as { contact: { id: string } }).contact.id;
    await req(env, `/api/contacts/${meId}/me`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ is_me: true }),
    });

    const friendRes = await req(env, "/api/contacts", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ name: "Sofía Herrera", circle: "Amigos" }),
    });
    const friendId = ((await friendRes.json()) as { contact: { id: string } }).contact.id;

    // Regalo con stage, tienda y calificación 5 estrellas
    await req(env, `/api/contacts/${friendId}/gifts`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        direction: "received",
        item: "Cafetera Aeropress",
        status: "completed",
        stage: "delivered",
        store_name: "Specialty Coffee",
        reaction_rating: 5,
        reaction_note: "La uso todas las mañanas",
      }),
    });

    // Deuda con abono parcial
    const debtRes = await req(env, "/api/debts", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        contact_id: friendId,
        direction: "owed_to_me",
        amount: 50,
        currency: "USD",
        concept: "Entradas concierto",
      }),
    });
    const debtId = ((await debtRes.json()) as { debt: { id: string } }).debt.id;
    await req(env, `/api/debts/${debtId}/pay`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ amount: 20 }),
    });

    // Tarea con subtareas + personalización de monstruo
    await req(env, "/api/tasks", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        title: "Preparar viaje",
        area: "Proyectos",
        subtasks: [
          { id: "st-1", title: "Comprar boletos", done: true },
          { id: "st-2", title: "Armar maleta", done: false },
        ],
      }),
    });
    await req(env, "/api/task-monsters/Proyectos", {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({
        name: "Viajerito",
        avatar_recipe: "dicebear:clay?body=boulder&eyes=happy&mouth=smile&bg=transparent",
      }),
    });

    // Hábito y registro diario
    const habitRes = await req(env, "/api/habits", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        name: "Leer 20 páginas",
        area: "Noche",
        kind: "counter",
        target_value: 20,
        unit_label: "págs",
        color: "violet",
      }),
    });
    const habitId = ((await habitRes.json()) as { habit: { id: string } }).habit.id;
    await req(env, `/api/habits/${habitId}/logs/2026-12-17`, {
      method: "PUT",
      headers: auth,
      body: JSON.stringify({ value: 20 }),
    });

    // Bóveda de ahorro
    const goalRes = await req(env, "/api/finance/goals", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        name: "Fondo Emergencia",
        target_amount: 500,
        currency: "USD",
      }),
    });
    const goalId = ((await goalRes.json()) as { goal: { id: string } }).goal.id;
    await req(env, `/api/finance/goals/${goalId}/entries`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ amount: 125, date: "2026-12-17", note: "Inicial" }),
    });

    // 2. Exportar JSON v1.4
    const expRes = await req(env, "/api/export/json", { headers: auth });
    expect(expRes.status).toBe(200);
    const bundle = (await expRes.json()) as ExportBundle;
    expect(bundle.version).toBe("1.4");
    expect(bundle.stats.habits).toBe(1);
    expect(bundle.stats.habit_logs).toBe(1);
    expect(bundle.stats.task_monsters).toBe(3);
    expect(bundle.stats.savings_goals).toBe(1);

    // 3. Restaurar sobre una BD limpia en modo replace y verificar fidelidad total
    const targetDb = createFullInMemoryD1().db;
    const targetEnv: Env = { ...env, DB: targetDb };

    const impRes = await req(targetEnv, "/api/import/backup", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ mode: "replace", bundle }),
    });
    expect(impRes.status).toBe(200);

    const meAfter = await (
      await req(targetEnv, "/api/me", { headers: auth })
    ).json();
    expect(meAfter.contact?.name).toBe("Alex Noguera");

    const friendAfter = (await (
      await req(targetEnv, `/api/contacts/${friendId}`, { headers: auth })
    ).json()) as {
      contact: {
        gifts: Array<{ reaction_rating: number; stage: string }>;
        debts: Array<{ paid_amount: number }>;
      };
    };
    expect(friendAfter.contact.gifts[0].reaction_rating).toBe(5);
    expect(friendAfter.contact.gifts[0].stage).toBe("delivered");
    expect(friendAfter.contact.debts[0].paid_amount).toBe(20);

    const tasksAfter = (await (
      await req(targetEnv, "/api/tasks", { headers: auth })
    ).json()) as { tasks: Array<{ subtasks: Array<{ done: boolean }> }> };
    expect(tasksAfter.tasks[0].subtasks).toHaveLength(2);
    expect(tasksAfter.tasks[0].subtasks[0].done).toBe(true);

    const monstersAfter = (await (
      await req(targetEnv, "/api/task-monsters", { headers: auth })
    ).json()) as { monsters: Array<{ area: string; name: string }> };
    expect(
      monstersAfter.monsters.find((m) => m.area === "Proyectos")?.name
    ).toBe("Viajerito");

    const habitsAfter = (await (
      await req(targetEnv, "/api/habits?from=2026-12-11&to=2026-12-17", {
        headers: auth,
      })
    ).json()) as {
      habits: Array<{ name: string }>;
      logs: Array<{ value: number; completed: boolean }>;
    };
    expect(habitsAfter.habits[0].name).toBe("Leer 20 páginas");
    expect(habitsAfter.logs[0].value).toBe(20);
    expect(habitsAfter.logs[0].completed).toBe(true);
  });
});
