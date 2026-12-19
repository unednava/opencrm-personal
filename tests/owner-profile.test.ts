import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import type { CaptureProposal, Contact, ContactDetail, DashboardData, GraphData } from "../src/shared/types";

function createInMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const migrations = [
    "migrations/0001_init.sql",
    "migrations/0002_tasks.sql",
    "migrations/0003_finance.sql",
    "migrations/0004_security.sql",
    "migrations/0005_finance_monthly_goals.sql",
    "migrations/0006_owner_profile.sql",
    "migrations/0007_interactions_chat.sql",
    "migrations/0008_task_monsters_subtasks.sql",
    "migrations/0009_gifts_store.sql",
  ];
  for (const file of migrations) {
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

async function req(env: Env, path: string, init?: RequestInit): Promise<Response> {
  return app.request(
    path,
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.API_TOKEN ?? "test-owner-token"}`,
        ...(init?.headers ?? {}),
      },
      ...init,
    },
    env
  );
}

describe("Mi perfil (is_me) — 3 niveles, Dashboard, Captura y MCP", () => {
  let db: D1Database;
  let env: Env;

  beforeEach(() => {
    db = createInMemoryD1();
    env = { DB: db, API_TOKEN: "test-owner-token" };
  });

  async function createContact(payload: Record<string, unknown>): Promise<Contact> {
    const res = await req(env, "/api/contacts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { contact: Contact };
    return data.contact;
  }

  it("POST /api/contacts/:id/me marca, cambia garantizando unicidad, desmarca y devuelve 404", async () => {
    const alex = await createContact({ name: "Alex Noguera", circle: "Familia" });
    const ana = await createContact({ name: "Ana Pérez", circle: "Amigos" });

    // Marcar a Alex como Mi perfil
    const markRes = await req(env, `/api/contacts/${alex.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });
    expect(markRes.status).toBe(200);
    const markBody = (await markRes.json()) as { contact: Contact };
    expect(markBody.contact.is_me).toBe(true);

    // Cambiar a Ana -> debe desmarcar a Alex automáticamente (unicidad)
    const switchRes = await req(env, `/api/contacts/${ana.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });
    expect(switchRes.status).toBe(200);
    const switchBody = (await switchRes.json()) as { contact: Contact };
    expect(switchBody.contact.is_me).toBe(true);

    const alexCheck = await req(env, `/api/contacts/${alex.id}`);
    const alexDetail = (await alexCheck.json()) as { contact: ContactDetail };
    expect(alexDetail.contact.is_me).toBe(false);

    // Desmarcar a Ana
    const unmarkRes = await req(env, `/api/contacts/${ana.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: false }),
    });
    expect(unmarkRes.status).toBe(200);
    const unmarkBody = (await unmarkRes.json()) as { contact: Contact };
    expect(unmarkBody.contact.is_me).toBe(false);

    // 404 para contacto inexistente
    const notFound = await req(env, "/api/contacts/no-existe-123/me", {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });
    expect(notFound.status).toBe(404);
  });

  it("GET /api/me devuelve el contacto dueño y el conteo de tareas abiertas", async () => {
    // Sin perfil marcado aún
    const emptyRes = await req(env, "/api/me");
    expect(emptyRes.status).toBe(200);
    const emptyBody = (await emptyRes.json()) as {
      contact: Contact | null;
      open_tasks_count: number;
    };
    expect(emptyBody.contact).toBeNull();
    expect(emptyBody.open_tasks_count).toBe(0);

    const alex = await createContact({ name: "Alex Noguera", circle: "Familia" });
    await req(env, `/api/contacts/${alex.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });

    // Crear 2 tareas abiertas y 1 completada
    await req(env, "/api/tasks", {
      method: "POST",
      body: JSON.stringify({ title: "Llamar a mamá", status: "todo" }),
    });
    await req(env, "/api/tasks", {
      method: "POST",
      body: JSON.stringify({ title: "Comprar regalo", status: "in_progress" }),
    });
    await req(env, "/api/tasks", {
      method: "POST",
      body: JSON.stringify({ title: "Enviar correo", status: "done" }),
    });

    const res = await req(env, "/api/me");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      contact: Contact | null;
      open_tasks_count: number;
    };
    expect(body.contact?.id).toBe(alex.id);
    expect(body.contact?.is_me).toBe(true);
    expect(body.open_tasks_count).toBe(2);
  });

  it("GET /api/dashboard incluye me y excluye al dueño de alertas, cumpleaños y totales", async () => {
    const todayMmDd = new Date().toISOString().slice(5, 10);
    const alex = await createContact({
      name: "Alex Dueño",
      circle: "Familia",
      birthday: `1990-${todayMmDd}`,
      ideal_contact_frequency_days: 7,
    });
    const amigo = await createContact({
      name: "Carlos Amigo",
      circle: "Amigos",
      birthday: `1992-${todayMmDd}`,
      ideal_contact_frequency_days: 7,
    });

    await req(env, `/api/contacts/${alex.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });

    const dashRes = await req(env, "/api/dashboard");
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as DashboardData;

    expect(dash.me?.id).toBe(alex.id);
    expect(dash.me?.name).toBe("Alex Dueño");

    // Solo Carlos cuenta en total_contacts, círculos, cumpleaños y alertas
    expect(dash.stats.total_contacts).toBe(1);
    expect(dash.stats.by_circle.Familia).toBe(0);
    expect(dash.stats.by_circle.Amigos).toBe(1);
    expect(dash.upcoming_birthdays.map((b) => b.id)).toEqual([amigo.id]);
    expect(dash.follow_up_alerts.map((a) => a.id)).toEqual([amigo.id]);
  });

  it("GET /api/contacts, GET /api/contacts/:id y GET /api/graph exponen is_me, me_relation y me_id", async () => {
    const alex = await createContact({ name: "Alex", circle: "Familia" });
    const mama = await createContact({ name: "Carmen", circle: "Familia" });
    const pareja = await createContact({ name: "Valeria", circle: "Familia" });

    await req(env, `/api/contacts/${alex.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });

    // Carmen es Madre de Alex (contact_a = Carmen, contact_b = Alex)
    const rel1 = await req(env, "/api/relationships", {
      method: "POST",
      body: JSON.stringify({
        contact_a_id: mama.id,
        contact_b_id: alex.id,
        relation_type: "Madre",
      }),
    });
    expect(rel1.status).toBe(201);

    // Alex es Pareja de Valeria (contact_a = Alex, contact_b = Valeria)
    const rel2 = await req(env, "/api/relationships", {
      method: "POST",
      body: JSON.stringify({
        contact_a_id: alex.id,
        contact_b_id: pareja.id,
        relation_type: "Pareja",
      }),
    });
    expect(rel2.status).toBe(201);

    // GET /api/contacts
    const listRes = await req(env, "/api/contacts");
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { contacts: Contact[] };
    const listAlex = listBody.contacts.find((c) => c.id === alex.id);
    const listMama = listBody.contacts.find((c) => c.id === mama.id);
    const listPareja = listBody.contacts.find((c) => c.id === pareja.id);
    expect(listAlex?.is_me).toBe(true);
    expect(listAlex?.me_relation).toBeNull();
    expect(listMama?.me_relation).toBe("Madre");
    expect(listPareja?.me_relation).toBe("Pareja");

    // GET /api/contacts/:id
    const detailRes = await req(env, `/api/contacts/${mama.id}`);
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as { contact: ContactDetail };
    expect(detailBody.contact.is_me).toBe(false);
    expect(detailBody.contact.me_relation).toBe("Madre");

    // GET /api/graph
    const graphRes = await req(env, "/api/graph");
    expect(graphRes.status).toBe(200);
    const graphBody = (await graphRes.json()) as GraphData;
    expect(graphBody.me_id).toBe(alex.id);
    const graphAlex = graphBody.nodes.find((n) => n.id === alex.id);
    const graphMama = graphBody.nodes.find((n) => n.id === mama.id);
    expect(graphAlex?.is_me).toBe(true);
    expect(graphMama?.me_relation).toBe("Madre");
  });

  it("POST /api/capture/parse resuelve frases en primera persona según las relaciones del dueño", async () => {
    const alex = await createContact({ name: "Alex", circle: "Familia" });
    const mama = await createContact({ name: "Carmen Noguera", circle: "Familia" });
    const pareja = await createContact({ name: "Valeria Ruiz", circle: "Amigos" });

    await req(env, `/api/contacts/${alex.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });
    await req(env, "/api/relationships", {
      method: "POST",
      body: JSON.stringify({
        contact_a_id: mama.id,
        contact_b_id: alex.id,
        relation_type: "Madre",
      }),
    });
    await req(env, "/api/relationships", {
      method: "POST",
      body: JSON.stringify({
        contact_a_id: alex.id,
        contact_b_id: pareja.id,
        relation_type: "Pareja",
      }),
    });

    const parseMama = await req(env, "/api/capture/parse", {
      method: "POST",
      body: JSON.stringify({ text: "Hoy almorcé con mi mamá" }),
    });
    expect(parseMama.status).toBe(200);
    const propMama = (await parseMama.json()) as { proposal: CaptureProposal };
    expect(propMama.proposal.contact.mode).toBe("existing");
    expect(propMama.proposal.contact.id).toBe(mama.id);

    const parsePareja = await req(env, "/api/capture/parse", {
      method: "POST",
      body: JSON.stringify({ text: "Cené con mi pareja" }),
    });
    expect(parsePareja.status).toBe(200);
    const propPareja = (await parsePareja.json()) as { proposal: CaptureProposal };
    expect(propPareja.proposal.contact.mode).toBe("existing");
    expect(propPareja.proposal.contact.id).toBe(pareja.id);
  });

  it("MCP crm_get_me devuelve la ficha del dueño y sus relaciones", async () => {
    const alex = await createContact({ name: "Alex Dueño", circle: "Familia" });
    const mama = await createContact({ name: "Carmen Noguera", circle: "Familia" });

    await req(env, `/api/contacts/${alex.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });
    await req(env, "/api/relationships", {
      method: "POST",
      body: JSON.stringify({
        contact_a_id: mama.id,
        contact_b_id: alex.id,
        relation_type: "Madre",
      }),
    });

    const mcpRes = await req(env, "/mcp", {
      method: "POST",
      headers: {
        Authorization: "Bearer test-owner-token",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "crm_get_me",
          arguments: {},
        },
      }),
    });
    expect(mcpRes.status).toBe(200);
    const mcpBody = (await mcpRes.json()) as {
      result: { isError: boolean; content: Array<{ text: string }> };
    };
    expect(mcpBody.result.isError).toBe(false);
    const data = JSON.parse(mcpBody.result.content[0].text) as {
      contact: ContactDetail;
    };
    expect(data.contact.id).toBe(alex.id);
    expect(data.contact.is_me).toBe(true);
    expect(data.contact.relationships).toHaveLength(1);
    expect(data.contact.relationships[0].other_contact.id).toBe(mama.id);
  });

  it("GET /api/contacts/:meId agrega regalos de todos los contactos con autor y PATCH /api/gifts/:id permite reasignar contacto", async () => {
    const alex = await createContact({ name: "Alex Noguera", circle: "Familia" });
    const valeria = await createContact({ name: "Valeria Flores", circle: "Familia" });

    await req(env, `/api/contacts/${alex.id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me: true }),
    });

    // Regalo en la ficha de Valeria (Valeria me regaló un Peluche de Bulbasaur)
    const g1Res = await req(env, `/api/contacts/${valeria.id}/gifts`, {
      method: "POST",
      body: JSON.stringify({
        direction: "received",
        item: "Peluche de Bulbasaur",
        occasion: "Aniversario",
        status: "completed",
        price: 30,
      }),
    });
    expect(g1Res.status).toBe(201);

    // Regalo suelto en Mi perfil (sin contacto asignado todavía)
    const g2Res = await req(env, `/api/contacts/${alex.id}/gifts`, {
      method: "POST",
      body: JSON.stringify({
        direction: "received",
        item: "Audífonos",
        status: "idea",
      }),
    });
    expect(g2Res.status).toBe(201);
    const { gift: g2 } = (await g2Res.json()) as { gift: { id: string } };

    // Mi perfil reúne ambos regalos: el de Valeria con contact_name y el propio con contact_name null
    const meRes = await req(env, `/api/contacts/${alex.id}`);
    expect(meRes.status).toBe(200);
    const { contact: meDetail } = (await meRes.json()) as { contact: ContactDetail };
    expect(meDetail.gifts).toHaveLength(2);
    const fromValeria = meDetail.gifts.find((g) => g.item === "Peluche de Bulbasaur");
    const ownWishlist = meDetail.gifts.find((g) => g.item === "Audífonos");
    expect(fromValeria?.contact_id).toBe(valeria.id);
    expect(fromValeria?.contact_name).toBe("Valeria Flores");
    expect(fromValeria?.contact_circle).toBe("Familia");
    expect(ownWishlist?.contact_id).toBe(alex.id);
    expect(ownWishlist?.contact_name).toBeNull();

    // Reasignar el regalo suelto a Valeria y editar título/precio
    const patchRes = await req(env, `/api/gifts/${g2.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        contact_id: valeria.id,
        item: "Audífonos Bluetooth",
        direction: "given",
        status: "planned",
        price: 45,
      }),
    });
    expect(patchRes.status).toBe(200);
    const { gift: patched } = (await patchRes.json()) as {
      gift: { contact_id: string; item: string; direction: string; status: string; price: number };
    };
    expect(patched.contact_id).toBe(valeria.id);
    expect(patched.item).toBe("Audífonos Bluetooth");
    expect(patched.direction).toBe("given");
    expect(patched.status).toBe("planned");
    expect(patched.price).toBe(45);

    // Reasignar a un contacto inexistente devuelve 404
    const badPatch = await req(env, `/api/gifts/${g2.id}`, {
      method: "PATCH",
      body: JSON.stringify({ contact_id: "no-existe" }),
    });
    expect(badPatch.status).toBe(404);
  });

  it("POST y PATCH de interactions soportan speaker (me/contact) y pending_done", async () => {
    const valeria = await createContact({ name: "Valeria Flores", circle: "Familia" });

    // Crear nota dicha por el contacto (izquierda) con pendiente
    const createRes = await req(env, `/api/contacts/${valeria.id}/interactions`, {
      method: "POST",
      body: JSON.stringify({
        summary: "Quiere empezar un curso de fotografía en enero",
        channel: "En persona",
        date: "2026-12-13",
        speaker: "contact",
        pending_topics: "Buscar audífonos cómodos",
      }),
    });
    expect(createRes.status).toBe(201);
    const { interaction: created } = (await createRes.json()) as {
      interaction: { id: string; speaker: string; pending_done: boolean; pending_topics: string | null };
    };
    expect(created.speaker).toBe("contact");
    expect(created.pending_done).toBe(false);
    expect(created.pending_topics).toBe("Buscar audífonos cómodos");

    // Marcar pendiente como hecho y cambiar a speaker "me"
    const patchRes = await req(env, `/api/interactions/${created.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        pending_done: true,
        speaker: "me",
        summary: "Le confirmé la hora de la cena",
      }),
    });
    expect(patchRes.status).toBe(200);
    const { interaction: updated } = (await patchRes.json()) as {
      interaction: { speaker: string; pending_done: boolean; summary: string };
    };
    expect(updated.speaker).toBe("me");
    expect(updated.pending_done).toBe(true);
    expect(updated.summary).toBe("Le confirmé la hora de la cena");

    // GET /api/contacts/:id devuelve los campos normalizados
    const detailRes = await req(env, `/api/contacts/${valeria.id}`);
    expect(detailRes.status).toBe(200);
    const { contact: detail } = (await detailRes.json()) as { contact: ContactDetail };
    expect(detail.interactions).toHaveLength(1);
    expect(detail.interactions[0].speaker).toBe("me");
    expect(detail.interactions[0].pending_done).toBe(true);
  });
});
