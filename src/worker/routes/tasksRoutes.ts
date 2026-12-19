import type { Hono } from "hono";
import {
  TASK_AREAS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Circle,
  type Task,
  type TaskArea,
  type TaskMonster,
  type TaskPriority,
  type TaskStatus,
  type TaskSubtask,
} from "../../shared/types";
import {
  cleanOptionalString,
  parseJsonBody,
  taskCreateSchema,
  taskMonsterPatchSchema,
  taskPatchSchema,
} from "../validation";

export interface TasksRoutesEnv {
  DB: D1Database;
}

export interface RawTaskRow {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  area: TaskArea;
  priority: TaskPriority;
  due_date: string | null;
  contact_id: string | null;
  position: number;
  subtasks_json?: string | null;
  created_at: string;
  updated_at: string;
  contact_name: string | null;
  contact_nickname: string | null;
  contact_avatar: string | null;
  contact_circle: Circle | null;
}

export function isValidTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && (TASK_STATUSES as string[]).includes(value);
}

export function isValidTaskArea(value: unknown): value is TaskArea {
  return typeof value === "string" && (TASK_AREAS as string[]).includes(value);
}

export function isValidTaskPriority(value: unknown): value is TaskPriority {
  return (
    typeof value === "string" && (TASK_PRIORITIES as string[]).includes(value)
  );
}

export function parseSubtasksJson(raw: string | null | undefined): TaskSubtask[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is TaskSubtask =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as TaskSubtask).id === "string" &&
          typeof (item as TaskSubtask).title === "string"
      )
      .map((item) => ({
        id: item.id,
        title: item.title,
        done: Boolean(item.done),
      }));
  } catch {
    return [];
  }
}

export function sanitizeSubtasks(input: unknown): TaskSubtask[] {
  if (!Array.isArray(input)) return [];
  const out: TaskSubtask[] = [];
  for (const item of input) {
    if (out.length >= 30) break;
    if (!item || typeof item !== "object") continue;
    const rawTitle = cleanOptionalString((item as Record<string, unknown>).title);
    if (!rawTitle) continue;
    const rawId = cleanOptionalString((item as Record<string, unknown>).id);
    out.push({
      id: rawId ? rawId.slice(0, 64) : crypto.randomUUID(),
      title: rawTitle.slice(0, 160),
      done: Boolean((item as Record<string, unknown>).done),
    });
  }
  return out;
}

export function hydrateTaskRow(row: RawTaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    area: row.area,
    priority: row.priority,
    due_date: row.due_date,
    contact_id: row.contact_id,
    position: row.position,
    subtasks: parseSubtasksJson(row.subtasks_json),
    created_at: row.created_at,
    updated_at: row.updated_at,
    contact:
      row.contact_id && row.contact_name && row.contact_circle
        ? {
            id: row.contact_id,
            name: row.contact_name,
            nickname: row.contact_nickname,
            avatar: row.contact_avatar,
            circle: row.contact_circle,
          }
        : null,
  };
}

const SAFE_CLAY_MONSTER_RE = /^dicebear:clay(?:\?[A-Za-z0-9=&,_-]{0,900})?$/;

const DEFAULT_TASK_MONSTERS: Record<
  TaskArea,
  { name: string; avatar_recipe: string }
> = {
  Trabajo: {
    name: "Burocratín",
    avatar_recipe:
      "dicebear:clay?body=blob&eyes=googly&mouth=grin&top=antenna&pattern=buttons&bodyColor=d99277&accentColor=86a5c3&bg=transparent",
  },
  Personal: {
    name: "Casero",
    avatar_recipe:
      "dicebear:clay?body=gumdrop&eyes=happy&mouth=smile&top=ears&pattern=freckles&bodyColor=a8b37e&accentColor=e0bd6a&bg=transparent",
  },
  Proyectos: {
    name: "Chispita",
    avatar_recipe:
      "dicebear:clay?body=boulder&eyes=big&mouth=toothy&top=horns&pattern=zig&bodyColor=ab8bbd&accentColor=83b0a4&bg=transparent",
  },
};

export async function ensureTaskMonsters(db: D1Database): Promise<TaskMonster[]> {
  const { results } = await db
    .prepare("SELECT area, name, avatar_recipe, updated_at FROM task_monsters")
    .all<TaskMonster>();
  const byArea = new Map<TaskArea, TaskMonster>();
  for (const row of results) {
    if (isValidTaskArea(row.area)) {
      byArea.set(row.area, row);
    }
  }
  const now = new Date().toISOString();
  for (const area of TASK_AREAS) {
    if (!byArea.has(area)) {
      const def = DEFAULT_TASK_MONSTERS[area];
      await db
        .prepare(
          `INSERT OR IGNORE INTO task_monsters (area, name, avatar_recipe, updated_at)
           VALUES (?, ?, ?, ?)`
        )
        .bind(area, def.name, def.avatar_recipe, now)
        .run();
      byArea.set(area, {
        area,
        name: def.name,
        avatar_recipe: def.avatar_recipe,
        updated_at: now,
      });
    }
  }
  return TASK_AREAS.map((area) => byArea.get(area)!);
}

export function registerTasksRoutes<E extends TasksRoutesEnv>(
  app: Hono<{ Bindings: E }>
): void {
  app.get("/api/tasks", async (c) => {
    const area = cleanOptionalString(c.req.query("area"));
    const status = cleanOptionalString(c.req.query("status"));
    const priority = cleanOptionalString(c.req.query("priority"));
    const contactId = cleanOptionalString(c.req.query("contact_id"));
    const q = cleanOptionalString(c.req.query("q"));

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (area && isValidTaskArea(area)) {
      conditions.push("t.area = ?");
      params.push(area);
    }
    if (status && isValidTaskStatus(status)) {
      conditions.push("t.status = ?");
      params.push(status);
    }
    if (priority && isValidTaskPriority(priority)) {
      conditions.push("t.priority = ?");
      params.push(priority);
    }
    if (contactId) {
      conditions.push("t.contact_id = ?");
      params.push(contactId);
    }
    if (q) {
      const like = `%${q}%`;
      conditions.push("(t.title LIKE ? OR t.description LIKE ?)");
      params.push(like, like);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const { results } = await c.env.DB.prepare(
      `SELECT t.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM tasks t
       LEFT JOIN contacts c ON c.id = t.contact_id
       ${where}
       ORDER BY t.position ASC, t.created_at DESC`
    )
      .bind(...params)
      .all<RawTaskRow>();

    return c.json({ tasks: results.map(hydrateTaskRow) });
  });

  app.post("/api/tasks", async (c) => {
    const parsed = await parseJsonBody(c, taskCreateSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const status: TaskStatus = isValidTaskStatus(body.status) ? body.status : "todo";
    const area: TaskArea = isValidTaskArea(body.area) ? body.area : "Personal";
    const priority: TaskPriority = isValidTaskPriority(body.priority)
      ? body.priority
      : "media";
    const dueDate = body.due_date ?? null;
    const contactId = body.contact_id ?? null;

    if (contactId) {
      const exists = await c.env.DB.prepare("SELECT id FROM contacts WHERE id = ?")
        .bind(contactId)
        .first();
      if (!exists) {
        return c.json({ error: "El contacto vinculado no existe" }, 404);
      }
    }

    const maxPosRow = await c.env.DB.prepare(
      "SELECT COALESCE(MAX(position), -1) AS max_pos FROM tasks WHERE status = ?"
    )
      .bind(status)
      .first<{ max_pos: number }>();
    const position = Number(maxPosRow?.max_pos ?? -1) + 1;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const subtasks = sanitizeSubtasks(body.subtasks);
    const subtasksJson = subtasks.length > 0 ? JSON.stringify(subtasks) : null;

    await c.env.DB.prepare(
      `INSERT INTO tasks (
        id, title, description, status, area, priority, due_date, contact_id,
        position, subtasks_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        body.title,
        body.description ?? null,
        status,
        area,
        priority,
        dueDate,
        contactId,
        position,
        subtasksJson,
        now,
        now
      )
      .run();

    const row = await c.env.DB.prepare(
      `SELECT t.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM tasks t
       LEFT JOIN contacts c ON c.id = t.contact_id
       WHERE t.id = ?`
    )
      .bind(id)
      .first<RawTaskRow>();

    return c.json({ task: hydrateTaskRow(row!) }, 201);
  });

  app.patch("/api/tasks/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT * FROM tasks WHERE id = ?")
      .bind(id)
      .first<Task & { subtasks_json?: string | null }>();
    if (!existing) {
      return c.json({ error: "Tarea no encontrada" }, 404);
    }

    const parsed = await parseJsonBody(c, taskPatchSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const title =
      body.title !== undefined ? cleanOptionalString(body.title) : existing.title;
    if (!title) {
      return c.json({ error: "El título no puede estar vacío" }, 400);
    }

    const status: TaskStatus =
      body.status !== undefined && isValidTaskStatus(body.status)
        ? body.status
        : existing.status;
    const area: TaskArea =
      body.area !== undefined && isValidTaskArea(body.area)
        ? body.area
        : existing.area;
    const priority: TaskPriority =
      body.priority !== undefined && isValidTaskPriority(body.priority)
        ? body.priority
        : existing.priority;

    const contactId =
      body.contact_id !== undefined
        ? cleanOptionalString(body.contact_id)
        : existing.contact_id;
    if (contactId && contactId !== existing.contact_id) {
      const exists = await c.env.DB.prepare("SELECT id FROM contacts WHERE id = ?")
        .bind(contactId)
        .first();
      if (!exists) {
        return c.json({ error: "El contacto vinculado no existe" }, 404);
      }
    }

    let position = existing.position;
    if (typeof body.position === "number" && Number.isFinite(body.position)) {
      position = Math.max(0, Math.floor(body.position));
    } else if (status !== existing.status) {
      const maxPosRow = await c.env.DB.prepare(
        "SELECT COALESCE(MAX(position), -1) AS max_pos FROM tasks WHERE status = ?"
      )
        .bind(status)
        .first<{ max_pos: number }>();
      position = Number(maxPosRow?.max_pos ?? -1) + 1;
    }

    const nextSubtasksJson =
      body.subtasks !== undefined
        ? (() => {
            const list = sanitizeSubtasks(body.subtasks);
            return list.length > 0 ? JSON.stringify(list) : null;
          })()
        : existing.subtasks_json ?? null;

    const now = new Date().toISOString();
    await c.env.DB.prepare(
      `UPDATE tasks SET
        title = ?, description = ?, status = ?, area = ?, priority = ?,
        due_date = ?, contact_id = ?, position = ?, subtasks_json = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        title,
        body.description !== undefined
          ? cleanOptionalString(body.description)
          : existing.description,
        status,
        area,
        priority,
        body.due_date !== undefined
          ? cleanOptionalString(body.due_date)
          : existing.due_date,
        contactId,
        position,
        nextSubtasksJson,
        now,
        id
      )
      .run();

    const row = await c.env.DB.prepare(
      `SELECT t.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM tasks t
       LEFT JOIN contacts c ON c.id = t.contact_id
       WHERE t.id = ?`
    )
      .bind(id)
      .first<RawTaskRow>();

    return c.json({ task: hydrateTaskRow(row!) });
  });

  app.delete("/api/tasks/:id", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare("DELETE FROM tasks WHERE id = ?")
      .bind(id)
      .run();
    if (!res.meta.changes) {
      return c.json({ error: "Tarea no encontrada" }, 404);
    }
    return c.json({ deleted: true, id });
  });

  app.get("/api/task-monsters", async (c) => {
    const monsters = await ensureTaskMonsters(c.env.DB);
    return c.json({ monsters });
  });

  app.patch("/api/task-monsters/:area", async (c) => {
    const rawArea = decodeURIComponent(c.req.param("area"));
    if (!isValidTaskArea(rawArea)) {
      return c.json({ error: "Categoría de monstruo inválida" }, 400);
    }
    const parsed = await parseJsonBody(c, taskMonsterPatchSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const all = await ensureTaskMonsters(c.env.DB);
    const current = all.find((m) => m.area === rawArea)!;

    let nextName = current.name;
    if (body.name !== undefined) {
      const cleaned = cleanOptionalString(body.name);
      if (!cleaned) {
        return c.json({ error: "El nombre del monstruo no puede estar vacío" }, 400);
      }
      nextName = cleaned.slice(0, 40);
    }

    let nextRecipe = current.avatar_recipe;
    if (body.avatar_recipe !== undefined) {
      const cleaned = cleanOptionalString(body.avatar_recipe);
      if (!cleaned || !SAFE_CLAY_MONSTER_RE.test(cleaned)) {
        return c.json({ error: "Receta de monstruo Clay inválida" }, 400);
      }
      nextRecipe = cleaned;
    }

    const now = new Date().toISOString();
    await c.env.DB.prepare(
      `UPDATE task_monsters SET name = ?, avatar_recipe = ?, updated_at = ?
       WHERE area = ?`
    )
      .bind(nextName, nextRecipe, now, rawArea)
      .run();

    return c.json({
      monster: {
        area: rawArea,
        name: nextName,
        avatar_recipe: nextRecipe,
        updated_at: now,
      } satisfies TaskMonster,
    });
  });
}
