import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  timingSafeEqualString,
  verifySessionToken,
} from "../src/worker/auth";
import type { CaptureProposal } from "../src/shared/types";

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
      async first<T = Record<string, unknown>>(
        colName?: string
      ): Promise<T | null> {
        const prepared = sqlite.prepare(sql);
        const row = prepared.get(...boundValues) as
          | Record<string, unknown>
          | undefined;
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
      async raw<T = unknown[]>(options?: {
        columnNames?: boolean;
      }): Promise<T[]> {
        const prepared = sqlite.prepare(sql);
        const rows = prepared.all(...boundValues) as Record<string, unknown>[];
        if (options?.columnNames && rows.length > 0) {
          const cols = Object.keys(rows[0]);
          const values = rows.map((r) => cols.map((c) => r[c]));
          return [cols, ...values] as unknown as T[];
        }
        return rows.map((r) => Object.values(r)) as unknown as T[];
      },
    };
    return stmt;
  }

  return {
    prepare(query: string) {
      return createStatement(query);
    },
    async batch<T = unknown>(
      statements: D1PreparedStatement[]
    ): Promise<D1Result<T>[]> {
      const out: D1Result<T>[] = [];
      for (const s of statements) {
        out.push(await s.all<T>());
      }
      return out;
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
    withSession() {
      return this as unknown as D1DatabaseSession;
    },
  };
}

async function reqWithEnv(
  env: Env,
  path: string,
  init?: RequestInit
): Promise<Response> {
  return app.request(
    path,
    {
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      ...init,
    },
    env
  );
}

describe("CRM Personal — Fase 3: Seguridad, MCP y Captura en Lenguaje Natural", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createInMemoryD1();
  });

  describe("1. Seguridad y Autenticación (/api/auth/* y middleware /api/*)", () => {
    it("compara secretos en tiempo constante y verifica tokens HMAC-SHA256 rechazando tokens manipulados o expirados", async () => {
      expect(await timingSafeEqualString("mi-clave-123", "mi-clave-123")).toBe(
        true
      );
      expect(await timingSafeEqualString("mi-clave-123", "mi-clave-124")).toBe(
        false
      );
      expect(await timingSafeEqualString("corto", "mucho-mas-largo")).toBe(
        false
      );

      const env = { APP_PASSWORD: "super-password-secreta" };
      const token = await createSessionToken(env);
      expect(await verifySessionToken(token, env)).toBe(true);

      // Falla con otra contraseña/secreto
      expect(
        await verifySessionToken(token, { APP_PASSWORD: "otra-password" })
      ).toBe(false);

      // Falla si se altera la firma o la fecha de expiración
      const [expStr, nonce, sig] = token.split(".");
      expect(
        await verifySessionToken(`${Number(expStr) + 3600}.${nonce}.${sig}`, env)
      ).toBe(false);
      expect(
        await verifySessionToken(
          `${expStr}.${nonce}.${sig.slice(0, -2)}00`,
          env
        )
      ).toBe(false);

      // Falla si el token ya expiró
      const expiredExp = Math.floor(Date.now() / 1000) - 10;
      const expiredToken = `${expiredExp}.${nonce}.${sig}`;
      expect(await verifySessionToken(expiredToken, env)).toBe(false);
      expect(await verifySessionToken(undefined, env)).toBe(false);
      expect(await verifySessionToken("malformed.token", env)).toBe(false);
    });

    it("opera en modo local abierto cuando APP_PASSWORD no está configurada", async () => {
      const env: Env = { DB: db };
      const statusRes = await reqWithEnv(env, "/api/auth/status");
      expect(statusRes.status).toBe(200);
      expect(await statusRes.json()).toEqual({
        auth_enabled: false,
        authenticated: true,
        mcp_token_configured: false,
        ai_enabled: false,
        totp_enabled: false,
        passkey_enabled: false,
      });

      const contactsRes = await reqWithEnv(env, "/api/contacts");
      expect(contactsRes.status).toBe(200);
    });

    it("protege todas las rutas /api/* (salvo /api/health y /api/auth/*) cuando APP_PASSWORD está activa, emite cookie HttpOnly/SameSite/Secure y soporta Bearer token", async () => {
      const env: Env = {
        DB: db,
        APP_PASSWORD: "clave-personal-segura",
        API_TOKEN: "token-ia-secreto",
      };

      // 1. /api/health y /api/auth/status siguen públicos
      const healthRes = await reqWithEnv(env, "/api/health");
      expect(healthRes.status).toBe(200);

      const statusAnon = await reqWithEnv(env, "/api/auth/status");
      expect(statusAnon.status).toBe(200);
      expect(await statusAnon.json()).toEqual({
        auth_enabled: true,
        authenticated: false,
        mcp_token_configured: true,
        ai_enabled: false,
        totp_enabled: false,
        passkey_enabled: false,
      });

      // 2. Cualquier otra ruta /api/* sin cookie ni Bearer -> 401
      for (const protectedPath of [
        "/api/dashboard",
        "/api/contacts",
        "/api/tags",
        "/api/graph",
        "/api/export/json",
        "/api/export/markdown",
      ]) {
        const unauthRes = await reqWithEnv(env, protectedPath);
        expect(unauthRes.status).toBe(401);
      }

      // 3. Login con contraseña vacía (400) o incorrecta (401)
      const emptyLogin = await reqWithEnv(env, "/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "" }),
      });
      expect(emptyLogin.status).toBe(400);

      const badLogin = await reqWithEnv(env, "/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "incorrecta" }),
      });
      expect(badLogin.status).toBe(401);

      // 4. Login correcto sobre HTTPS -> emite cookie firmada con HttpOnly, SameSite=Lax, Secure
      const okLogin = await app.request(
        "https://crm.ejemplo.com/api/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: "clave-personal-segura" }),
        },
        env
      );
      expect(okLogin.status).toBe(200);
      const setCookieHeader = okLogin.headers.get("Set-Cookie") ?? "";
      expect(setCookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);
      expect(setCookieHeader).toContain("HttpOnly");
      expect(setCookieHeader).toContain("SameSite=Lax");
      expect(setCookieHeader).toContain("Secure");

      const cookiePair = setCookieHeader.split(";")[0];

      // 5. Acceso con cookie válida -> 200
      const authedContacts = await reqWithEnv(env, "/api/contacts", {
        headers: { Cookie: cookiePair },
      });
      expect(authedContacts.status).toBe(200);

      // 6. Acceso con cookie manipulada -> 401
      const tamperedContacts = await reqWithEnv(env, "/api/contacts", {
        headers: { Cookie: `${cookiePair}tampered` },
      });
      expect(tamperedContacts.status).toBe(401);

      // 7. Acceso a /api/* con Authorization: Bearer <API_TOKEN> válido -> 200
      const bearerContacts = await reqWithEnv(env, "/api/contacts", {
        headers: { Authorization: "Bearer token-ia-secreto" },
      });
      expect(bearerContacts.status).toBe(200);

      const badBearerContacts = await reqWithEnv(env, "/api/contacts", {
        headers: { Authorization: "Bearer token-falso" },
      });
      expect(badBearerContacts.status).toBe(401);

      // 8. Logout limpia la cookie
      const logoutRes = await reqWithEnv(env, "/api/auth/logout", {
        method: "POST",
        headers: { Cookie: cookiePair },
      });
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.headers.get("Set-Cookie")).toContain("Max-Age=0");
    });
  });

  describe("2. Servidor MCP (GET/POST /mcp)", () => {
    it("exige Bearer API_TOKEN cuando está configurado, o sesión válida cuando sólo APP_PASSWORD está configurada", async () => {
      // Caso A: API_TOKEN configurado -> exige Bearer token (incluso si trae cookie web)
      const envWithToken: Env = {
        DB: db,
        APP_PASSWORD: "pass",
        API_TOKEN: "mcp-secret-token",
      };
      const sessionToken = await createSessionToken(envWithToken);

      const noAuthGet = await reqWithEnv(envWithToken, "/mcp");
      expect(noAuthGet.status).toBe(401);

      const cookieOnlyPost = await reqWithEnv(envWithToken, "/mcp", {
        method: "POST",
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionToken}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      });
      expect(cookieOnlyPost.status).toBe(401);

      const wrongBearerPost = await reqWithEnv(envWithToken, "/mcp", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-token" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      });
      expect(wrongBearerPost.status).toBe(401);

      const validBearerGet = await reqWithEnv(envWithToken, "/mcp", {
        headers: { Authorization: "Bearer mcp-secret-token" },
      });
      expect(validBearerGet.status).toBe(200);
      const info = (await validBearerGet.json()) as {
        name: string;
        tools_count: number;
      };
      expect(info.name).toBe("crm-personal-mcp");
      expect(info.tools_count).toBe(19);

      // Caso B: Sólo APP_PASSWORD configurada (sin API_TOKEN) -> exige cookie de sesión válida
      const envOnlyPass: Env = {
        DB: db,
        APP_PASSWORD: "pass-only",
      };
      const anonMcp = await reqWithEnv(envOnlyPass, "/mcp");
      expect(anonMcp.status).toBe(401);

      const passCookie = await createSessionToken(envOnlyPass);
      const cookieMcp = await reqWithEnv(envOnlyPass, "/mcp", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${passCookie}` },
      });
      expect(cookieMcp.status).toBe(200);
    });

    it("implementa JSON-RPC 2.0 completo: initialize, ping, notifications/initialized (202), tools/list (9 tools), tools/call y códigos de error (-32700, -32600, -32601, -32602)", async () => {
      const env: Env = {
        DB: db,
        APP_PASSWORD: "web-password",
        API_TOKEN: "mcp-token-123",
      };
      const authHeaders = { Authorization: "Bearer mcp-token-123" };

      async function rpc(payload: unknown) {
        return reqWithEnv(env, "/mcp", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify(payload),
        });
      }

      // 1. JSON malformado -> 400 (-32700)
      const parseErrRes = await app.request(
        "/mcp",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...authHeaders,
          },
          body: "{broken-json",
        },
        env
      );
      expect(parseErrRes.status).toBe(400);
      const parseErrBody = (await parseErrRes.json()) as {
        error: { code: number };
      };
      expect(parseErrBody.error.code).toBe(-32700);

      // 2. Request JSON-RPC inválido -> 400 (-32600)
      const invalidReqRes = await rpc({ jsonrpc: "1.0", id: 1 });
      expect(invalidReqRes.status).toBe(400);
      const invalidReqBody = (await invalidReqRes.json()) as {
        error: { code: number };
      };
      expect(invalidReqBody.error.code).toBe(-32600);

      // 3. initialize
      const initRes = await rpc({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
      });
      expect(initRes.status).toBe(200);
      const initBody = (await initRes.json()) as {
        result: { serverInfo: { name: string } };
      };
      expect(initBody.result.serverInfo.name).toBe("crm-personal-mcp");

      // 4. notifications/initialized -> 202 sin cuerpo
      const notifRes = await rpc({
        jsonrpc: "2.0",
        method: "notifications/initialized",
      });
      expect(notifRes.status).toBe(202);
      expect(await notifRes.text()).toBe("");

      // 5. ping
      const pingRes = await rpc({ jsonrpc: "2.0", id: 2, method: "ping" });
      expect(pingRes.status).toBe(200);
      expect(await pingRes.json()).toEqual({
        jsonrpc: "2.0",
        id: 2,
        result: {},
      });

      // 6. tools/list -> 9 herramientas
      const listRes = await rpc({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/list",
      });
      const listBody = (await listRes.json()) as {
        result: { tools: Array<{ name: string }> };
      };
      expect(listBody.result.tools).toHaveLength(19);

      // 7. Método desconocido -> -32601
      const unknownMethodRes = await rpc({
        jsonrpc: "2.0",
        id: 4,
        method: "resources/list",
      });
      const unknownMethodBody = (await unknownMethodRes.json()) as {
        error: { code: number };
      };
      expect(unknownMethodBody.error.code).toBe(-32601);

      // 8. Herramienta desconocida -> -32602
      const unknownToolRes = await rpc({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "crm_drop_database", arguments: {} },
      });
      const unknownToolBody = (await unknownToolRes.json()) as {
        error: { code: number };
      };
      expect(unknownToolBody.error.code).toBe(-32602);

      // 9. Ejecutar las 9 herramientas MCP verificando reenvío de autorización a /api/*
      async function callTool(name: string, args: Record<string, unknown>) {
        const r = await rpc({
          jsonrpc: "2.0",
          id: name,
          method: "tools/call",
          params: { name, arguments: args },
        });
        expect(r.status).toBe(200);
        const b = (await r.json()) as {
          result: { isError: boolean; content: Array<{ text: string }> };
        };
        return {
          isError: b.result.isError,
          data: JSON.parse(b.result.content[0].text),
        };
      }

      // 9.1 crm_create_contact (2 contactos)
      const created1 = await callTool("crm_create_contact", {
        name: "Sofía Herrera",
        nickname: "Sofi",
        circle: "Amigos",
        city: "CDMX",
        tags: ["Café"],
      });
      expect(created1.isError).toBe(false);
      const sofiaId = created1.data.contact.id as string;

      const created2 = await callTool("crm_create_contact", {
        name: "Laura Campos",
        circle: "Conocidos",
      });
      expect(created2.isError).toBe(false);
      const lauraId = created2.data.contact.id as string;

      // 9.2 crm_search_contacts
      const search = await callTool("crm_search_contacts", {
        q: "Sofi",
        circle: "Amigos",
        tag: "Café",
      });
      expect(search.isError).toBe(false);
      expect(search.data.contacts).toHaveLength(1);

      // 9.3 crm_log_interaction
      const logged = await callTool("crm_log_interaction", {
        contact_id: sofiaId,
        channel: "WhatsApp",
        summary: "Quedamos de ir por café",
        pending_topics: "Confirmar cafetería",
      });
      expect(logged.isError).toBe(false);

      // 9.4 crm_add_preference
      const pref = await callTool("crm_add_preference", {
        contact_id: sofiaId,
        category: "Bebida",
        value: "Café V60",
      });
      expect(pref.isError).toBe(false);

      // 9.5 crm_add_gift
      const gift = await callTool("crm_add_gift", {
        contact_id: sofiaId,
        direction: "given",
        item: "Granos de café Oaxaca",
        status: "idea",
      });
      expect(gift.isError).toBe(false);

      // 9.6 crm_add_relationship
      const rel = await callTool("crm_add_relationship", {
        contact_a_id: sofiaId,
        contact_b_id: lauraId,
        relation_type: "Amigas",
      });
      expect(rel.isError).toBe(false);

      // 9.7 crm_get_contact (por nombre/apodo sin pasar ID)
      const gotByName = await callTool("crm_get_contact", { name: "Sofía" });
      expect(gotByName.isError).toBe(false);
      expect(gotByName.data.contact.id).toBe(sofiaId);
      expect(gotByName.data.contact.preferences).toHaveLength(1);
      expect(gotByName.data.contact.gifts).toHaveLength(1);
      expect(gotByName.data.contact.interactions).toHaveLength(1);
      expect(gotByName.data.contact.relationships).toHaveLength(1);

      // 9.8 crm_dashboard
      const dash = await callTool("crm_dashboard", {});
      expect(dash.isError).toBe(false);
      expect(dash.data.stats.total_contacts).toBe(2);

      // 9.9 crm_quick_capture (dry_run y guardado real)
      const dryCapture = await callTool("crm_quick_capture", {
        text: "Hoy hablé por teléfono con Sofía, le encanta el té matcha, pendiente pasarle foto.",
        dry_run: true,
      });
      expect(dryCapture.isError).toBe(false);
      expect(dryCapture.data.proposal.contact.id).toBe(sofiaId);

      const savedCapture = await callTool("crm_quick_capture", {
        text: "Hoy hablé por teléfono con Sofía, le encanta el té matcha, pendiente pasarle foto.",
      });
      expect(savedCapture.isError).toBe(false);
      expect(savedCapture.data.result.contact_id).toBe(sofiaId);
      expect(savedCapture.data.result.created_preferences_count).toBe(1);
    });
  });

  describe("3. Captura en Lenguaje Natural (/api/capture/parse y /api/capture/apply)", () => {
    it("valida notas vacías o >2000 caracteres con 400", async () => {
      const env: Env = { DB: db };

      const emptyRes = await reqWithEnv(env, "/api/capture/parse", {
        method: "POST",
        body: JSON.stringify({ text: "   " }),
      });
      expect(emptyRes.status).toBe(400);

      const tooLongRes = await reqWithEnv(env, "/api/capture/parse", {
        method: "POST",
        body: JSON.stringify({ text: "a".repeat(2001) }),
      });
      expect(tooLongRes.status).toBe(400);
    });

    it("extrae con el analizador local (rules): contacto existente (sin acentos o por apodo), contacto nuevo, canal, fecha, pendientes, gustos y regalos", async () => {
      const env: Env = { DB: db };

      // Crear contacto existente con acento y apodo
      const cRes = await reqWithEnv(env, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Sofía Herrera",
          nickname: "Sofi",
          circle: "Amigos",
        }),
      });
      const { contact: sofia } = (await cRes.json()) as {
        contact: { id: string };
      };

      // 1. Nota mencionando a "Sofia" (sin tilde), canal WhatsApp, fecha ayer, gusto, alergia, regalo dado, idea de regalo y tema pendiente
      const parseExistingRes = await reqWithEnv(env, "/api/capture/parse", {
        method: "POST",
        body: JSON.stringify({
          text: "Ayer hablé por WhatsApp con Sofia sobre su cumpleaños. Le encanta el café de Oaxaca, es alérgica a las nueces. Le regalé un libro de fotografía, idea de regalo: una taza térmica. Pendiente: mandarle la ruta del Ajusco.",
        }),
      });
      expect(parseExistingRes.status).toBe(200);
      const { proposal: p1 } = (await parseExistingRes.json()) as {
        proposal: CaptureProposal;
      };

      expect(p1.source).toBe("rules");
      expect(p1.contact.mode).toBe("existing");
      expect(p1.contact.id).toBe(sofia.id);
      expect(p1.interaction.channel).toBe("WhatsApp");
      expect(p1.interaction.pending_topics).toContain(
        "mandarle la ruta del Ajusco"
      );
      expect(p1.preferences).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            category: "Bebida",
            value: "café de Oaxaca",
          }),
          expect.objectContaining({
            category: "Alergias",
            value: "nueces",
          }),
        ])
      );
      expect(p1.gifts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            direction: "given",
            item: "libro de fotografía",
            status: "completed",
          }),
          expect.objectContaining({
            direction: "given",
            item: "taza térmica",
            status: "idea",
          }),
        ])
      );

      // 2. Nota de contacto nuevo del círculo Trabajo con ciudad y fecha explícita
      const parseNewRes = await reqWithEnv(env, "/api/capture/parse", {
        method: "POST",
        body: JSON.stringify({
          text: "El 2026-11-20 en la oficina conocí a Roberto Gómez, vive en Monterrey. Hablamos por videollamada en Zoom. Le gusta el ciclismo de ruta. Me regaló una libreta.",
        }),
      });
      expect(parseNewRes.status).toBe(200);
      const { proposal: p2 } = (await parseNewRes.json()) as {
        proposal: CaptureProposal;
      };

      expect(p2.contact.mode).toBe("new");
      expect(p2.contact.name).toBe("Roberto Gómez");
      expect(p2.contact.circle).toBe("Trabajo");
      expect(p2.contact.city).toBe("Monterrey");
      expect(p2.interaction.date).toBe("2026-11-20");
      expect(p2.interaction.channel).toBe("Video");
      expect(p2.preferences).toEqual([
        { category: "Deportes", value: "ciclismo de ruta", notes: null },
      ]);
      expect(p2.gifts).toEqual([
        {
          direction: "received",
          item: "libreta",
          occasion: null,
          status: "completed",
        },
      ]);
    });

    it("usa Workers AI cuando env.AI devuelve JSON válido y hace fallback limpio a rules si env.AI falla o devuelve texto no-JSON", async () => {
      // 1. Mock de Workers AI devolviendo JSON estructurado válido
      const envWithValidAi: Env = {
        DB: db,
        AI: {
          async run() {
            return {
              response: JSON.stringify({
                contact_name: "Valeria Soto",
                circle: "Familia",
                city: "Guadalajara",
                interaction: {
                  date: "2026-11-26",
                  channel: "Llamada",
                  summary: "Platicamos sobre la cena familiar",
                  pending_topics: "Confirmar postre",
                },
                preferences: [
                  {
                    category: "Comida",
                    value: "Pay de limón",
                    notes: "Casero",
                  },
                ],
                gifts: [
                  {
                    direction: "given",
                    item: "Bufanda tejida",
                    occasion: "Navidad",
                    status: "planned",
                  },
                ],
              }),
            };
          },
        },
      };

      const aiRes = await reqWithEnv(envWithValidAi, "/api/capture/parse", {
        method: "POST",
        body: JSON.stringify({
          text: "Llamé a mi prima Valeria Soto de Guadalajara para ver lo de la cena.",
        }),
      });
      expect(aiRes.status).toBe(200);
      const { proposal: aiProp } = (await aiRes.json()) as {
        proposal: CaptureProposal;
      };
      expect(aiProp.source).toBe("workers-ai");
      expect(aiProp.contact).toEqual({
        mode: "new",
        id: null,
        name: "Valeria Soto",
        circle: "Familia",
        city: "Guadalajara",
      });
      expect(aiProp.interaction.channel).toBe("Llamada");
      expect(aiProp.interaction.pending_topics).toBe("Confirmar postre");
      expect(aiProp.preferences[0]).toEqual({
        category: "Comida",
        value: "Pay de limón",
        notes: "Casero",
      });
      expect(aiProp.gifts[0]).toEqual({
        direction: "given",
        item: "Bufanda tejida",
        occasion: "Navidad",
        status: "planned",
      });

      // 2. Mock de Workers AI que lanza excepción -> fallback limpio a "rules"
      const envWithThrowingAi: Env = {
        DB: db,
        AI: {
          async run() {
            throw new Error("Workers AI quota exceeded");
          },
        },
      };
      const fallbackRes1 = await reqWithEnv(
        envWithThrowingAi,
        "/api/capture/parse",
        {
          method: "POST",
          body: JSON.stringify({
            text: "Hoy conocí a Mario Luna, le gusta el jazz.",
          }),
        }
      );
      expect(fallbackRes1.status).toBe(200);
      const { proposal: fbProp1 } = (await fallbackRes1.json()) as {
        proposal: CaptureProposal;
      };
      expect(fbProp1.source).toBe("rules");
      expect(fbProp1.contact.name).toBe("Mario Luna");

      // 3. Mock de Workers AI que devuelve texto sin JSON -> fallback limpio a "rules"
      const envWithGarbageAi: Env = {
        DB: db,
        AI: {
          async run() {
            return { response: "Lo siento, no puedo procesar eso." };
          },
        },
      };
      const fallbackRes2 = await reqWithEnv(
        envWithGarbageAi,
        "/api/capture/parse",
        {
          method: "POST",
          body: JSON.stringify({
            text: "Hoy conocí a Mario Luna, le gusta el jazz.",
          }),
        }
      );
      expect(fallbackRes2.status).toBe(200);
      const { proposal: fbProp2 } = (await fallbackRes2.json()) as {
        proposal: CaptureProposal;
      };
      expect(fbProp2.source).toBe("rules");
    });

    it("aplica propuestas en POST /api/capture/apply para contacto nuevo y existente, actualiza last_contact_at y valida errores", async () => {
      const env: Env = { DB: db };

      // 1. Validación 400 si falta propuesta o contacto nuevo sin nombre
      const badApply = await reqWithEnv(env, "/api/capture/apply", {
        method: "POST",
        body: JSON.stringify({}),
      });
      expect(badApply.status).toBe(400);

      const emptyNewName = await reqWithEnv(env, "/api/capture/apply", {
        method: "POST",
        body: JSON.stringify({
          proposal: {
            source: "rules",
            raw_text: "test",
            contact: {
              mode: "new",
              id: null,
              name: "   ",
              circle: "Amigos",
              city: null,
            },
            interaction: {
              include: false,
              date: "2026-11-26",
              channel: "En persona",
              summary: "",
              pending_topics: null,
            },
            preferences: [],
            gifts: [],
          },
        }),
      });
      expect(emptyNewName.status).toBe(400);

      // 2. Validación 404 si mode="existing" apunta a un ID que no existe
      const missingExisting = await reqWithEnv(env, "/api/capture/apply", {
        method: "POST",
        body: JSON.stringify({
          proposal: {
            source: "rules",
            raw_text: "test",
            contact: {
              mode: "existing",
              id: "id-inexistente",
              name: "Fantasma",
              circle: "Amigos",
              city: null,
            },
            interaction: {
              include: false,
              date: "2026-11-26",
              channel: "En persona",
              summary: "",
              pending_topics: null,
            },
            preferences: [],
            gifts: [],
          },
        }),
      });
      expect(missingExisting.status).toBe(404);

      // 3. Aplicar propuesta creando contacto nuevo con charla, gusto y regalo
      const applyNewRes = await reqWithEnv(env, "/api/capture/apply", {
        method: "POST",
        body: JSON.stringify({
          proposal: {
            source: "rules",
            raw_text: "Nota de prueba",
            contact: {
              mode: "new",
              id: null,
              name: "Camila Ortega",
              circle: "Amigos",
              city: "Oaxaca",
            },
            interaction: {
              include: true,
              date: "2026-11-20",
              channel: "En persona",
              summary: "Tomamos mezcal en el centro",
              pending_topics: "Visitar su galería",
            },
            preferences: [
              { category: "Bebida", value: "Mezcal tobalá", notes: null },
            ],
            gifts: [
              {
                direction: "given",
                item: "Cerámica negra",
                occasion: "Cumpleaños",
                status: "idea",
              },
            ],
          } satisfies CaptureProposal,
        }),
      });
      expect(applyNewRes.status).toBe(201);
      const { result: rNew } = (await applyNewRes.json()) as {
        result: {
          contact_id: string;
          contact_name: string;
          created_contact: boolean;
          created_interaction_id: string | null;
          created_preferences_count: number;
          created_gifts_count: number;
        };
      };
      expect(rNew.created_contact).toBe(true);
      expect(rNew.contact_name).toBe("Camila Ortega");
      expect(rNew.created_interaction_id).toBeTruthy();
      expect(rNew.created_preferences_count).toBe(1);
      expect(rNew.created_gifts_count).toBe(1);

      // 4. Aplicar segunda propuesta sobre el contacto existente con fecha más reciente -> actualiza last_contact_at
      const applyExistingRes = await reqWithEnv(env, "/api/capture/apply", {
        method: "POST",
        body: JSON.stringify({
          proposal: {
            source: "rules",
            raw_text: "Segunda nota",
            contact: {
              mode: "existing",
              id: rNew.contact_id,
              name: "Camila Ortega",
              circle: "Amigos",
              city: null,
            },
            interaction: {
              include: true,
              date: "2026-11-26",
              channel: "WhatsApp",
              summary: "Confirmó la exposición del viernes",
              pending_topics: null,
            },
            preferences: [],
            gifts: [],
          } satisfies CaptureProposal,
        }),
      });
      expect(applyExistingRes.status).toBe(201);
      const { result: rExisting } = (await applyExistingRes.json()) as {
        result: { created_contact: boolean };
      };
      expect(rExisting.created_contact).toBe(false);

      const detailRes = await reqWithEnv(
        env,
        `/api/contacts/${rNew.contact_id}`
      );
      const { contact: camila } = (await detailRes.json()) as {
        contact: {
          last_contact_at: string;
          interactions: unknown[];
          preferences: unknown[];
          gifts: unknown[];
        };
      };
      expect(camila.last_contact_at).toBe("2026-11-26");
      expect(camila.interactions).toHaveLength(2);
      expect(camila.preferences).toHaveLength(1);
      expect(camila.gifts).toHaveLength(1);
    });
  });
});
