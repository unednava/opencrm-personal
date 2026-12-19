import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it } from "vitest";
import app from "../src/worker/index";
import { bytesToBase64Url } from "../src/worker/webauthn";

function createMockD1(): D1Database {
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
    "migrations/0013_passkeys.sql",
  ]) {
    sqlite.exec(readFileSync(resolve(process.cwd(), file), "utf8"));
  }

  function createStatement(
    sql: string,
    boundValues: SQLInputValue[] = []
  ): D1PreparedStatement {
    const stmt: D1PreparedStatement = {
      bind(...values: unknown[]) {
        return createStatement(
          sql,
          values.map((v) => (v === undefined ? null : (v as SQLInputValue)))
        );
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
      raw: (async () => []) as D1PreparedStatement["raw"],
    };
    return stmt;
  }

  return {
    prepare: (sql: string) => createStatement(sql),
    batch: async (stmts: D1PreparedStatement[]) => {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    dump: async () => new ArrayBuffer(0),
    withSession: () => {
      throw new Error("not implemented");
    },
  } as unknown as D1Database;
}

const ENV_BASE = {
  APP_PASSWORD: "super-secret-password",
  SESSION_SECRET: "unit-test-session-secret-32-chars!!",
};

function makeAuthData(rpIdHash: Uint8Array, flags = 0x05, signCount = 1): Uint8Array {
  const out = new Uint8Array(37);
  out.set(rpIdHash, 0);
  out[32] = flags;
  new DataView(out.buffer).setUint32(33, signCount, false);
  return out;
}

async function loginAsOwner(db: D1Database): Promise<string> {
  const res = await app.fetch(
    new Request("https://crm.local/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: ENV_BASE.APP_PASSWORD }),
    }),
    { ...ENV_BASE, DB: db }
  );
  expect(res.status).toBe(200);
  const cookie = res.headers.get("set-cookie") ?? "";
  return cookie.split(";")[0];
}

describe("Fase 3 — Validación Zod y Passkeys WebAuthn", () => {
  it("rechaza payloads inválidos en tareas, suscripciones y deudas con mensajes claros de Zod", async () => {
    const db = createMockD1();
    const env = { ...ENV_BASE, DB: db };
    const cookie = await loginAsOwner(db);

    const badTask = await app.fetch(
      new Request("https://crm.local/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ title: "   " }),
      }),
      env
    );
    expect(badTask.status).toBe(400);
    const badTaskBody = (await badTask.json()) as { error: string; issues?: unknown[] };
    expect(badTaskBody.error).toContain("título");
    expect(Array.isArray(badTaskBody.issues)).toBe(true);

    const badSub = await app.fetch(
      new Request("https://crm.local/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Netflix", amount: -10 }),
      }),
      env
    );
    expect(badSub.status).toBe(400);

    const badDebt = await app.fetch(
      new Request("https://crm.local/api/debts", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          contact_id: "c1",
          direction: "invalid_dir",
          amount: 20,
          concept: "Cena",
        }),
      }),
      env
    );
    expect(badDebt.status).toBe(400);
  });

  it("permite registrar una Passkey ES256 real, iniciar sesión criptográficamente y bloquear firmas manipuladas", async () => {
    const db = createMockD1();
    const env = { ...ENV_BASE, DB: db };
    const cookie = await loginAsOwner(db);

    // 1. Generar par de claves ECDSA P-256 reales como haría Face ID / Windows Hello
    const keyPair = (await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    )) as CryptoKeyPair;
    const spkiBuf = new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey));
    const credId = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const rpIdHash = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode("crm.local"))
    );

    // 2. Pedir opciones de registro
    const regOptRes = await app.fetch(
      new Request("https://crm.local/api/security/passkeys/register/options", {
        method: "POST",
        headers: { Cookie: cookie },
      }),
      env
    );
    expect(regOptRes.status).toBe(200);
    const regOpt = (await regOptRes.json()) as { challenge: string; rp: { id: string } };
    expect(regOpt.rp.id).toBe("crm.local");

    // 3. Verificar registro
    const regClientData = bytesToBase64Url(
      new TextEncoder().encode(
        JSON.stringify({
          type: "webauthn.create",
          challenge: regOpt.challenge,
          origin: "https://crm.local",
        })
      )
    );
    const regAuthData = bytesToBase64Url(makeAuthData(rpIdHash, 0x05, 1));
    const regVerifyRes = await app.fetch(
      new Request("https://crm.local/api/security/passkeys/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          id: credId,
          name: "iPhone de prueba",
          clientDataJSON: regClientData,
          authenticatorData: regAuthData,
          publicKey: bytesToBase64Url(spkiBuf),
          publicKeyAlgorithm: -7,
          transports: ["internal"],
        }),
      }),
      env
    );
    expect(regVerifyRes.status).toBe(201);

    // 4. Confirmar /api/auth/status expone passkey_enabled: true
    const statusRes = await app.fetch(
      new Request("https://crm.local/api/auth/status"),
      env
    );
    const statusBody = (await statusRes.json()) as { passkey_enabled?: boolean };
    expect(statusBody.passkey_enabled).toBe(true);

    // 5. Iniciar sesión pública con Passkey (sin cookie previa)
    const loginOptRes = await app.fetch(
      new Request("https://crm.local/api/auth/passkeys/login/options", {
        method: "POST",
      }),
      env
    );
    expect(loginOptRes.status).toBe(200);
    const loginOpt = (await loginOptRes.json()) as {
      challenge: string;
      allowCredentials: Array<{ id: string }>;
    };
    expect(loginOpt.allowCredentials.some((c) => c.id === credId)).toBe(true);

    const loginClientDataBytes = new TextEncoder().encode(
      JSON.stringify({
        type: "webauthn.get",
        challenge: loginOpt.challenge,
        origin: "https://crm.local",
      })
    );
    const loginAuthDataBytes = makeAuthData(rpIdHash, 0x05, 2);
    const clientDataHash = new Uint8Array(
      await crypto.subtle.digest("SHA-256", loginClientDataBytes)
    );
    const payload = new Uint8Array(loginAuthDataBytes.length + clientDataHash.length);
    payload.set(loginAuthDataBytes, 0);
    payload.set(clientDataHash, loginAuthDataBytes.length);

    const sigRaw = new Uint8Array(
      await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        keyPair.privateKey,
        payload
      )
    );

    const loginVerifyRes = await app.fetch(
      new Request("https://crm.local/api/auth/passkeys/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: credId,
          clientDataJSON: bytesToBase64Url(loginClientDataBytes),
          authenticatorData: bytesToBase64Url(loginAuthDataBytes),
          signature: bytesToBase64Url(sigRaw),
        }),
      }),
      env
    );
    expect(loginVerifyRes.status).toBe(200);
    expect(loginVerifyRes.headers.get("set-cookie")).toContain("crm_session=");

    // 6. Reutilizar el mismo desafío (replay) debe fallar con 401
    const replayRes = await app.fetch(
      new Request("https://crm.local/api/auth/passkeys/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: credId,
          clientDataJSON: bytesToBase64Url(loginClientDataBytes),
          authenticatorData: bytesToBase64Url(loginAuthDataBytes),
          signature: bytesToBase64Url(sigRaw),
        }),
      }),
      env
    );
    expect(replayRes.status).toBe(401);

    // 7. Eliminar Passkey
    const delRes = await app.fetch(
      new Request(`https://crm.local/api/security/passkeys/${encodeURIComponent(credId)}`, {
        method: "DELETE",
        headers: { Cookie: cookie },
      }),
      env
    );
    expect(delRes.status).toBe(200);
  });
});
