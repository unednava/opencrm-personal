import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index";
import {
  daysLabel,
  formatBirthday,
  formatDate,
  formatDateShort,
  formatPrice,
  frequencyLabel,
  initials,
  monthLong,
  parseISODate,
  relativeToToday,
  todayISO,
} from "../src/client/lib/format";
import {
  avatarModeOf,
  isDataImageAvatar,
  isHttpAvatar,
  isImageAvatar,
} from "../src/client/lib/avatar";
import { parseHash, routeSection, routeToHash } from "../src/client/lib/routes";

/**
 * Lightweight D1Database adapter backed by Node's built-in in-memory SQLite (`node:sqlite`),
 * executing real SQL statements and enforcing foreign keys / CHECK constraints from 0001_init.sql.
 */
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

  function createStatement(sql: string, boundValues: SQLInputValue[] = []): D1PreparedStatement {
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
      async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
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

  const db: D1Database = {
    prepare(query: string) {
      return createStatement(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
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

  return db;
}

async function req(
  db: D1Database,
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
    { DB: db }
  );
}

describe("CRM Personal API — Fase 1", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createInMemoryD1();
  });

  describe("GET /api/health", () => {
    it("responde 200 con estado conectado cuando D1 está disponible", async () => {
      const res = await req(db, "/api/health");
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({
        ok: true,
        service: "crm-personal",
        db: "connected",
      });
    });

    it("responde 500 si la base de datos falla", async () => {
      const brokenDb = {
        prepare() {
          throw new Error("D1 connection failed");
        },
      } as unknown as D1Database;
      const res = await req(brokenDb, "/api/health");
      expect(res.status).toBe(500);
      const body = (await res.json()) as { ok: boolean; error: string };
      expect(body.ok).toBe(false);
      expect(body.error).toBe("Database unavailable");
    });
  });

  describe("Contacts CRUD y etiquetas (/api/contacts, /api/tags)", () => {
    it("rechaza crear un contacto sin nombre o con JSON inválido (400)", async () => {
      const invalidJsonRes = await app.request(
        "/api/contacts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{bad-json",
        },
        { DB: db }
      );
      expect(invalidJsonRes.status).toBe(400);

      const emptyNameRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "   ", circle: "Amigos" }),
      });
      expect(emptyNameRes.status).toBe(400);
      const errBody = (await emptyNameRes.json()) as { error: string };
      expect(errBody.error).toContain("obligatorio");
    });

    it("crea un contacto con etiquetas, normaliza duplicados y usa círculo 'Amigos' por defecto si es inválido", async () => {
      const createRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "  Elena Noguera ",
          nickname: " Mamá ",
          avatar: "💐",
          circle: "InvalidoCircle",
          birthday: "1965-12-05",
          phone: "+52 55 1234 5678",
          email: "elena@ejemplo.com",
          city: "Ciudad de México",
          how_we_met: "Familia",
          ideal_contact_frequency_days: "7.8",
          notes: "Notas iniciales",
          tags: ["Café", "  café ", "Familia", ""],
        }),
      });

      expect(createRes.status).toBe(201);
      const { contact } = (await createRes.json()) as {
        contact: {
          id: string;
          name: string;
          nickname: string;
          circle: string;
          ideal_contact_frequency_days: number;
          tags: Array<{ name: string }>;
        };
      };

      expect(contact.name).toBe("Elena Noguera");
      expect(contact.nickname).toBe("Mamá");
      expect(contact.circle).toBe("Amigos");
      expect(contact.ideal_contact_frequency_days).toBe(7);
      // Tags deduplicadas (insensible a mayúsculas al insertar en tags)
      expect(contact.tags.map((t) => t.name)).toEqual(["Café", "Familia"]);

      // Verificar conteo en /api/tags
      const tagsRes = await req(db, "/api/tags");
      expect(tagsRes.status).toBe(200);
      const { tags } = (await tagsRes.json()) as {
        tags: Array<{ name: string; count: number }>;
      };
      expect(tags).toHaveLength(2);
      expect(tags.find((t) => t.name === "Café")?.count).toBe(1);
    });

    it("filtra contactos por búsqueda (q), círculo y etiqueta, y previene inyección SQL en filtros", async () => {
      await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Carlos Méndez",
          nickname: "Charly",
          circle: "Amigos",
          city: "Guadalajara",
          notes: "Toca guitarra jazz",
          tags: ["Música", "Tech"],
        }),
      });
      await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Diego Rojas",
          circle: "Trabajo",
          city: "Monterrey",
          notes: "Arquitecto cloud",
          tags: ["Tech"],
        }),
      });

      // Filtro por búsqueda q
      const qRes = await req(db, "/api/contacts?q=Guadalajara");
      const qData = (await qRes.json()) as { contacts: Array<{ name: string }> };
      expect(qData.contacts).toHaveLength(1);
      expect(qData.contacts[0].name).toBe("Carlos Méndez");

      // Filtro por círculo
      const circleRes = await req(db, "/api/contacts?circle=Trabajo");
      const circleData = (await circleRes.json()) as {
        contacts: Array<{ name: string }>;
      };
      expect(circleData.contacts).toHaveLength(1);
      expect(circleData.contacts[0].name).toBe("Diego Rojas");

      // Filtro por etiqueta (case-insensitive)
      const tagRes = await req(db, "/api/contacts?tag=música");
      const tagData = (await tagRes.json()) as {
        contacts: Array<{ name: string }>;
      };
      expect(tagData.contacts).toHaveLength(1);
      expect(tagData.contacts[0].name).toBe("Carlos Méndez");

      // Intento de SQL Injection en parámetro q
      const sqliRes = await req(
        db,
        `/api/contacts?q=${encodeURIComponent("' OR 1=1 --")}`
      );
      expect(sqliRes.status).toBe(200);
      const sqliData = (await sqliRes.json()) as { contacts: unknown[] };
      expect(sqliData.contacts).toHaveLength(0);
    });

    it("actualiza un contacto existente con PATCH, valida nombre vacío y devuelve 404 si no existe", async () => {
      const createRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Sofía Herrera",
          circle: "Amigos",
          city: "CDMX",
          tags: ["Café"],
        }),
      });
      const { contact } = (await createRes.json()) as { contact: { id: string } };

      // 400 si se intenta vaciar el nombre
      const badPatch = await req(db, `/api/contacts/${contact.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "   " }),
      });
      expect(badPatch.status).toBe(400);

      // Actualización parcial válida
      const patchRes = await req(db, `/api/contacts/${contact.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          city: "Oaxaca",
          circle: "Familia",
          tags: ["Viajes", "Fotografía"],
        }),
      });
      expect(patchRes.status).toBe(200);
      const { contact: updated } = (await patchRes.json()) as {
        contact: {
          name: string;
          city: string;
          circle: string;
          tags: Array<{ name: string }>;
        };
      };
      expect(updated.name).toBe("Sofía Herrera");
      expect(updated.city).toBe("Oaxaca");
      expect(updated.circle).toBe("Familia");
      expect(updated.tags.map((t) => t.name)).toEqual(["Fotografía", "Viajes"]);

      // 404 para ID inexistente
      const notFoundRes = await req(db, "/api/contacts/non-existent", {
        method: "PATCH",
        body: JSON.stringify({ city: "Puebla" }),
      });
      expect(notFoundRes.status).toBe(404);
    });
  });

  describe("Sub-recursos: Gustos, Regalos, Charlas, Relaciones y ON DELETE CASCADE", () => {
    it("gestiona gustos (preferences), regalos (gifts), charlas (interactions) y actualiza last_contact_at", async () => {
      const cRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Mateo Noguera",
          circle: "Familia",
          last_contact_at: "2026-11-10",
        }),
      });
      const { contact } = (await cRes.json()) as { contact: { id: string } };

      // 1. Preferencias: validación 400 y creación 201
      const badPref = await req(
        db,
        `/api/contacts/${contact.id}/preferences`,
        {
          method: "POST",
          body: JSON.stringify({ category: "Deportes", value: "" }),
        }
      );
      expect(badPref.status).toBe(400);

      const prefRes = await req(
        db,
        `/api/contacts/${contact.id}/preferences`,
        {
          method: "POST",
          body: JSON.stringify({
            category: "Deportes",
            value: "Fórmula 1",
            notes: "Fan de Ferrari",
          }),
        }
      );
      expect(prefRes.status).toBe(201);
      const { preference } = (await prefRes.json()) as {
        preference: { id: string; category: string; value: string };
      };
      expect(preference.value).toBe("Fórmula 1");

      // 2. Regalos: validación 400, creación 201, actualización PATCH y precio negativo ignorado a null
      const badGift = await req(db, `/api/contacts/${contact.id}/gifts`, {
        method: "POST",
        body: JSON.stringify({ direction: "given", item: "  " }),
      });
      expect(badGift.status).toBe(400);

      const giftRes = await req(db, `/api/contacts/${contact.id}/gifts`, {
        method: "POST",
        body: JSON.stringify({
          direction: "given",
          item: "Gorra Ferrari",
          occasion: "Cumpleaños",
          status: "idea",
          price: -50,
        }),
      });
      expect(giftRes.status).toBe(201);
      const { gift } = (await giftRes.json()) as {
        gift: { id: string; status: string; price: number | null };
      };
      expect(gift.status).toBe("idea");
      expect(gift.price).toBeNull();

      const patchGiftRes = await req(db, `/api/gifts/${gift.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed", price: 850.5 }),
      });
      expect(patchGiftRes.status).toBe(200);
      const { gift: updatedGift } = (await patchGiftRes.json()) as {
        gift: { status: string; price: number };
      };
      expect(updatedGift.status).toBe("completed");
      expect(updatedGift.price).toBe(850.5);

      // 3. Charlas (Interactions): actualiza last_contact_at sólo si la fecha es más reciente
      const olderInteractionRes = await req(
        db,
        `/api/contacts/${contact.id}/interactions`,
        {
          method: "POST",
          body: JSON.stringify({
            date: "2026-11-01",
            channel: "Llamada",
            summary: "Charla anterior",
          }),
        }
      );
      expect(olderInteractionRes.status).toBe(201);

      let detailRes = await req(db, `/api/contacts/${contact.id}`);
      let detailBody = (await detailRes.json()) as {
        contact: { last_contact_at: string };
      };
      expect(detailBody.contact.last_contact_at).toBe("2026-11-10");

      const newerInteractionRes = await req(
        db,
        `/api/contacts/${contact.id}/interactions`,
        {
          method: "POST",
          body: JSON.stringify({
            date: "2026-11-25",
            channel: "WhatsApp",
            summary: "Vimos la carrera",
            pending_topics: "Pasarle link de boletos",
          }),
        }
      );
      expect(newerInteractionRes.status).toBe(201);
      const { interaction } = (await newerInteractionRes.json()) as {
        interaction: { id: string };
      };

      detailRes = await req(db, `/api/contacts/${contact.id}`);
      detailBody = (await detailRes.json()) as {
        contact: { last_contact_at: string };
      };
      expect(detailBody.contact.last_contact_at).toBe("2026-11-25");

      // PATCH interaction
      const patchInterRes = await req(
        db,
        `/api/interactions/${interaction.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ summary: "Vimos el GP de Las Vegas" }),
        }
      );
      expect(patchInterRes.status).toBe(200);
    });

    it("valida relaciones consigo mismo (400), contactos inexistentes (404) y elimina en cascada al borrar contacto", async () => {
      const aRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Persona A", circle: "Familia" }),
      });
      const bRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Persona B", circle: "Amigos" }),
      });
      const { contact: contactA } = (await aRes.json()) as {
        contact: { id: string };
      };
      const { contact: contactB } = (await bRes.json()) as {
        contact: { id: string };
      };

      // Relación consigo mismo -> 400
      const selfRel = await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: contactA.id,
          contact_b_id: contactA.id,
          relation_type: "Clon",
        }),
      });
      expect(selfRel.status).toBe(400);

      // Relación con contacto inexistente -> 404
      const missingRel = await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: contactA.id,
          contact_b_id: "id-fantasma",
          relation_type: "Amigo",
        }),
      });
      expect(missingRel.status).toBe(404);

      // Relación válida -> 201
      const validRel = await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: contactA.id,
          contact_b_id: contactB.id,
          relation_type: "Primos",
          notes: "Familia materna",
        }),
      });
      expect(validRel.status).toBe(201);

      // Agregar preferencia, regalo y charla a Persona A para verificar ON DELETE CASCADE
      await req(db, `/api/contacts/${contactA.id}/preferences`, {
        method: "POST",
        body: JSON.stringify({ category: "Comida", value: "Tacos" }),
      });
      await req(db, `/api/contacts/${contactA.id}/gifts`, {
        method: "POST",
        body: JSON.stringify({ direction: "given", item: "Libro" }),
      });
      await req(db, `/api/contacts/${contactA.id}/interactions`, {
        method: "POST",
        body: JSON.stringify({ summary: "Café rápido" }),
      });

      // Verificar en ficha de Persona B que aparece la relación con Persona A
      const detailBBefore = await req(db, `/api/contacts/${contactB.id}`);
      const bodyBBefore = (await detailBBefore.json()) as {
        contact: { relationships: Array<{ other_contact: { id: string } }> };
      };
      expect(bodyBBefore.contact.relationships).toHaveLength(1);
      expect(bodyBBefore.contact.relationships[0].other_contact.id).toBe(
        contactA.id
      );

      // Eliminar Persona A
      const delRes = await req(db, `/api/contacts/${contactA.id}`, {
        method: "DELETE",
      });
      expect(delRes.status).toBe(200);

      // Confirmar 404 al volver a borrar o consultar
      const delAgain = await req(db, `/api/contacts/${contactA.id}`, {
        method: "DELETE",
      });
      expect(delAgain.status).toBe(404);

      // Verificar que las relaciones de Persona B quedaron limpias por ON DELETE CASCADE
      const detailBAfter = await req(db, `/api/contacts/${contactB.id}`);
      const bodyBAfter = (await detailBAfter.json()) as {
        contact: { relationships: unknown[] };
      };
      expect(bodyBAfter.contact.relationships).toHaveLength(0);
    });
  });

  describe("GET /api/dashboard (Panel Hoy: cumpleaños, alertas de seguimiento y pendientes)", () => {
    it("calcula cumpleaños próximos (<= 30 días, incluyendo formato --MM-DD), alertas de seguimiento y temas pendientes", async () => {
      const now = new Date();
      const inFiveDays = new Date(now.getTime() + 5 * 86_400_000);
      const inFortyDays = new Date(now.getTime() + 40 * 86_400_000);
      const twentyDaysAgo = new Date(now.getTime() - 20 * 86_400_000)
        .toISOString()
        .slice(0, 10);

      const bdaySoon = `1990-${String(inFiveDays.getUTCMonth() + 1).padStart(2, "0")}-${String(inFiveDays.getUTCDate()).padStart(2, "0")}`;
      const bdayNoYear = `--${String(inFiveDays.getUTCMonth() + 1).padStart(2, "0")}-${String(inFiveDays.getUTCDate()).padStart(2, "0")}`;
      const bdayFar = `1985-${String(inFortyDays.getUTCMonth() + 1).padStart(2, "0")}-${String(inFortyDays.getUTCDate()).padStart(2, "0")}`;

      // Contacto 1: Cumple en 5 días y está atrasado (frecuencia 7, último contacto hace 20 días)
      const c1Res = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Cumpleañero Atrasado",
          circle: "Familia",
          birthday: bdaySoon,
          ideal_contact_frequency_days: 7,
          last_contact_at: twentyDaysAgo,
        }),
      });
      const { contact: c1 } = (await c1Res.json()) as { contact: { id: string } };

      // Contacto 2: Cumple sin año (--MM-DD) en 5 días y nunca contactado con frecuencia ideal 14
      await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Sin Año Nunca Contactado",
          circle: "Amigos",
          birthday: bdayNoYear,
          ideal_contact_frequency_days: 14,
        }),
      });

      // Contacto 3: Cumple en 40 días (fuera de ventana de 30 días)
      await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Cumple Lejano",
          circle: "Trabajo",
          birthday: bdayFar,
        }),
      });

      // Registrar charla con tema pendiente pero sin actualizar last_contact_at a hoy (usando fecha hace 20 días)
      await req(db, `/api/contacts/${c1.id}/interactions`, {
        method: "POST",
        body: JSON.stringify({
          date: twentyDaysAgo,
          channel: "Llamada",
          summary: "Nos pusimos al día",
          pending_topics: "Enviar receta de pozole",
        }),
      });

      const dashRes = await req(db, "/api/dashboard");
      expect(dashRes.status).toBe(200);
      const dash = (await dashRes.json()) as {
        stats: {
          total_contacts: number;
          by_circle: Record<string, number>;
          overdue_count: number;
          upcoming_birthdays_count: number;
        };
        upcoming_birthdays: Array<{
          name: string;
          days_until: number;
          turning_age: number | null;
        }>;
        follow_up_alerts: Array<{
          name: string;
          days_overdue: number;
          days_since_contact: number | null;
        }>;
        pending_topics: Array<{
          contact_name: string;
          pending_topics: string;
        }>;
      };

      expect(dash.stats.total_contacts).toBe(3);
      expect(dash.stats.by_circle).toEqual({
        Familia: 1,
        Amigos: 1,
        Conocidos: 0,
        Trabajo: 1,
      });

      // Sólo los 2 cumpleaños dentro de 30 días
      expect(dash.upcoming_birthdays).toHaveLength(2);
      const withYear = dash.upcoming_birthdays.find(
        (b) => b.name === "Cumpleañero Atrasado"
      );
      const withoutYear = dash.upcoming_birthdays.find(
        (b) => b.name === "Sin Año Nunca Contactado"
      );
      expect(withYear?.days_until).toBe(5);
      expect(withYear?.turning_age).toBeGreaterThan(0);
      expect(withoutYear?.days_until).toBe(5);
      expect(withoutYear?.turning_age).toBeNull();

      // Alertas de seguimiento: ambos atrasados
      expect(dash.follow_up_alerts).toHaveLength(2);
      const alert1 = dash.follow_up_alerts.find(
        (a) => a.name === "Cumpleañero Atrasado"
      );
      expect(alert1?.days_since_contact).toBe(20);
      expect(alert1?.days_overdue).toBe(13);

      // Temas pendientes
      expect(dash.pending_topics).toHaveLength(1);
      expect(dash.pending_topics[0].pending_topics).toBe(
        "Enviar receta de pozole"
      );
    });

    it("ignora fechas de cumpleaños imposibles en el calendario (ej. 2026-02-31, 1990-04-31, --02-30)", async () => {
      await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Fecha Imposible Feb",
          circle: "Amigos",
          birthday: "2026-02-31",
        }),
      });
      await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Fecha Imposible Abr",
          circle: "Amigos",
          birthday: "1990-04-31",
        }),
      });
      await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Sin Año Imposible",
          circle: "Amigos",
          birthday: "--02-30",
        }),
      });

      const dashRes = await req(db, "/api/dashboard");
      expect(dashRes.status).toBe(200);
      const dash = (await dashRes.json()) as {
        upcoming_birthdays: unknown[];
      };
      expect(dash.upcoming_birthdays).toHaveLength(0);
    });
  });

  describe("Ajustes de cierre de Fase 1 y Fase 2 (Backend: duplicados, recálculo de charlas, avatares, grafo y exportación)", () => {
    it("rechaza relaciones duplicadas tanto en orden directo (A-B) como inverso (B-A) con 409 Conflict", async () => {
      const aRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Ana", circle: "Familia" }),
      });
      const bRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Beto", circle: "Amigos" }),
      });
      const { contact: a } = (await aRes.json()) as { contact: { id: string } };
      const { contact: b } = (await bRes.json()) as { contact: { id: string } };

      const first = await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: a.id,
          contact_b_id: b.id,
          relation_type: "Hermanos",
        }),
      });
      expect(first.status).toBe(201);

      const dupDirect = await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: a.id,
          contact_b_id: b.id,
          relation_type: "Amigos",
        }),
      });
      expect(dupDirect.status).toBe(409);

      const dupReverse = await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: b.id,
          contact_b_id: a.id,
          relation_type: "Colegas",
        }),
      });
      expect(dupReverse.status).toBe(409);
    });

    it("recalcula last_contact_at al eliminar la charla más reciente (y lo deja en null si no quedan charlas)", async () => {
      const cRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Laura Campos", circle: "Conocidos" }),
      });
      const { contact } = (await cRes.json()) as { contact: { id: string } };

      const i1Res = await req(db, `/api/contacts/${contact.id}/interactions`, {
        method: "POST",
        body: JSON.stringify({
          date: "2026-10-10",
          summary: "Primera charla",
        }),
      });
      const { interaction: i1 } = (await i1Res.json()) as {
        interaction: { id: string };
      };

      const i2Res = await req(db, `/api/contacts/${contact.id}/interactions`, {
        method: "POST",
        body: JSON.stringify({
          date: "2026-11-20",
          summary: "Segunda charla más reciente",
        }),
      });
      const { interaction: i2 } = (await i2Res.json()) as {
        interaction: { id: string };
      };

      // Confirmar que last_contact_at es 2026-11-20
      let detailRes = await req(db, `/api/contacts/${contact.id}`);
      let detail = (await detailRes.json()) as {
        contact: { last_contact_at: string | null };
      };
      expect(detail.contact.last_contact_at).toBe("2026-11-20");

      // Eliminar la charla más reciente (2026-11-20) -> debe retroceder a 2026-10-10
      const del2 = await req(db, `/api/interactions/${i2.id}`, {
        method: "DELETE",
      });
      expect(del2.status).toBe(200);

      detailRes = await req(db, `/api/contacts/${contact.id}`);
      detail = (await detailRes.json()) as {
        contact: { last_contact_at: string | null };
      };
      expect(detail.contact.last_contact_at).toBe("2026-10-10");

      // Eliminar la única charla restante -> debe quedar en null
      const del1 = await req(db, `/api/interactions/${i1.id}`, {
        method: "DELETE",
      });
      expect(del1.status).toBe(200);

      detailRes = await req(db, `/api/contacts/${contact.id}`);
      detail = (await detailRes.json()) as {
        contact: { last_contact_at: string | null };
      };
      expect(detail.contact.last_contact_at).toBeNull();
    });

    it("valida avatares en POST y PATCH /api/contacts (permite emoji, http/https y data:image base64 seguro; rechaza XSS, SVG y >250 KB)", async () => {
      const validDataUrl =
        "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";

      // 1. Crear con data:image/webp válido
      const okDataRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Con Foto",
          circle: "Amigos",
          avatar: validDataUrl,
        }),
      });
      expect(okDataRes.status).toBe(201);
      const { contact } = (await okDataRes.json()) as {
        contact: { id: string; avatar: string };
      };
      expect(contact.avatar).toBe(validDataUrl);

      // 2. Actualizar a URL https:// válida
      const okUrlRes = await req(db, `/api/contacts/${contact.id}`, {
        method: "PATCH",
        body: JSON.stringify({ avatar: "https://ejemplo.com/avatar.png" }),
      });
      expect(okUrlRes.status).toBe(200);

      // 3. Rechazar javascript: URL (POST y PATCH)
      const jsUrlPost = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Malicioso JS",
          circle: "Amigos",
          avatar: "javascript:alert(1)",
        }),
      });
      expect(jsUrlPost.status).toBe(400);

      const jsUrlPatch = await req(db, `/api/contacts/${contact.id}`, {
        method: "PATCH",
        body: JSON.stringify({ avatar: "javascript:alert(document.cookie)" }),
      });
      expect(jsUrlPatch.status).toBe(400);

      // 4. Rechazar data:text/html y data:image/svg+xml (vectores XSS)
      const htmlDataRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Malicioso HTML",
          circle: "Amigos",
          avatar: "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
        }),
      });
      expect(htmlDataRes.status).toBe(400);

      const svgDataRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Malicioso SVG",
          circle: "Amigos",
          avatar:
            "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj48L3N2Zz4=",
        }),
      });
      expect(svgDataRes.status).toBe(400);

      // 5. Rechazar payload data:image > 250 KB
      const hugeDataUrl =
        "data:image/png;base64," + "A".repeat(250_005);
      const hugeRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Foto Gigante",
          circle: "Amigos",
          avatar: hugeDataUrl,
        }),
      });
      expect(hugeRes.status).toBe(400);

      // 6. Rechazar texto arbitrario de más de 32 caracteres que no sea URL ni data:image
      const longTextRes = await req(db, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Texto Largo",
          circle: "Amigos",
          avatar: "x".repeat(40),
        }),
      });
      expect(longTextRes.status).toBe(400);
    });

    it("GET /api/graph devuelve { nodes, edges } con relation_count exacto e incluye contactos sin relaciones", async () => {
      // Base vacía
      const emptyGraphRes = await req(db, "/api/graph");
      expect(emptyGraphRes.status).toBe(200);
      expect(await emptyGraphRes.json()).toEqual({ nodes: [], edges: [] });

      // Crear 3 contactos: A, B y C (C sin relaciones)
      const cA = (await (
        await req(db, "/api/contacts", {
          method: "POST",
          body: JSON.stringify({
            name: "Elena",
            nickname: "Mamá",
            circle: "Familia",
            city: "CDMX",
          }),
        })
      ).json()) as { contact: { id: string } };
      const cB = (await (
        await req(db, "/api/contacts", {
          method: "POST",
          body: JSON.stringify({
            name: "Mateo",
            circle: "Familia",
            city: "CDMX",
          }),
        })
      ).json()) as { contact: { id: string } };
      const cC = (await (
        await req(db, "/api/contacts", {
          method: "POST",
          body: JSON.stringify({
            name: "Diego",
            circle: "Trabajo",
            city: "Monterrey",
          }),
        })
      ).json()) as { contact: { id: string } };

      await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: cA.contact.id,
          contact_b_id: cB.contact.id,
          relation_type: "Madre / Hijo",
          notes: "Familia directa",
        }),
      });

      const graphRes = await req(db, "/api/graph");
      expect(graphRes.status).toBe(200);
      const graph = (await graphRes.json()) as {
        nodes: Array<{ id: string; name: string; relation_count: number }>;
        edges: Array<{
          source: string;
          target: string;
          relation_type: string;
          notes: string | null;
        }>;
      };

      expect(graph.nodes).toHaveLength(3);
      expect(graph.edges).toHaveLength(1);
      expect(graph.edges[0]).toMatchObject({
        source: cA.contact.id,
        target: cB.contact.id,
        relation_type: "Madre / Hijo",
        notes: "Familia directa",
      });

      const nodeA = graph.nodes.find((n) => n.id === cA.contact.id);
      const nodeB = graph.nodes.find((n) => n.id === cB.contact.id);
      const nodeC = graph.nodes.find((n) => n.id === cC.contact.id);
      expect(nodeA?.relation_count).toBe(1);
      expect(nodeB?.relation_count).toBe(1);
      expect(nodeC?.relation_count).toBe(0);
    });

    it("GET /api/export/json y GET /api/export/markdown exportan datos completos con cabeceras de descarga y soportan base vacía", async () => {
      // 1. Base vacía
      const emptyJsonRes = await req(db, "/api/export/json");
      expect(emptyJsonRes.status).toBe(200);
      expect(emptyJsonRes.headers.get("Content-Type")).toContain(
        "application/json"
      );
      expect(emptyJsonRes.headers.get("Content-Disposition")).toMatch(
        /^attachment; filename="crm-personal-\d{4}-\d{2}-\d{2}\.json"$/
      );
      const emptyBundle = (await emptyJsonRes.json()) as {
        version: string;
        stats: Record<string, number>;
        contacts: unknown[];
      };
      expect(emptyBundle.version).toBe("1.4");
      expect(emptyBundle.stats).toMatchObject({
        contacts: 0,
        tags: 0,
        preferences: 0,
        gifts: 0,
        interactions: 0,
        relationships: 0,
        tasks: 0,
        subscriptions: 0,
        debts: 0,
      });
      expect(emptyBundle.contacts).toEqual([]);

      const emptyMdRes = await req(db, "/api/export/markdown");
      expect(emptyMdRes.status).toBe(200);
      expect(emptyMdRes.headers.get("Content-Type")).toContain("text/markdown");
      expect(emptyMdRes.headers.get("Content-Disposition")).toMatch(
        /^attachment; filename="crm-personal-\d{4}-\d{2}-\d{2}\.md"$/
      );
      const emptyMd = await emptyMdRes.text();
      expect(emptyMd).toContain("# CRM Personal — Exportación");
      expect(emptyMd).toContain("0 contactos");

      // 2. Poblar datos completos (contactos, tags, gustos, regalos, charlas, relaciones)
      const c1 = (await (
        await req(db, "/api/contacts", {
          method: "POST",
          body: JSON.stringify({
            name: "Elena Noguera",
            nickname: "Mamá",
            circle: "Familia",
            city: "Ciudad de México",
            birthday: "1965-12-05",
            notes: "Hablar los domingos",
            tags: ["Familia", "CDMX"],
          }),
        })
      ).json()) as { contact: { id: string } };

      const c2 = (await (
        await req(db, "/api/contacts", {
          method: "POST",
          body: JSON.stringify({
            name: "Mateo Noguera",
            circle: "Familia",
          }),
        })
      ).json()) as { contact: { id: string } };

      await req(db, `/api/contacts/${c1.contact.id}/preferences`, {
        method: "POST",
        body: JSON.stringify({
          category: "Comida",
          value: "Pozole verde",
          notes: "Sin picante",
        }),
      });
      await req(db, `/api/contacts/${c1.contact.id}/gifts`, {
        method: "POST",
        body: JSON.stringify({
          direction: "given",
          item: "Orquídea blanca",
          occasion: "Día de las Madres",
          status: "completed",
          price: 650,
        }),
      });
      await req(db, `/api/contacts/${c1.contact.id}/interactions`, {
        method: "POST",
        body: JSON.stringify({
          date: "2026-11-15",
          channel: "Llamada",
          summary: "Platicamos de la cena",
          pending_topics: "Confirmar horario",
        }),
      });
      await req(db, "/api/relationships", {
        method: "POST",
        body: JSON.stringify({
          contact_a_id: c1.contact.id,
          contact_b_id: c2.contact.id,
          relation_type: "Madre / Hijo",
        }),
      });

      const fullJsonRes = await req(db, "/api/export/json");
      const fullBundle = (await fullJsonRes.json()) as {
        stats: Record<string, number>;
        contacts: Array<{
          id: string;
          tags: Array<{ name: string }>;
          preferences: Array<{ value: string }>;
          gifts: Array<{ item: string }>;
          interactions: Array<{ summary: string }>;
          relationships: Array<{
            relation_type: string;
            other_contact?: { name: string };
          }>;
        }>;
      };

      expect(fullBundle.stats).toMatchObject({
        contacts: 2,
        tags: 2,
        preferences: 1,
        gifts: 1,
        interactions: 1,
        relationships: 1,
        tasks: 0,
        subscriptions: 0,
        debts: 0,
      });

      const exportedElena = fullBundle.contacts.find(
        (c) => c.id === c1.contact.id
      );
      expect(exportedElena?.tags.map((t) => t.name)).toEqual([
        "CDMX",
        "Familia",
      ]);
      expect(exportedElena?.preferences[0].value).toBe("Pozole verde");
      expect(exportedElena?.gifts[0].item).toBe("Orquídea blanca");
      expect(exportedElena?.interactions[0].summary).toBe(
        "Platicamos de la cena"
      );
      expect(exportedElena?.relationships[0].other_contact?.name).toBe(
        "Mateo Noguera"
      );

      const fullMdRes = await req(db, "/api/export/markdown");
      const fullMd = await fullMdRes.text();
      expect(fullMd).toContain("## Familia (2)");
      expect(fullMd).toContain('### Elena Noguera ("Mamá")');
      expect(fullMd).toContain("Pozole verde (Sin picante)");
      expect(fullMd).toContain("[Dado] Orquídea blanca");
      expect(fullMd).toContain("Platicamos de la cena — *Pendiente:* Confirmar horario");
      expect(fullMd).toContain("Madre / Hijo con Mateo Noguera");
    });
  });
});

describe("Utilidades de Frontend (format y routes)", () => {
  it("formatea fechas, cumpleaños, precios, frecuencias e iniciales correctamente", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("2026-11-15")).toBe("15 nov 2026");
    expect(formatDateShort("2026-11-15")).toBe("15 nov");
    expect(formatBirthday("1965-12-05")).toBe("5 dic 1965");
    expect(formatBirthday("--12-05")).toBe("5 dic");
    expect(parseISODate("invalid")).toBeNull();

    expect(frequencyLabel(null)).toBe("Sin frecuencia definida");
    expect(frequencyLabel(1)).toBe("Cada día");
    expect(frequencyLabel(7)).toBe("Cada semana");
    expect(frequencyLabel(14)).toBe("Cada 2 semanas");
    expect(frequencyLabel(30)).toBe("Cada mes");
    expect(frequencyLabel(10)).toBe("Cada 10 días");

    expect(daysLabel(0)).toBe("Hoy");
    expect(daysLabel(1)).toBe("Mañana");
    expect(daysLabel(5)).toBe("En 5 días");

    expect(formatPrice(null)).toBeNull();
    expect(formatPrice(650)).toContain("650");

    expect(initials("Elena Noguera")).toBe("EN");
    expect(initials("Sofía")).toBe("SO");
    expect(initials("   ")).toBe("?");

    expect(monthLong(0)).toBe("enero");
    expect(monthLong(11)).toBe("diciembre");

    const today = todayISO();
    expect(relativeToToday(today)).toEqual({ label: "Hoy", days: 0 });
    expect(relativeToToday(null)).toEqual({ label: "Sin registro", days: null });
  });

  it("convierte rutas y hashes de navegación (#/hoy, #/directorio, #/mapa, #/persona/:id)", () => {
    expect(parseHash("")).toEqual({ name: "hoy" });
    expect(parseHash("#/hoy")).toEqual({ name: "hoy" });
    expect(parseHash("#/directorio")).toEqual({ name: "directorio" });
    expect(parseHash("#/mapa")).toEqual({ name: "mapa" });
    expect(parseHash("#/persona/c-mama")).toEqual({
      name: "persona",
      id: "c-mama",
    });

    expect(routeToHash({ name: "hoy" })).toBe("#/hoy");
    expect(routeToHash({ name: "directorio" })).toBe("#/directorio");
    expect(routeToHash({ name: "mapa" })).toBe("#/mapa");
    expect(routeToHash({ name: "persona", id: "c-mama" })).toBe(
      "#/persona/c-mama"
    );
    expect(routeSection({ name: "mapa" })).toBe("mapa");
    expect(routeSection({ name: "persona", id: "c-mama" })).toBe("persona");
  });

  it("clasifica y valida modos de avatar en el cliente (photo, link, emoji) y rechaza esquemas peligrosos", () => {
    const sampleDataUrl =
      "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";

    expect(isDataImageAvatar(sampleDataUrl)).toBe(true);
    expect(isDataImageAvatar("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isDataImageAvatar("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);

    expect(isHttpAvatar("https://ejemplo.com/foto.jpg")).toBe(true);
    expect(isHttpAvatar("http://ejemplo.com/foto.png")).toBe(true);
    expect(isHttpAvatar("javascript:alert(1)")).toBe(false);

    expect(isImageAvatar(sampleDataUrl)).toBe(true);
    expect(isImageAvatar("https://ejemplo.com/foto.jpg")).toBe(true);
    expect(isImageAvatar("🎸")).toBe(false);
    expect(isImageAvatar(null)).toBe(false);

    expect(avatarModeOf(sampleDataUrl)).toBe("photo");
    expect(avatarModeOf("https://ejemplo.com/foto.jpg")).toBe("link");
    expect(avatarModeOf("💐")).toBe("emoji");
    expect(avatarModeOf(null)).toBe("avatar");
  });
});
