import type { Hono } from "hono";
import {
  HABIT_AREAS,
  HABIT_COLORS,
  HABIT_KINDS,
  type Habit,
  type HabitArea,
  type HabitColor,
  type HabitKind,
  type HabitLog,
} from "../shared/types";

type HabitsBindings = {
  DB: D1Database;
};

const ISO_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const DEFAULT_COLOR_BY_AREA: Record<HabitArea, HabitColor> = {
  Mañana: "emerald",
  Trabajo: "indigo",
  Aprendizaje: "sky",
  Noche: "amber",
};

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftISODate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function isValidArea(value: unknown): value is HabitArea {
  return typeof value === "string" && (HABIT_AREAS as string[]).includes(value);
}

function isValidKind(value: unknown): value is HabitKind {
  return typeof value === "string" && (HABIT_KINDS as string[]).includes(value);
}

function isValidColor(value: unknown): value is HabitColor {
  return (
    typeof value === "string" && (HABIT_COLORS as string[]).includes(value)
  );
}

function normalizeTargetValue(kind: HabitKind, raw: unknown): number {
  if (kind === "boolean") return 1;
  if (kind === "percent") return 100;
  const n =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim() !== ""
        ? Number(raw.trim())
        : 3;
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(99, Math.round(n)));
}

function computeCompleted(
  kind: HabitKind,
  targetValue: number,
  value: number
): boolean {
  if (kind === "boolean") return value >= 1;
  if (kind === "percent") return value >= 100;
  return value >= Math.max(1, targetValue);
}

interface RawHabitRow extends Omit<Habit, "archived"> {
  archived: number | boolean;
}

interface RawHabitLogRow extends Omit<HabitLog, "completed"> {
  completed: number | boolean;
}

function normalizeHabit(row: RawHabitRow): Habit {
  return {
    ...row,
    archived: Boolean(row.archived),
  };
}

function normalizeHabitLog(row: RawHabitLogRow): HabitLog {
  return {
    ...row,
    completed: Boolean(row.completed),
  };
}

export async function getHabitsTodaySummary(
  db: D1Database,
  today: string = todayISO()
): Promise<{ completed: number; total: number }> {
  try {
    const [totalRow, doneRow] = await Promise.all([
      db
        .prepare("SELECT COUNT(*) AS count FROM habits WHERE archived = 0")
        .first<{ count: number }>(),
      db
        .prepare(
          `SELECT COUNT(*) AS count
           FROM habit_logs l
           INNER JOIN habits h ON h.id = l.habit_id
           WHERE h.archived = 0 AND l.date = ? AND l.completed = 1`
        )
        .bind(today)
        .first<{ count: number }>(),
    ]);
    return {
      completed: Number(doneRow?.count ?? 0),
      total: Number(totalRow?.count ?? 0),
    };
  } catch {
    return { completed: 0, total: 0 };
  }
}

export function registerHabitsRoutes<E extends { Bindings: HabitsBindings }>(
  app: Hono<E>
) {
  app.get("/api/habits", async (c) => {
    const today = todayISO();
    const rawFrom = cleanString(c.req.query("from"));
    const rawTo = cleanString(c.req.query("to"));

    if (rawFrom && !ISO_DATE_RE.test(rawFrom)) {
      return c.json({ error: "Parámetro 'from' inválido (usa YYYY-MM-DD)" }, 400);
    }
    if (rawTo && !ISO_DATE_RE.test(rawTo)) {
      return c.json({ error: "Parámetro 'to' inválido (usa YYYY-MM-DD)" }, 400);
    }

    // Por defecto cargamos 90 días hacia atrás (cubre racha, mapa de 28 días y semanas previas).
    const defaultFrom = shiftISODate(today, -90);
    const from = rawFrom && rawFrom < defaultFrom ? rawFrom : defaultFrom;
    const to = rawTo && rawTo > today ? rawTo : shiftISODate(today, 7);

    const [habitsRes, logsRes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT * FROM habits
         WHERE archived = 0
         ORDER BY sort_order ASC, created_at ASC`
      ).all<RawHabitRow>(),
      c.env.DB.prepare(
        `SELECT l.*
         FROM habit_logs l
         INNER JOIN habits h ON h.id = l.habit_id
         WHERE h.archived = 0 AND l.date >= ? AND l.date <= ?
         ORDER BY l.date ASC`
      )
        .bind(from, to)
        .all<RawHabitLogRow>(),
    ]);

    return c.json({
      today,
      habits: habitsRes.results.map(normalizeHabit),
      logs: logsRes.results.map(normalizeHabitLog),
    });
  });

  app.post("/api/habits", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return c.json({ error: "Cuerpo JSON inválido" }, 400);
    }

    const name = cleanString(body.name);
    if (!name || name.length > 80) {
      return c.json(
        { error: "El nombre del hábito es obligatorio (máx. 80 caracteres)" },
        400
      );
    }

    const area: HabitArea =
      body.area === undefined
        ? "Mañana"
        : isValidArea(body.area)
          ? body.area
          : (null as unknown as HabitArea);
    if (!area) {
      return c.json(
        {
          error:
            "Momento inválido (usa Mañana, Trabajo, Aprendizaje o Noche)",
        },
        400
      );
    }

    const kind: HabitKind =
      body.kind === undefined
        ? "boolean"
        : isValidKind(body.kind)
          ? body.kind
          : (null as unknown as HabitKind);
    if (!kind) {
      return c.json(
        { error: "Tipo de registro inválido (usa boolean, counter o percent)" },
        400
      );
    }

    const color: HabitColor =
      body.color === undefined
        ? DEFAULT_COLOR_BY_AREA[area]
        : isValidColor(body.color)
          ? body.color
          : (null as unknown as HabitColor);
    if (!color) {
      return c.json(
        { error: "Color inválido (usa emerald, sky, violet, indigo o amber)" },
        400
      );
    }

    const targetValue = normalizeTargetValue(kind, body.target_value);
    const unitLabel = cleanString(body.unit_label)?.slice(0, 30) ?? null;

    const maxOrderRow = await c.env.DB.prepare(
      "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM habits WHERE archived = 0"
    ).first<{ max_order: number }>();

    const id = crypto.randomUUID();
    const sortOrder = Number(maxOrderRow?.max_order ?? 0) + 1;
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO habits (
        id, name, area, kind, target_value, unit_label, color, sort_order, archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
      .bind(
        id,
        name,
        area,
        kind,
        targetValue,
        unitLabel,
        color,
        sortOrder,
        now,
        now
      )
      .run();

    const row = await c.env.DB.prepare("SELECT * FROM habits WHERE id = ?")
      .bind(id)
      .first<RawHabitRow>();

    return c.json({ habit: normalizeHabit(row!) }, 201);
  });

  app.patch("/api/habits/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT * FROM habits WHERE id = ?")
      .bind(id)
      .first<RawHabitRow>();
    if (!existing) {
      return c.json({ error: "Hábito no encontrado" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return c.json({ error: "Cuerpo JSON inválido" }, 400);
    }

    const name =
      body.name !== undefined ? cleanString(body.name) : existing.name;
    if (!name || name.length > 80) {
      return c.json(
        { error: "El nombre del hábito es inválido (máx. 80 caracteres)" },
        400
      );
    }

    let area = existing.area;
    if (body.area !== undefined) {
      if (!isValidArea(body.area)) {
        return c.json({ error: "Momento inválido" }, 400);
      }
      area = body.area;
    }

    let kind = existing.kind;
    if (body.kind !== undefined) {
      if (!isValidKind(body.kind)) {
        return c.json({ error: "Tipo de registro inválido" }, 400);
      }
      kind = body.kind;
    }

    let color = existing.color;
    if (body.color !== undefined) {
      if (!isValidColor(body.color)) {
        return c.json({ error: "Color inválido" }, 400);
      }
      color = body.color;
    }

    const targetValue =
      body.target_value !== undefined || body.kind !== undefined
        ? normalizeTargetValue(
            kind,
            body.target_value !== undefined
              ? body.target_value
              : existing.target_value
          )
        : existing.target_value;

    const unitLabel =
      body.unit_label !== undefined
        ? cleanString(body.unit_label)?.slice(0, 30) ?? null
        : existing.unit_label;

    const sortOrder =
      typeof body.sort_order === "number" && Number.isFinite(body.sort_order)
        ? Math.trunc(body.sort_order)
        : existing.sort_order;

    await c.env.DB.prepare(
      `UPDATE habits
       SET name = ?, area = ?, kind = ?, target_value = ?, unit_label = ?, color = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        name,
        area,
        kind,
        targetValue,
        unitLabel,
        color,
        sortOrder,
        new Date().toISOString(),
        id
      )
      .run();

    const row = await c.env.DB.prepare("SELECT * FROM habits WHERE id = ?")
      .bind(id)
      .first<RawHabitRow>();

    return c.json({ habit: normalizeHabit(row!) });
  });

  app.delete("/api/habits/:id", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare("DELETE FROM habits WHERE id = ?")
      .bind(id)
      .run();
    if (!res.meta.changes) {
      return c.json({ error: "Hábito no encontrado" }, 404);
    }
    return c.json({ deleted: true, id });
  });

  app.put("/api/habits/:id/logs/:date", async (c) => {
    const habitId = c.req.param("id");
    const date = c.req.param("date");
    if (!ISO_DATE_RE.test(date)) {
      return c.json({ error: "Fecha inválida (usa YYYY-MM-DD)" }, 400);
    }

    const habit = await c.env.DB.prepare(
      "SELECT * FROM habits WHERE id = ? AND archived = 0"
    )
      .bind(habitId)
      .first<RawHabitRow>();
    if (!habit) {
      return c.json({ error: "Hábito no encontrado" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return c.json({ error: "Cuerpo JSON inválido" }, 400);
    }

    const rawValue = body.value;
    if (
      typeof rawValue !== "number" ||
      !Number.isFinite(rawValue) ||
      rawValue < 0
    ) {
      return c.json({ error: "El valor debe ser un número mayor o igual a 0" }, 400);
    }

    const maxCap =
      habit.kind === "boolean"
        ? 1
        : habit.kind === "percent"
          ? 100
          : Math.max(1, habit.target_value);
    const value = Math.min(maxCap, Math.round(rawValue));

    if (value === 0) {
      await c.env.DB.prepare(
        "DELETE FROM habit_logs WHERE habit_id = ? AND date = ?"
      )
        .bind(habitId, date)
        .run();
      return c.json({
        log: null,
        habit_id: habitId,
        date,
        value: 0,
        completed: false,
      });
    }

    const completed = computeCompleted(habit.kind, habit.target_value, value);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    await c.env.DB.prepare(
      `INSERT INTO habit_logs (id, habit_id, date, value, completed, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(habit_id, date) DO UPDATE SET
         value = excluded.value,
         completed = excluded.completed,
         updated_at = excluded.updated_at`
    )
      .bind(id, habitId, date, value, completed ? 1 : 0, now)
      .run();

    const row = await c.env.DB.prepare(
      "SELECT * FROM habit_logs WHERE habit_id = ? AND date = ?"
    )
      .bind(habitId, date)
      .first<RawHabitLogRow>();

    return c.json({ log: normalizeHabitLog(row!) });
  });
}
