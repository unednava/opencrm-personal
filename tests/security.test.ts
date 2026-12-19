import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import { generateTotpCode } from "../src/worker/totp";

function createInMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  for (const file of [
    "migrations/0001_init.sql",
    "migrations/0002_tasks.sql",
    "migrations/0003_finance.sql",
    "migrations/0004_security.sql",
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

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("Set-Cookie") ?? "";
  const match = /crm_session=([^;]+)/.exec(setCookie);
  if (!match) {
    throw new Error(`No crm_session cookie in Set-Cookie: ${setCookie}`);
  }
  return `crm_session=${match[1]}`;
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

describe("Paquete de seguridad (rate limit, cabeceras/CORS/CSRF, sesiones y 2FA TOTP)", () => {
  let db: D1Database;
  let env: Env;

  beforeEach(() => {
    db = createInMemoryD1();
    env = {
      DB: db,
      APP_PASSWORD: "mi-clave-super-segura",
      SESSION_SECRET: "secreto-hmac-pruebas",
    };
  });

  it("aplica rate limiting tras 5 fallos (429 con Retry-After), aísla por IP y limpia al iniciar sesión", async () => {
    for (let i = 0; i < 5; i++) {
      const fail = await req(env, "/api/auth/login", {
        method: "POST",
        headers: { "CF-Connecting-IP": "203.0.113.10" },
        body: JSON.stringify({ password: "incorrecta" }),
      });
      expect(fail.status).toBe(401);
    }

    // 6º intento desde la misma IP -> 429 con Retry-After
    const blocked = await req(env, "/api/auth/login", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.10" },
      body: JSON.stringify({ password: "mi-clave-super-segura" }),
    });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Otra IP no queda bloqueada y un login exitoso limpia sus intentos previos
    const failOther = await req(env, "/api/auth/login", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.20" },
      body: JSON.stringify({ password: "mal" }),
    });
    expect(failOther.status).toBe(401);

    const okOther = await req(env, "/api/auth/login", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.20" },
      body: JSON.stringify({ password: "mi-clave-super-segura" }),
    });
    expect(okOther.status).toBe(200);

    // Verificar que los intentos de 203.0.113.20 fueron limpiados
    const row = await db
      .prepare("SELECT COUNT(*) as c FROM login_attempts WHERE ip = ?")
      .bind("203.0.113.20")
      .first<{ c: number }>();
    expect(row?.c).toBe(0);
  });

  it("envía cabeceras defensivas (CSP, HSTS, X-Frame-Options, etc.), restringe CORS y rechaza mutaciones con Origin externo (403)", async () => {
    const res = await req(env, "/api/health", {
      headers: { Origin: "https://crm-personal.example.workers.dev" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("Permissions-Policy")).toContain("camera=()");
    expect(res.headers.get("Content-Security-Policy")).toContain(
      "frame-ancestors 'none'"
    );
    expect(res.headers.get("Strict-Transport-Security")).toContain(
      "max-age=31536000"
    );
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://crm-personal.example.workers.dev"
    );

    // Origen externo no recibe ACAO
    const evilCors = await req(env, "/api/health", {
      headers: { Origin: "https://evil.example.com" },
    });
    expect(evilCors.headers.get("Access-Control-Allow-Origin")).toBeNull();

    // Mutación desde Origin externo sin Bearer -> 403 anti-CSRF
    const loginRes = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password: "mi-clave-super-segura" }),
    });
    const cookie = extractSessionCookie(loginRes);

    const csrfRes = await req(env, "/api/contacts", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: "https://evil.example.com",
      },
      body: JSON.stringify({ name: "Atacante" }),
    });
    expect(csrfRes.status).toBe(403);
  });

  it("revoca inmediatamente todas las sesiones anteriores con POST /api/auth/logout-all", async () => {
    const login1 = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password: "mi-clave-super-segura" }),
    });
    const cookie1 = extractSessionCookie(login1);

    const login2 = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password: "mi-clave-super-segura" }),
    });
    const cookie2 = extractSessionCookie(login2);

    // Ambas sesiones funcionan antes de revocar
    expect((await req(env, "/api/contacts", { headers: { Cookie: cookie1 } })).status).toBe(200);
    expect((await req(env, "/api/contacts", { headers: { Cookie: cookie2 } })).status).toBe(200);

    // Revocar todas desde cookie1
    const revokeRes = await req(env, "/api/auth/logout-all", {
      method: "POST",
      headers: { Cookie: cookie1 },
    });
    expect(revokeRes.status).toBe(200);
    const revokeBody = (await revokeRes.json()) as { session_version: number };
    expect(revokeBody.session_version).toBe(2);

    // Tanto cookie1 como cookie2 quedan invalidadas -> 401
    expect((await req(env, "/api/contacts", { headers: { Cookie: cookie1 } })).status).toBe(401);
    expect((await req(env, "/api/contacts", { headers: { Cookie: cookie2 } })).status).toBe(401);
  });

  it("ejecuta el ciclo completo 2FA TOTP, códigos de respaldo de un solo uso y registro de eventos sin filtrar secretos", async () => {
    const loginRes = await req(env, "/api/auth/login", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.5", "CF-IPCountry": "VE" },
      body: JSON.stringify({ password: "mi-clave-super-segura" }),
    });
    const cookie = extractSessionCookie(loginRes);

    // 1. Setup TOTP
    const setupRes = await req(env, "/api/security/totp/setup", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(setupRes.status).toBe(200);
    const { secret, otpauth_uri } = (await setupRes.json()) as {
      secret: string;
      otpauth_uri: string;
    };
    expect(secret.length).toBeGreaterThanOrEqual(16);
    expect(otpauth_uri).toContain(`secret=${secret}`);

    // 2. Enable TOTP con código inválido -> 400
    const badEnable = await req(env, "/api/security/totp/enable", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({ code: "000000" }),
    });
    expect(badEnable.status).toBe(400);

    // Enable TOTP con código válido -> devuelve 6 códigos de respaldo
    const validCode = await generateTotpCode(secret);
    const enableRes = await req(env, "/api/security/totp/enable", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({ code: validCode }),
    });
    expect(enableRes.status).toBe(200);
    const { enabled, recovery_codes } = (await enableRes.json()) as {
      enabled: boolean;
      recovery_codes: string[];
    };
    expect(enabled).toBe(true);
    expect(recovery_codes).toHaveLength(6);

    // 3. Login solo con contraseña ahora pide requires_totp
    const step1Res = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password: "mi-clave-super-segura" }),
    });
    expect(step1Res.status).toBe(200);
    expect(await step1Res.json()).toEqual({
      authenticated: false,
      auth_enabled: true,
      requires_totp: true,
    });

    // 4. Login con TOTP válido -> autentica
    const totpLogin = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        password: "mi-clave-super-segura",
        totp_code: await generateTotpCode(secret),
      }),
    });
    expect(totpLogin.status).toBe(200);
    expect((await totpLogin.json()) as { authenticated: boolean }).toMatchObject({
      authenticated: true,
    });

    // 5. Login con código de respaldo -> funciona una vez y luego se rechaza
    const oneRecovery = recovery_codes[0];
    const recLogin1 = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        password: "mi-clave-super-segura",
        recovery_code: oneRecovery,
      }),
    });
    expect(recLogin1.status).toBe(200);

    const recLogin2 = await req(env, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        password: "mi-clave-super-segura",
        recovery_code: oneRecovery,
      }),
    });
    expect(recLogin2.status).toBe(401);

    // 6. Export JSON registra evento y /api/security/status no expone secretos
    await req(env, "/api/export/json", { headers: { Cookie: cookie } });

    const statusRes = await req(env, "/api/security/status", {
      headers: { Cookie: cookie },
    });
    expect(statusRes.status).toBe(200);
    const secText = await statusRes.text();
    expect(secText).not.toContain(secret);
    expect(secText).not.toContain("totp_secret");
    expect(secText).not.toContain("recovery_hashes");

    const secStatus = JSON.parse(secText) as {
      totp_enabled: boolean;
      recovery_codes_remaining: number;
      recent_events: Array<{ event_type: string }>;
    };
    expect(secStatus.totp_enabled).toBe(true);
    expect(secStatus.recovery_codes_remaining).toBe(5);

    const eventTypes = secStatus.recent_events.map((e) => e.event_type);
    expect(eventTypes).toContain("login_success");
    expect(eventTypes).toContain("login_failed");
    expect(eventTypes).toContain("totp_enabled");
    expect(eventTypes).toContain("export_json");

    // 7. Disable TOTP
    const disableRes = await req(env, "/api/security/totp/disable", {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({
        password: "mi-clave-super-segura",
        code: await generateTotpCode(secret),
      }),
    });
    expect(disableRes.status).toBe(200);
    expect(await disableRes.json()).toEqual({ enabled: false });
  });
});
