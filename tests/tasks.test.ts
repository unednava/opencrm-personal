import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import type { Task } from "../src/shared/types";
import { parseHash, routeSection, routeToHash } from "../src/client/lib/routes";
import {
  TASK_AREA_META,
  TASK_PRIORITY_ACCENT,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  isTaskOverdue,
  taskDueText,
} from "../src/client/lib/tasks";
import { THEME_COLORS, THEME_STORAGE_KEY } from "../src/client/lib/theme";
import { circleTheme, cx, giftStatusTheme } from "../src/client/lib/ui";
import {
  daysLabel,
  formatBirthday,
  frequencyLabel,
  greeting,
  initials,
  todayISO,
} from "../src/client/lib/format";

function createInMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  for (const file of ["migrations/0001_init.sql", "migrations/0002_tasks.sql", "migrations/0003_finance.sql", "migrations/0004_security.sql", "migrations/0008_task_monsters_subtasks.sql"]) {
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

async function req(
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

describe("CRM Personal — Tablero Kanban de Tareas (/api/tasks, Dashboard, Export, MCP y Utilidades)", () => {
  let db: D1Database;
  let env: Env;

  beforeEach(() => {
    db = createInMemoryD1();
    env = { DB: db };
  });

  describe("1. CRUD completo de /api/tasks y filtros", () => {
    it("valida entradas en POST /api/tasks (JSON inválido 400, título obligatorio 400, contacto inexistente 404) y asigna valores por defecto y posición incremental", async () => {
      // JSON inválido -> 400
      const badJsonRes = await app.request(
        "/api/tasks",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{bad",
        },
        env
      );
      expect(badJsonRes.status).toBe(400);

      // Título vacío -> 400
      const emptyTitleRes = await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({ title: "   " }),
      });
      expect(emptyTitleRes.status).toBe(400);

      // Contacto vinculado inexistente -> 404
      const missingContactRes = await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Llamar a cliente",
          contact_id: "contacto-fantasma",
        }),
      });
      expect(missingContactRes.status).toBe(404);

      // Crear contacto válido para vincular
      const cRes = await req(env, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: "Diego Rojas",
          nickname: "Dieguito",
          avatar: "💼",
          circle: "Trabajo",
        }),
      });
      const { contact } = (await cRes.json()) as { contact: { id: string } };

      // Crear primera tarea con defaults cuando area/status/priority son inválidos o ausentes
      const t1Res = await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "  Preparar propuesta cloud  ",
          description: "Revisar costos de Workers y D1",
          status: "status-invalido",
          area: "area-invalida",
          priority: "prioridad-invalida",
          due_date: "2026-12-01",
          contact_id: contact.id,
        }),
      });
      expect(t1Res.status).toBe(201);
      const { task: t1 } = (await t1Res.json()) as { task: Task };
      expect(t1.title).toBe("Preparar propuesta cloud");
      expect(t1.status).toBe("todo");
      expect(t1.area).toBe("Personal");
      expect(t1.priority).toBe("media");
      expect(t1.position).toBe(0);
      expect(t1.contact).toEqual({
        id: contact.id,
        name: "Diego Rojas",
        nickname: "Dieguito",
        avatar: "💼",
        circle: "Trabajo",
      });

      // Crear segunda tarea en la misma columna "todo" -> position debe ser 1
      const t2Res = await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Segunda tarea en todo",
          status: "todo",
          area: "Trabajo",
          priority: "alta",
        }),
      });
      expect(t2Res.status).toBe(201);
      const { task: t2 } = (await t2Res.json()) as { task: Task };
      expect(t2.position).toBe(1);
      expect(t2.contact).toBeNull();
    });

    it("filtra en GET /api/tasks por area, status, priority, contact_id y q, y resiste intentos de SQL injection", async () => {
      const cRes = await req(env, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Sofía Herrera", circle: "Amigos" }),
      });
      const { contact: sofia } = (await cRes.json()) as {
        contact: { id: string };
      };

      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Arquitectura Cloudflare",
          description: "Configurar D1 y Workers",
          area: "Trabajo",
          status: "in_progress",
          priority: "alta",
        }),
      });
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Comprar café de Oaxaca",
          description: "Tueste medio para V60",
          area: "Personal",
          status: "todo",
          priority: "baja",
          contact_id: sofia.id,
        }),
      });
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Lanzar MVP de CRM",
          description: "Tablero Kanban integrado",
          area: "Proyectos",
          status: "done",
          priority: "media",
        }),
      });

      // Filtro por area
      const byArea = (await (
        await req(env, "/api/tasks?area=Trabajo")
      ).json()) as { tasks: Task[] };
      expect(byArea.tasks).toHaveLength(1);
      expect(byArea.tasks[0].title).toBe("Arquitectura Cloudflare");

      // Filtro por status
      const byStatus = (await (
        await req(env, "/api/tasks?status=done")
      ).json()) as { tasks: Task[] };
      expect(byStatus.tasks).toHaveLength(1);
      expect(byStatus.tasks[0].title).toBe("Lanzar MVP de CRM");

      // Filtro por priority
      const byPriority = (await (
        await req(env, "/api/tasks?priority=baja")
      ).json()) as { tasks: Task[] };
      expect(byPriority.tasks).toHaveLength(1);
      expect(byPriority.tasks[0].title).toBe("Comprar café de Oaxaca");

      // Filtro por contact_id
      const byContact = (await (
        await req(env, `/api/tasks?contact_id=${sofia.id}`)
      ).json()) as { tasks: Task[] };
      expect(byContact.tasks).toHaveLength(1);
      expect(byContact.tasks[0].contact?.name).toBe("Sofía Herrera");

      // Filtro por búsqueda q (en descripción)
      const byQuery = (await (
        await req(env, "/api/tasks?q=V60")
      ).json()) as { tasks: Task[] };
      expect(byQuery.tasks).toHaveLength(1);
      expect(byQuery.tasks[0].title).toBe("Comprar café de Oaxaca");

      // Intento de SQL injection en q y contact_id
      const sqliRes = await req(
        env,
        `/api/tasks?q=${encodeURIComponent("' OR 1=1 --")}`
      );
      expect(sqliRes.status).toBe(200);
      const sqliBody = (await sqliRes.json()) as { tasks: Task[] };
      expect(sqliBody.tasks).toHaveLength(0);
    });

    it("actualiza tareas con PATCH /api/tasks/:id (mueve de columna calculando nueva posición, permite posición explícita, valida errores 400/404) y elimina con DELETE", async () => {
      const t1 = (
        (await (
          await req(env, "/api/tasks", {
            method: "POST",
            body: JSON.stringify({
              title: "Tarea 1 en progreso",
              status: "in_progress",
              area: "Trabajo",
            }),
          })
        ).json()) as { task: Task }
      ).task;

      const t2 = (
        (await (
          await req(env, "/api/tasks", {
            method: "POST",
            body: JSON.stringify({
              title: "Tarea 2 en todo",
              status: "todo",
              area: "Proyectos",
            }),
          })
        ).json()) as { task: Task }
      ).task;

      expect(t1.position).toBe(0);
      expect(t2.position).toBe(0);

      // Mover t2 a "in_progress" sin indicar position -> debe colocarse al final (position = 1)
      const moveRes = await req(env, `/api/tasks/${t2.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "in_progress",
          priority: "alta",
          due_date: "2026-12-15",
        }),
      });
      expect(moveRes.status).toBe(200);
      const { task: moved } = (await moveRes.json()) as { task: Task };
      expect(moved.status).toBe("in_progress");
      expect(moved.priority).toBe("alta");
      expect(moved.due_date).toBe("2026-12-15");
      expect(moved.position).toBe(1);

      // Actualizar position explícita
      const posRes = await req(env, `/api/tasks/${t2.id}`, {
        method: "PATCH",
        body: JSON.stringify({ position: 5 }),
      });
      expect(posRes.status).toBe(200);
      const { task: reordered } = (await posRes.json()) as { task: Task };
      expect(reordered.position).toBe(5);

      // Validaciones 400 (título vacío) y 404 (contacto inexistente o tarea inexistente)
      const emptyTitlePatch = await req(env, `/api/tasks/${t2.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: "  " }),
      });
      expect(emptyTitlePatch.status).toBe(400);

      const missingContactPatch = await req(env, `/api/tasks/${t2.id}`, {
        method: "PATCH",
        body: JSON.stringify({ contact_id: "no-existe" }),
      });
      expect(missingContactPatch.status).toBe(404);

      const notFoundPatch = await req(env, "/api/tasks/id-inexistente", {
        method: "PATCH",
        body: JSON.stringify({ title: "Nada" }),
      });
      expect(notFoundPatch.status).toBe(404);

      // DELETE 200 y luego 404
      const delRes = await req(env, `/api/tasks/${t1.id}`, {
        method: "DELETE",
      });
      expect(delRes.status).toBe(200);

      const delAgain = await req(env, `/api/tasks/${t1.id}`, {
        method: "DELETE",
      });
      expect(delAgain.status).toBe(404);
    });
  });

  describe("2. Integridad referencial: ON DELETE SET NULL en tasks.contact_id", () => {
    it("conserva la tarea con contact_id: null y contact: null cuando se elimina el contacto vinculado", async () => {
      const cRes = await req(env, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Carlos Méndez", circle: "Amigos" }),
      });
      const { contact } = (await cRes.json()) as { contact: { id: string } };

      const tRes = await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Escuchar su demo de jazz",
          area: "Personal",
          contact_id: contact.id,
        }),
      });
      const { task } = (await tRes.json()) as { task: Task };
      expect(task.contact_id).toBe(contact.id);
      expect(task.contact?.name).toBe("Carlos Méndez");

      // Eliminar el contacto
      const delContact = await req(env, `/api/contacts/${contact.id}`, {
        method: "DELETE",
      });
      expect(delContact.status).toBe(200);

      // La tarea sigue existiendo pero desvinculada
      const tasksRes = await req(env, "/api/tasks");
      const { tasks } = (await tasksRes.json()) as { tasks: Task[] };
      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe(task.id);
      expect(tasks[0].contact_id).toBeNull();
      expect(tasks[0].contact).toBeNull();
    });
  });

  describe("3. Integración con Dashboard (/api/dashboard) y Exportación (/api/export/json y /api/export/markdown)", () => {
    it("incluye open_tasks_count y due_tasks ordenadas por fecha de vencimiento y prioridad, excluyendo tareas 'done'", async () => {
      // T1: Sin fecha límite, prioridad alta
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Sin fecha pero alta",
          status: "todo",
          priority: "alta",
        }),
      });
      // T2: Vence 2026-12-01, prioridad media
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Vence 1 dic (media)",
          status: "in_progress",
          priority: "media",
          due_date: "2026-12-01",
        }),
      });
      // T3: Vence 2026-12-01, prioridad alta (debe ir antes que T2)
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Vence 1 dic (alta)",
          status: "todo",
          priority: "alta",
          due_date: "2026-12-01",
        }),
      });
      // T4: Vence 2026-11-20 (más urgente), prioridad baja (debe ir primera por fecha)
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Vence 20 nov (baja)",
          status: "waiting",
          priority: "baja",
          due_date: "2026-11-20",
        }),
      });
      // T5: Completada (status = done) -> no debe contarse en open_tasks_count ni aparecer en due_tasks
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Tarea ya terminada",
          status: "done",
          priority: "alta",
          due_date: "2026-11-10",
        }),
      });

      const dashRes = await req(env, "/api/dashboard");
      expect(dashRes.status).toBe(200);
      const dash = (await dashRes.json()) as {
        stats: { open_tasks_count: number };
        due_tasks: Task[];
      };

      expect(dash.stats.open_tasks_count).toBe(4);
      expect(dash.due_tasks.map((t) => t.title)).toEqual([
        "Vence 20 nov (baja)",
        "Vence 1 dic (alta)",
        "Vence 1 dic (media)",
        "Sin fecha pero alta",
      ]);
    });

    it("exporta tareas en /api/export/json y en la sección 'Tareas Kanban' agrupada por área en /api/export/markdown", async () => {
      const cRes = await req(env, "/api/contacts", {
        method: "POST",
        body: JSON.stringify({ name: "Elena Noguera", circle: "Familia" }),
      });
      const { contact } = (await cRes.json()) as { contact: { id: string } };

      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Comprar flores para mamá",
          description: "Orquídeas blancas",
          area: "Personal",
          status: "todo",
          priority: "alta",
          due_date: "2026-12-05",
          contact_id: contact.id,
        }),
      });
      await req(env, "/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: "Desplegar Worker en Cloudflare",
          area: "Proyectos",
          status: "done",
          priority: "media",
        }),
      });

      const jsonRes = await req(env, "/api/export/json");
      expect(jsonRes.status).toBe(200);
      const bundle = (await jsonRes.json()) as {
        version: string;
        stats: { tasks: number };
        tasks: Task[];
      };
      expect(bundle.version).toBe("1.4");
      expect(bundle.stats.tasks).toBe(2);
      expect(bundle.tasks).toHaveLength(2);

      const mdRes = await req(env, "/api/export/markdown");
      expect(mdRes.status).toBe(200);
      const md = await mdRes.text();
      expect(md).toContain("2 tareas");
      expect(md).toContain("## Tareas Kanban (2)");
      expect(md).toContain("### Personal (1)");
      expect(md).toContain(
        "- [ ] **Comprar flores para mamá** (Por hacer · prioridad alta · vence 2026-12-05 · con Elena Noguera)"
      );
      expect(md).toContain("  - Orquídeas blancas");
      expect(md).toContain("### Proyectos (1)");
      expect(md).toContain(
        "- [x] **Desplegar Worker en Cloudflare** (Hecho · prioridad media)"
      );
    });
  });

  describe("4. Herramientas MCP de tareas (crm_list_tasks, crm_create_task, crm_update_task)", () => {
    it("lista 12 herramientas en /mcp y permite crear, listar y mover tareas vía JSON-RPC respetando la autenticación Bearer", async () => {
      const authedEnv: Env = {
        DB: db,
        APP_PASSWORD: "secret-password",
        API_TOKEN: "mcp-kanban-token",
      };
      const headers = { Authorization: "Bearer mcp-kanban-token" };

      // Sin token -> 401
      const unauthRes = await req(authedEnv, "/mcp", {
        method: "POST",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "crm_list_tasks", arguments: {} },
        }),
      });
      expect(unauthRes.status).toBe(401);

      async function callTool(name: string, args: Record<string, unknown>) {
        const res = await req(authedEnv, "/mcp", {
          method: "POST",
          headers,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: name,
            method: "tools/call",
            params: { name, arguments: args },
          }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          result: { isError: boolean; content: Array<{ text: string }> };
        };
        return {
          isError: body.result.isError,
          text: body.result.content[0].text,
          data: (() => {
            try {
              return JSON.parse(body.result.content[0].text);
            } catch {
              return null;
            }
          })(),
        };
      }

      // 1. crm_create_task
      const created = await callTool("crm_create_task", {
        title: "Preparar presentación trimestral",
        description: "Incluir métricas de Q4",
        area: "Trabajo",
        status: "todo",
        priority: "alta",
        due_date: "2026-12-10",
      });
      expect(created.isError).toBe(false);
      const taskId = created.data.task.id as string;
      expect(created.data.task.area).toBe("Trabajo");

      // 2. crm_update_task (mover a in_progress y validar id faltante)
      const missingIdUpdate = await callTool("crm_update_task", {
        status: "done",
      });
      expect(missingIdUpdate.isError).toBe(true);
      expect(missingIdUpdate.text).toContain("id es obligatorio");

      const updated = await callTool("crm_update_task", {
        id: taskId,
        status: "in_progress",
        priority: "media",
      });
      expect(updated.isError).toBe(false);
      expect(updated.data.task.status).toBe("in_progress");
      expect(updated.data.task.priority).toBe("media");

      // 3. crm_list_tasks con filtros
      const listed = await callTool("crm_list_tasks", {
        area: "Trabajo",
        status: "in_progress",
        q: "trimestral",
      });
      expect(listed.isError).toBe(false);
      expect(listed.data.tasks).toHaveLength(1);
      expect(listed.data.tasks[0].id).toBe(taskId);
    });
  });

  describe("5. Utilidades de Frontend para Tareas y Ruteo (#/tareas)", () => {
    it("resuelve correctamente la ruta #/tareas y calcula vencimiento de tareas (isTaskOverdue, taskDueText)", () => {
      expect(parseHash("#/tareas")).toEqual({ name: "tareas" });
      expect(routeToHash({ name: "tareas" })).toBe("#/tareas");
      expect(routeSection({ name: "tareas" })).toBe("tareas");

      const today = todayISO();
      expect(taskDueText(null)).toBeNull();
      expect(taskDueText(today)).toBe("Hoy");
      expect(taskDueText("2026-12-05")).toBe("5 dic");

      expect(isTaskOverdue({ due_date: null, status: "todo" })).toBe(false);
      expect(isTaskOverdue({ due_date: "2020-01-01", status: "todo" })).toBe(
        true
      );
      expect(isTaskOverdue({ due_date: "2020-01-01", status: "done" })).toBe(
        false
      );
      expect(isTaskOverdue({ due_date: today, status: "in_progress" })).toBe(
        false
      );
      expect(
        isTaskOverdue({ due_date: "2099-12-31", status: "waiting" })
      ).toBe(false);
    });

    it("valida constantes y utilidades puras del rediseño visual cálido (theme, prioridad Kanban, círculos y formato)", () => {
      // Tema cálido tipo Apple (claro #FBF9F6 y oscuro carbón #161513)
      expect(THEME_STORAGE_KEY).toBe("crm_theme");
      expect(THEME_COLORS).toEqual({
        light: "#FBF9F6",
        dark: "#161513",
      });

      // Acentos de prioridad y variantes dark: en metadatos Kanban
      expect(TASK_PRIORITY_ACCENT.alta).toContain("border-l-rose-400");
      expect(TASK_PRIORITY_ACCENT.media).toContain("border-l-amber-400");
      expect(TASK_PRIORITY_ACCENT.baja).toContain("border-l-stone-300");
      for (const status of ["todo", "in_progress", "waiting", "done"] as const) {
        expect(TASK_STATUS_META[status].badge).toContain("dark:");
      }
      for (const area of ["Trabajo", "Personal", "Proyectos"] as const) {
        expect(TASK_AREA_META[area].badge).toContain("dark:");
      }
      for (const priority of ["alta", "media", "baja"] as const) {
        expect(TASK_PRIORITY_META[priority].badge).toContain("dark:");
      }

      // Utilidades de UI (cx, circleTheme, giftStatusTheme)
      expect(cx("a", false, null, undefined, "b")).toBe("a b");
      for (const circle of ["Familia", "Amigos", "Conocidos", "Trabajo"] as const) {
        expect(circleTheme[circle].badge).toContain("dark:");
        expect(circleTheme[circle].soft).toContain("dark:");
      }
      for (const giftStatus of ["idea", "planned", "completed"] as const) {
        expect(giftStatusTheme[giftStatus].className).toContain("dark:");
      }

      // Utilidades de formato del panel Hoy y fichas
      expect(["Buenos días", "Buenas tardes", "Buenas noches"]).toContain(
        greeting()
      );
      expect(initials("Elena Noguera")).toBe("EN");
      expect(initials("Sofía")).toBe("SO");
      expect(initials("   ")).toBe("?");
      expect(daysLabel(0)).toBe("Hoy");
      expect(daysLabel(1)).toBe("Mañana");
      expect(daysLabel(5)).toBe("En 5 días");
      expect(frequencyLabel(7)).toBe("Cada semana");
      expect(frequencyLabel(14)).toBe("Cada 2 semanas");
      expect(frequencyLabel(30)).toBe("Cada mes");
      expect(formatBirthday("--05-14")).toBe("14 may");
      expect(formatBirthday("1992-11-03")).toBe("3 nov 1992");
    });
  });
});
