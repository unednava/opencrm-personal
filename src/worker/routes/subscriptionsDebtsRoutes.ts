import type { Hono } from "hono";
import {
  DEBT_DIRECTIONS,
  DEBT_STATUSES,
  SUBSCRIPTION_CYCLES,
  SUBSCRIPTION_STATUSES,
  type Circle,
  type Debt,
  type DebtDirection,
  type DebtStatus,
  type Subscription,
  type SubscriptionCycle,
  type SubscriptionStatus,
} from "../../shared/types";
import {
  cleanOptionalString,
  debtCreateSchema,
  debtPatchSchema,
  debtPaymentSchema,
  parseJsonBody,
  subscriptionCreateSchema,
  subscriptionPatchSchema,
} from "../validation";

export interface SubscriptionsDebtsEnv {
  DB: D1Database;
}

export interface RawDebtRow extends Omit<Debt, "contact"> {
  contact_name: string | null;
  contact_nickname: string | null;
  contact_avatar: string | null;
  contact_circle: Circle | null;
}

function isValidSubCycle(value: unknown): value is SubscriptionCycle {
  return (
    typeof value === "string" &&
    SUBSCRIPTION_CYCLES.includes(value as SubscriptionCycle)
  );
}

function isValidSubStatus(value: unknown): value is SubscriptionStatus {
  return (
    typeof value === "string" &&
    SUBSCRIPTION_STATUSES.includes(value as SubscriptionStatus)
  );
}

function isValidDebtDirection(value: unknown): value is DebtDirection {
  return (
    typeof value === "string" &&
    DEBT_DIRECTIONS.includes(value as DebtDirection)
  );
}

function isValidDebtStatus(value: unknown): value is DebtStatus {
  return (
    typeof value === "string" &&
    DEBT_STATUSES.includes(value as DebtStatus)
  );
}

function cleanCurrency(value: unknown): string {
  const s = cleanOptionalString(value);
  if (!s) return "USD";
  const upper = s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6);
  return upper || "USD";
}

function parseNonNegativeAmount(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.trim());
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  }
  return null;
}

export function normalizeDebtPaidAmount(
  amount: number,
  status: DebtStatus,
  rawPaid: unknown
): number {
  if (status === "settled") return Math.round(amount * 100) / 100;
  const n =
    typeof rawPaid === "number" && Number.isFinite(rawPaid) ? rawPaid : 0;
  return Math.max(0, Math.min(amount, Math.round(n * 100) / 100));
}

export function normalizeDebtRow(row: Debt): Debt {
  return {
    ...row,
    paid_amount: normalizeDebtPaidAmount(row.amount, row.status, row.paid_amount),
  };
}

export function hydrateDebtRow(row: RawDebtRow): Debt {
  const {
    contact_name,
    contact_nickname,
    contact_avatar,
    contact_circle,
    ...base
  } = row;
  return {
    ...normalizeDebtRow(base),
    contact:
      base.contact_id && contact_name && contact_circle
        ? {
            id: base.contact_id,
            name: contact_name,
            nickname: contact_nickname,
            avatar: contact_avatar,
            circle: contact_circle,
          }
        : null,
  };
}

function daysInMonthUTC(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseISODateParts(
  value: string | null | undefined
): { year: number; month: number; day: number } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  const maxDay = daysInMonthUTC(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

function formatISODateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function advanceBillingDate(
  currentDate: string | null | undefined,
  cycle: SubscriptionCycle,
  fallbackToday?: string
): string {
  const base =
    parseISODateParts(currentDate) ??
    parseISODateParts(fallbackToday) ??
    parseISODateParts(new Date().toISOString().slice(0, 10))!;

  if (cycle === "weekly") {
    const dt = new Date(Date.UTC(base.year, base.month - 1, base.day + 7));
    return formatISODateParts(
      dt.getUTCFullYear(),
      dt.getUTCMonth() + 1,
      dt.getUTCDate()
    );
  }

  if (cycle === "yearly") {
    const nextYear = base.year + 1;
    const clampedDay = Math.min(base.day, daysInMonthUTC(nextYear, base.month));
    return formatISODateParts(nextYear, base.month, clampedDay);
  }

  const totalMonths = base.year * 12 + (base.month - 1) + 1;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(base.day, daysInMonthUTC(nextYear, nextMonth));
  return formatISODateParts(nextYear, nextMonth, clampedDay);
}

export function registerSubscriptionsDebtsRoutes<E extends SubscriptionsDebtsEnv>(
  app: Hono<{ Bindings: E }>,
  deps: { todayISO: () => string }
): void {
  const { todayISO } = deps;

  app.get("/api/subscriptions", async (c) => {
    const status = cleanOptionalString(c.req.query("status"));
    const category = cleanOptionalString(c.req.query("category"));
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (status && isValidSubStatus(status)) {
      conditions.push("status = ?");
      params.push(status);
    }
    if (category) {
      conditions.push("category = ?");
      params.push(category);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const { results } = await c.env.DB.prepare(
      `SELECT * FROM subscriptions
       ${where}
       ORDER BY
         CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END ASC,
         CASE WHEN next_billing_date IS NULL THEN 1 ELSE 0 END ASC,
         next_billing_date ASC,
         name ASC`
    )
      .bind(...params)
      .all<Subscription>();

    return c.json({ subscriptions: results });
  });

  app.post("/api/subscriptions", async (c) => {
    const parsed = await parseJsonBody(c, subscriptionCreateSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const currency = cleanCurrency(body.currency);
    const billingCycle: SubscriptionCycle = isValidSubCycle(body.billing_cycle)
      ? body.billing_cycle
      : "monthly";
    const status: SubscriptionStatus = isValidSubStatus(body.status)
      ? body.status
      : "active";
    const category = body.category ?? "Otros";
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO subscriptions (
        id, name, amount, currency, billing_cycle, next_billing_date,
        category, status, payment_method, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        body.name,
        body.amount,
        currency,
        billingCycle,
        body.next_billing_date ?? null,
        category,
        status,
        body.payment_method ?? null,
        body.notes ?? null,
        now,
        now
      )
      .run();

    const created = await c.env.DB.prepare(
      "SELECT * FROM subscriptions WHERE id = ?"
    )
      .bind(id)
      .first<Subscription>();

    return c.json({ subscription: created }, 201);
  });

  app.patch("/api/subscriptions/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare(
      "SELECT * FROM subscriptions WHERE id = ?"
    )
      .bind(id)
      .first<Subscription>();
    if (!existing) {
      return c.json({ error: "Suscripción no encontrada" }, 404);
    }

    const parsed = await parseJsonBody(c, subscriptionPatchSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const name =
      body.name !== undefined ? cleanOptionalString(body.name) : existing.name;
    if (!name) {
      return c.json({ error: "El nombre no puede estar vacío" }, 400);
    }

    const amount = body.amount !== undefined ? body.amount : existing.amount;
    const currency =
      body.currency !== undefined
        ? cleanCurrency(body.currency)
        : existing.currency;
    const billingCycle: SubscriptionCycle =
      body.billing_cycle !== undefined && isValidSubCycle(body.billing_cycle)
        ? body.billing_cycle
        : existing.billing_cycle;
    const status: SubscriptionStatus =
      body.status !== undefined && isValidSubStatus(body.status)
        ? body.status
        : existing.status;
    const category =
      body.category !== undefined
        ? cleanOptionalString(body.category) ?? "Otros"
        : existing.category;
    const nextBillingDate =
      body.next_billing_date !== undefined
        ? cleanOptionalString(body.next_billing_date)
        : existing.next_billing_date;
    const paymentMethod =
      body.payment_method !== undefined
        ? cleanOptionalString(body.payment_method)
        : existing.payment_method;
    const notes =
      body.notes !== undefined ? cleanOptionalString(body.notes) : existing.notes;

    await c.env.DB.prepare(
      `UPDATE subscriptions SET
        name = ?, amount = ?, currency = ?, billing_cycle = ?,
        next_billing_date = ?, category = ?, status = ?,
        payment_method = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        name,
        amount,
        currency,
        billingCycle,
        nextBillingDate,
        category,
        status,
        paymentMethod,
        notes,
        new Date().toISOString(),
        id
      )
      .run();

    const updated = await c.env.DB.prepare(
      "SELECT * FROM subscriptions WHERE id = ?"
    )
      .bind(id)
      .first<Subscription>();

    return c.json({ subscription: updated });
  });

  app.post("/api/subscriptions/:id/pay", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare(
      "SELECT * FROM subscriptions WHERE id = ?"
    )
      .bind(id)
      .first<Subscription>();
    if (!existing) {
      return c.json({ error: "Suscripción no encontrada" }, 404);
    }

    const nextBillingDate = advanceBillingDate(
      existing.next_billing_date,
      existing.billing_cycle
    );

    await c.env.DB.prepare(
      `UPDATE subscriptions SET next_billing_date = ?, updated_at = ? WHERE id = ?`
    )
      .bind(nextBillingDate, new Date().toISOString(), id)
      .run();

    const updated = await c.env.DB.prepare(
      "SELECT * FROM subscriptions WHERE id = ?"
    )
      .bind(id)
      .first<Subscription>();

    return c.json({
      subscription: updated,
      previous_billing_date: existing.next_billing_date,
      next_billing_date: nextBillingDate,
    });
  });

  app.delete("/api/subscriptions/:id", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare("DELETE FROM subscriptions WHERE id = ?")
      .bind(id)
      .run();
    if (!res.meta.changes) {
      return c.json({ error: "Suscripción no encontrada" }, 404);
    }
    return c.json({ deleted: true, id });
  });

  app.get("/api/debts", async (c) => {
    const contactId = cleanOptionalString(c.req.query("contact_id"));
    const status = cleanOptionalString(c.req.query("status"));
    const direction = cleanOptionalString(c.req.query("direction"));

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (contactId) {
      conditions.push("d.contact_id = ?");
      params.push(contactId);
    }
    if (status && isValidDebtStatus(status)) {
      conditions.push("d.status = ?");
      params.push(status);
    }
    if (direction && isValidDebtDirection(direction)) {
      conditions.push("d.direction = ?");
      params.push(direction);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const { results } = await c.env.DB.prepare(
      `SELECT d.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM debts d
       LEFT JOIN contacts c ON c.id = d.contact_id
       ${where}
       ORDER BY
         CASE d.status WHEN 'open' THEN 0 ELSE 1 END ASC,
         CASE WHEN d.due_date IS NULL THEN 1 ELSE 0 END ASC,
         d.due_date ASC,
         d.date DESC,
         d.created_at DESC`
    )
      .bind(...params)
      .all<RawDebtRow>();

    return c.json({ debts: results.map(hydrateDebtRow) });
  });

  app.post("/api/debts", async (c) => {
    const parsed = await parseJsonBody(c, debtCreateSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const contactExists = await c.env.DB.prepare(
      "SELECT id FROM contacts WHERE id = ?"
    )
      .bind(body.contact_id)
      .first();
    if (!contactExists) {
      return c.json({ error: "Contacto no encontrado" }, 404);
    }

    const currency = cleanCurrency(body.currency);
    const date = body.date ?? todayISO();
    const dueDate = body.due_date ?? null;
    let status: DebtStatus = isValidDebtStatus(body.status) ? body.status : "open";
    let paidAmount = status === "settled" ? body.amount : 0;
    if (body.paid_amount !== undefined && body.paid_amount !== null) {
      const parsedPaid = parseNonNegativeAmount(body.paid_amount);
      if (parsedPaid === null) {
        return c.json({ error: "El monto abonado debe ser mayor o igual a 0" }, 400);
      }
      paidAmount = Math.min(body.amount, parsedPaid);
      if (paidAmount >= body.amount - 0.005) {
        paidAmount = body.amount;
        status = "settled";
      }
    }
    const settledAt =
      status === "settled" ? (body.settled_at ?? todayISO()) : null;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO debts (
        id, contact_id, direction, amount, paid_amount, currency, concept,
        date, due_date, status, settled_at, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        body.contact_id,
        body.direction,
        body.amount,
        paidAmount,
        currency,
        body.concept,
        date,
        dueDate,
        status,
        settledAt,
        body.notes ?? null,
        now,
        now
      )
      .run();

    const row = await c.env.DB.prepare(
      `SELECT d.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM debts d
       LEFT JOIN contacts c ON c.id = d.contact_id
       WHERE d.id = ?`
    )
      .bind(id)
      .first<RawDebtRow>();

    return c.json({ debt: hydrateDebtRow(row!) }, 201);
  });

  app.patch("/api/debts/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT * FROM debts WHERE id = ?")
      .bind(id)
      .first<Debt>();
    if (!existing) {
      return c.json({ error: "Registro de deuda no encontrado" }, 404);
    }

    const parsed = await parseJsonBody(c, debtPatchSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const direction: DebtDirection =
      body.direction !== undefined && isValidDebtDirection(body.direction)
        ? body.direction
        : existing.direction;

    const amount = body.amount !== undefined ? body.amount : existing.amount;
    const concept =
      body.concept !== undefined
        ? cleanOptionalString(body.concept)
        : existing.concept;
    if (!concept) {
      return c.json({ error: "El concepto no puede estar vacío" }, 400);
    }

    const currency =
      body.currency !== undefined
        ? cleanCurrency(body.currency)
        : existing.currency;
    const date =
      body.date !== undefined
        ? cleanOptionalString(body.date) ?? existing.date
        : existing.date;
    const dueDate =
      body.due_date !== undefined
        ? cleanOptionalString(body.due_date)
        : existing.due_date;
    let status: DebtStatus =
      body.status !== undefined && isValidDebtStatus(body.status)
        ? body.status
        : existing.status;

    let paidAmount = normalizeDebtPaidAmount(
      existing.amount,
      existing.status,
      existing.paid_amount
    );

    if (body.paid_amount !== undefined) {
      const parsedPaid = parseNonNegativeAmount(body.paid_amount);
      if (parsedPaid === null) {
        return c.json({ error: "El monto abonado debe ser mayor o igual a 0" }, 400);
      }
      paidAmount = Math.min(amount, parsedPaid);
      if (paidAmount >= amount - 0.005) {
        paidAmount = amount;
        status = "settled";
      } else if (body.status === undefined && existing.status === "settled") {
        status = "open";
      }
    } else if (status === "settled") {
      paidAmount = amount;
    } else if (status === "open" && existing.status === "settled") {
      paidAmount = 0;
    } else if (paidAmount >= amount - 0.005) {
      paidAmount = amount;
      status = "settled";
    }

    let settledAt = existing.settled_at;
    if (status === "settled" && existing.status !== "settled") {
      settledAt = cleanOptionalString(body.settled_at) ?? todayISO();
    } else if (status === "open") {
      settledAt = null;
    } else if (body.settled_at !== undefined) {
      settledAt = cleanOptionalString(body.settled_at);
    }

    const notes =
      body.notes !== undefined ? cleanOptionalString(body.notes) : existing.notes;

    await c.env.DB.prepare(
      `UPDATE debts SET
        direction = ?, amount = ?, paid_amount = ?, currency = ?, concept = ?,
        date = ?, due_date = ?, status = ?, settled_at = ?,
        notes = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        direction,
        amount,
        paidAmount,
        currency,
        concept,
        date,
        dueDate,
        status,
        settledAt,
        notes,
        new Date().toISOString(),
        id
      )
      .run();

    const row = await c.env.DB.prepare(
      `SELECT d.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM debts d
       LEFT JOIN contacts c ON c.id = d.contact_id
       WHERE d.id = ?`
    )
      .bind(id)
      .first<RawDebtRow>();

    return c.json({ debt: hydrateDebtRow(row!) });
  });

  app.post("/api/debts/:id/pay", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare("SELECT * FROM debts WHERE id = ?")
      .bind(id)
      .first<Debt>();
    if (!existing) {
      return c.json({ error: "Registro de deuda no encontrado" }, 404);
    }
    if (existing.status === "settled") {
      return c.json({ error: "Esta deuda ya está saldada" }, 400);
    }

    const parsed = await parseJsonBody(c, debtPaymentSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const currentPaid = normalizeDebtPaidAmount(
      existing.amount,
      existing.status,
      existing.paid_amount
    );
    const nextPaidRaw = Math.round((currentPaid + body.amount) * 100) / 100;
    const settled = nextPaidRaw >= existing.amount - 0.005;
    const nextPaid = settled ? existing.amount : nextPaidRaw;
    const nextStatus: DebtStatus = settled ? "settled" : "open";
    const settledAt = settled ? (body.date ?? todayISO()) : null;
    const remaining = Math.max(
      0,
      Math.round((existing.amount - nextPaid) * 100) / 100
    );
    const appliedAmount = Math.max(
      0,
      Math.round((nextPaid - currentPaid) * 100) / 100
    );

    const paymentNote = body.note ?? null;
    let nextNotes = existing.notes;
    if (paymentNote) {
      const trimmed = paymentNote.slice(0, 300);
      if (!existing.notes) {
        nextNotes = trimmed;
      } else if (!existing.notes.includes(trimmed)) {
        nextNotes = `${existing.notes} · ${trimmed}`.slice(0, 500);
      }
    }

    await c.env.DB.prepare(
      `UPDATE debts
       SET paid_amount = ?, status = ?, settled_at = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        nextPaid,
        nextStatus,
        settledAt,
        nextNotes,
        new Date().toISOString(),
        id
      )
      .run();

    const row = await c.env.DB.prepare(
      `SELECT d.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM debts d
       LEFT JOIN contacts c ON c.id = d.contact_id
       WHERE d.id = ?`
    )
      .bind(id)
      .first<RawDebtRow>();

    return c.json({
      debt: hydrateDebtRow(row!),
      settled,
      applied_amount: appliedAmount,
      remaining,
    });
  });

  app.post("/api/contacts/:id/debts/settle-all", async (c) => {
    const contactId = c.req.param("id");
    const contactExists = await c.env.DB.prepare(
      "SELECT id FROM contacts WHERE id = ?"
    )
      .bind(contactId)
      .first();
    if (!contactExists) {
      return c.json({ error: "Contacto no encontrado" }, 404);
    }

    const now = new Date().toISOString();
    const today = todayISO();
    const res = await c.env.DB.prepare(
      `UPDATE debts
       SET status = 'settled', paid_amount = amount, settled_at = ?, updated_at = ?
       WHERE contact_id = ? AND status = 'open'`
    )
      .bind(today, now, contactId)
      .run();

    const { results } = await c.env.DB.prepare(
      `SELECT d.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM debts d
       LEFT JOIN contacts c ON c.id = d.contact_id
       WHERE d.contact_id = ?
       ORDER BY CASE d.status WHEN 'open' THEN 0 ELSE 1 END ASC, d.date DESC, d.created_at DESC`
    )
      .bind(contactId)
      .all<RawDebtRow>();

    return c.json({
      settled_count: Number(res.meta.changes ?? 0),
      debts: results.map(hydrateDebtRow),
    });
  });

  app.delete("/api/debts/:id", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare("DELETE FROM debts WHERE id = ?")
      .bind(id)
      .run();
    if (!res.meta.changes) {
      return c.json({ error: "Registro de deuda no encontrado" }, 404);
    }
    return c.json({ deleted: true, id });
  });
}
