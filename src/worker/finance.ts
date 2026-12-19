import type { Hono } from "hono";
import {
  FINANCE_TRANSACTION_TYPES,
  SAVINGS_GOAL_STATUSES,
  type FinanceCategory,
  type FinanceCategoryBreakdown,
  type FinanceMonthCurrencySummary,
  type FinanceMonthData,
  type FinanceTransaction,
  type FinanceTransactionType,
  type SavingsGoal,
  type SavingsGoalEntry,
  type SavingsGoalStatus,
} from "../shared/types";

type FinanceBindings = {
  DB: D1Database;
};

const ISO_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function cleanCurrency(value: unknown): string {
  const raw = cleanString(value);
  if (!raw) return "USD";
  const upper = raw.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
  return upper.length >= 2 ? upper : "USD";
}

function cleanPositiveNumber(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    const rounded = roundMoney(value);
    return rounded > 0 ? rounded : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.trim().replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return null;
    const rounded = roundMoney(n);
    return rounded > 0 ? rounded : null;
  }
  return null;
}

function cleanNonZeroNumber(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value === 0) return null;
    const rounded = roundMoney(value);
    return rounded !== 0 ? rounded : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.trim().replace(",", "."));
    if (!Number.isFinite(n) || n === 0) return null;
    const rounded = roundMoney(n);
    return rounded !== 0 ? rounded : null;
  }
  return null;
}

function cleanNonNegativeNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? roundMoney(value) : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.trim().replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : null;
  }
  return null;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthKey(): string {
  return todayISO().slice(0, 7);
}

function isValidTxType(value: unknown): value is FinanceTransactionType {
  return (
    typeof value === "string" &&
    (FINANCE_TRANSACTION_TYPES as string[]).includes(value)
  );
}

function isValidGoalStatus(value: unknown): value is SavingsGoalStatus {
  return (
    typeof value === "string" &&
    (SAVINGS_GOAL_STATUSES as string[]).includes(value)
  );
}

export function buildMonthSummaryByCurrency(
  transactions: FinanceTransaction[]
): FinanceMonthCurrencySummary[] {
  const byCurrency = new Map<
    string,
    {
      currency: string;
      income_total: number;
      expense_total: number;
      expenseMap: Map<string, { category_id: string | null; category_name: string; category_icon: string; total: number; count: number }>;
      incomeMap: Map<string, { category_id: string | null; category_name: string; category_icon: string; total: number; count: number }>;
    }
  >();

  for (const tx of transactions) {
    const currency = (tx.currency || "USD").toUpperCase();
    let bucket = byCurrency.get(currency);
    if (!bucket) {
      bucket = {
        currency,
        income_total: 0,
        expense_total: 0,
        expenseMap: new Map(),
        incomeMap: new Map(),
      };
      byCurrency.set(currency, bucket);
    }

    const catKey = `${tx.category_id ?? ""}|${tx.category_name.toLowerCase()}`;
    if (tx.type === "income") {
      bucket.income_total = roundMoney(bucket.income_total + tx.amount);
      const existing = bucket.incomeMap.get(catKey);
      if (existing) {
        existing.total = roundMoney(existing.total + tx.amount);
        existing.count += 1;
      } else {
        bucket.incomeMap.set(catKey, {
          category_id: tx.category_id,
          category_name: tx.category_name,
          category_icon: tx.category_icon,
          total: roundMoney(tx.amount),
          count: 1,
        });
      }
    } else {
      bucket.expense_total = roundMoney(bucket.expense_total + tx.amount);
      const existing = bucket.expenseMap.get(catKey);
      if (existing) {
        existing.total = roundMoney(existing.total + tx.amount);
        existing.count += 1;
      } else {
        bucket.expenseMap.set(catKey, {
          category_id: tx.category_id,
          category_name: tx.category_name,
          category_icon: tx.category_icon,
          total: roundMoney(tx.amount),
          count: 1,
        });
      }
    }
  }

  const toBreakdown = (
    map: Map<string, { category_id: string | null; category_name: string; category_icon: string; total: number; count: number }>,
    grandTotal: number
  ): FinanceCategoryBreakdown[] =>
    Array.from(map.values())
      .sort((a, b) => b.total - a.total || a.category_name.localeCompare(b.category_name))
      .map((item) => ({
        ...item,
        pct: grandTotal > 0 ? Math.round((item.total / grandTotal) * 1000) / 10 : 0,
      }));

  return Array.from(byCurrency.values())
    .sort(
      (a, b) =>
        b.income_total + b.expense_total - (a.income_total + a.expense_total) ||
        a.currency.localeCompare(b.currency)
    )
    .map((b) => ({
      currency: b.currency,
      income_total: b.income_total,
      expense_total: b.expense_total,
      balance: roundMoney(b.income_total - b.expense_total),
      expense_by_category: toBreakdown(b.expenseMap, b.expense_total),
      income_by_category: toBreakdown(b.incomeMap, b.income_total),
    }));
}

export function registerFinanceRoutes<E extends { Bindings: FinanceBindings }>(
  app: Hono<E>
) {
  // ---------- Categories ----------

  app.get("/api/finance/categories", async (c) => {
    const type = cleanString(c.req.query("type"));
    if (type && !isValidTxType(type)) {
      return c.json({ error: "Tipo de categoría inválido (usa expense o income)" }, 400);
    }

    const sql = type
      ? "SELECT * FROM finance_categories WHERE type = ? ORDER BY sort_order ASC, name COLLATE NOCASE ASC"
      : "SELECT * FROM finance_categories ORDER BY type ASC, sort_order ASC, name COLLATE NOCASE ASC";

    const stmt = type ? c.env.DB.prepare(sql).bind(type) : c.env.DB.prepare(sql);
    const { results } = await stmt.all<FinanceCategory>();
    return c.json({ categories: results });
  });

  app.post("/api/finance/categories", async (c) => {
    const body = await c.req.json().catch(() => null);
    const name = cleanString(body?.name);
    const type = body?.type;
    if (!name || name.length > 60) {
      return c.json({ error: "El nombre de la categoría es obligatorio (máx. 60 caracteres)" }, 400);
    }
    if (!isValidTxType(type)) {
      return c.json({ error: "Tipo de categoría inválido (expense o income)" }, 400);
    }

    const icon = cleanString(body?.icon)?.slice(0, 40) ?? "tag";
    const color = cleanString(body?.color)?.slice(0, 24) ?? (type === "income" ? "emerald" : "stone");

    const maxOrderRow = await c.env.DB.prepare(
      "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM finance_categories WHERE type = ?"
    )
      .bind(type)
      .first<{ max_order: number }>();

    const id = crypto.randomUUID();
    const sortOrder = (maxOrderRow?.max_order ?? 0) + 1;

    await c.env.DB.prepare(
      `INSERT INTO finance_categories (id, name, type, icon, color, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(id, name, type, icon, color, sortOrder)
      .run();

    const category = await c.env.DB.prepare(
      "SELECT * FROM finance_categories WHERE id = ?"
    )
      .bind(id)
      .first<FinanceCategory>();

    return c.json({ category }, 201);
  });

  app.patch("/api/finance/categories/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare(
      "SELECT * FROM finance_categories WHERE id = ?"
    )
      .bind(id)
      .first<FinanceCategory>();
    if (!existing) {
      return c.json({ error: "Categoría no encontrada" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const name = body?.name !== undefined ? cleanString(body.name) : existing.name;
    if (!name || name.length > 60) {
      return c.json({ error: "El nombre de la categoría es inválido" }, 400);
    }
    const icon =
      body?.icon !== undefined
        ? cleanString(body.icon)?.slice(0, 40) ?? existing.icon
        : existing.icon;
    const color =
      body?.color !== undefined
        ? cleanString(body.color)?.slice(0, 24) ?? existing.color
        : existing.color;
    const sortOrder =
      typeof body?.sort_order === "number" && Number.isFinite(body.sort_order)
        ? Math.trunc(body.sort_order)
        : existing.sort_order;

    await c.env.DB.prepare(
      `UPDATE finance_categories
       SET name = ?, icon = ?, color = ?, sort_order = ?
       WHERE id = ?`
    )
      .bind(name, icon, color, sortOrder, id)
      .run();

    const category = await c.env.DB.prepare(
      "SELECT * FROM finance_categories WHERE id = ?"
    )
      .bind(id)
      .first<FinanceCategory>();

    return c.json({ category });
  });

  app.delete("/api/finance/categories/:id", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare(
      "DELETE FROM finance_categories WHERE id = ?"
    )
      .bind(id)
      .run();
    if (!res.meta.changes) {
      return c.json({ error: "Categoría no encontrada" }, 404);
    }
    return c.json({ deleted: true, id });
  });

  // ---------- Monthly Transactions & Summary (Zero Carryover) ----------

  app.get("/api/finance/month", async (c) => {
    const rawMonth = cleanString(c.req.query("month")) ?? currentMonthKey();
    if (!MONTH_KEY_RE.test(rawMonth)) {
      return c.json({ error: "Formato de mes inválido (usa YYYY-MM)" }, 400);
    }

    const { results: transactions } = await c.env.DB.prepare(
      `SELECT * FROM finance_transactions
       WHERE month_key = ?
       ORDER BY date DESC, created_at DESC`
    )
      .bind(rawMonth)
      .all<FinanceTransaction>();

    const payload: FinanceMonthData = {
      month: rawMonth,
      transactions,
      summary_by_currency: buildMonthSummaryByCurrency(transactions),
    };

    return c.json(payload);
  });

  app.post("/api/finance/transactions", async (c) => {
    const body = await c.req.json().catch(() => null);
    const type = body?.type;
    if (!isValidTxType(type)) {
      return c.json({ error: "Tipo inválido (usa expense o income)" }, 400);
    }

    const amount = cleanPositiveNumber(body?.amount);
    if (amount === null) {
      return c.json({ error: "El monto debe ser un número mayor a 0" }, 400);
    }

    const date = cleanString(body?.date) ?? todayISO();
    if (!ISO_DATE_RE.test(date)) {
      return c.json({ error: "Fecha inválida (usa YYYY-MM-DD)" }, 400);
    }
    const monthKey = date.slice(0, 7);
    const currency = cleanCurrency(body?.currency);
    const note = cleanString(body?.note)?.slice(0, 400) ?? null;

    let categoryId: string | null = cleanString(body?.category_id);
    let categoryName = cleanString(body?.category_name)?.slice(0, 60) ?? "";
    let categoryIcon = cleanString(body?.category_icon)?.slice(0, 40) ?? "tag";

    if (categoryId) {
      const cat = await c.env.DB.prepare(
        "SELECT id, name, icon, type FROM finance_categories WHERE id = ?"
      )
        .bind(categoryId)
        .first<Pick<FinanceCategory, "id" | "name" | "icon" | "type">>();
      if (cat) {
        categoryName = cat.name;
        categoryIcon = cat.icon;
      } else {
        categoryId = null;
      }
    }

    if (!categoryName) {
      categoryName = type === "income" ? "Otros ingresos" : "General";
    }

    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO finance_transactions
        (id, type, amount, currency, category_id, category_name, category_icon, date, month_key, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        type,
        amount,
        currency,
        categoryId,
        categoryName,
        categoryIcon,
        date,
        monthKey,
        note
      )
      .run();

    const transaction = await c.env.DB.prepare(
      "SELECT * FROM finance_transactions WHERE id = ?"
    )
      .bind(id)
      .first<FinanceTransaction>();

    return c.json({ transaction }, 201);
  });

  app.patch("/api/finance/transactions/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare(
      "SELECT * FROM finance_transactions WHERE id = ?"
    )
      .bind(id)
      .first<FinanceTransaction>();
    if (!existing) {
      return c.json({ error: "Movimiento no encontrado" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const type = body?.type !== undefined ? body.type : existing.type;
    if (!isValidTxType(type)) {
      return c.json({ error: "Tipo inválido (usa expense o income)" }, 400);
    }

    const amount =
      body?.amount !== undefined
        ? cleanPositiveNumber(body.amount)
        : existing.amount;
    if (amount === null) {
      return c.json({ error: "El monto debe ser un número mayor a 0" }, 400);
    }

    const date =
      body?.date !== undefined ? cleanString(body.date) : existing.date;
    if (!date || !ISO_DATE_RE.test(date)) {
      return c.json({ error: "Fecha inválida (usa YYYY-MM-DD)" }, 400);
    }
    const monthKey = date.slice(0, 7);

    const currency =
      body?.currency !== undefined
        ? cleanCurrency(body.currency)
        : existing.currency;
    const note =
      body?.note !== undefined
        ? cleanString(body.note)?.slice(0, 400) ?? null
        : existing.note;

    let categoryId = existing.category_id;
    let categoryName = existing.category_name;
    let categoryIcon = existing.category_icon;

    if (body?.category_id !== undefined) {
      const nextCatId = cleanString(body.category_id);
      if (nextCatId) {
        const cat = await c.env.DB.prepare(
          "SELECT id, name, icon FROM finance_categories WHERE id = ?"
        )
          .bind(nextCatId)
          .first<Pick<FinanceCategory, "id" | "name" | "icon">>();
        if (cat) {
          categoryId = cat.id;
          categoryName = cat.name;
          categoryIcon = cat.icon;
        } else {
          categoryId = null;
        }
      } else {
        categoryId = null;
      }
    }

    if (body?.category_name !== undefined && !body?.category_id) {
      const customName = cleanString(body.category_name)?.slice(0, 60);
      if (customName) categoryName = customName;
    }
    if (body?.category_icon !== undefined && !body?.category_id) {
      const customIcon = cleanString(body.category_icon)?.slice(0, 40);
      if (customIcon) categoryIcon = customIcon;
    }

    await c.env.DB.prepare(
      `UPDATE finance_transactions
       SET type = ?, amount = ?, currency = ?, category_id = ?, category_name = ?,
           category_icon = ?, date = ?, month_key = ?, note = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(
        type,
        amount,
        currency,
        categoryId,
        categoryName,
        categoryIcon,
        date,
        monthKey,
        note,
        id
      )
      .run();

    const transaction = await c.env.DB.prepare(
      "SELECT * FROM finance_transactions WHERE id = ?"
    )
      .bind(id)
      .first<FinanceTransaction>();

    return c.json({ transaction });
  });

  app.delete("/api/finance/transactions/:id", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare(
      "DELETE FROM finance_transactions WHERE id = ?"
    )
      .bind(id)
      .run();
    if (!res.meta.changes) {
      return c.json({ error: "Movimiento no encontrado" }, 404);
    }
    return c.json({ deleted: true, id });
  });

  // ---------- Savings Goals (Alcancías / Objetivos de ahorro) ----------

  app.get("/api/finance/goals", async (c) => {
    const status = cleanString(c.req.query("status"));
    if (status && !isValidGoalStatus(status)) {
      return c.json({ error: "Estado de objetivo inválido" }, 400);
    }

    const sql = status
      ? `SELECT g.*, (SELECT COUNT(*) FROM savings_goal_entries e WHERE e.goal_id = g.id) AS entries_count
         FROM savings_goals g
         WHERE g.status = ?
         ORDER BY CASE g.status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, g.created_at DESC`
      : `SELECT g.*, (SELECT COUNT(*) FROM savings_goal_entries e WHERE e.goal_id = g.id) AS entries_count
         FROM savings_goals g
         ORDER BY CASE g.status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, g.created_at DESC`;

    const stmt = status ? c.env.DB.prepare(sql).bind(status) : c.env.DB.prepare(sql);
    const { results } = await stmt.all<SavingsGoal>();
    return c.json({ goals: results });
  });

  app.post("/api/finance/goals", async (c) => {
    const body = await c.req.json().catch(() => null);
    const name = cleanString(body?.name);
    if (!name || name.length > 80) {
      return c.json({ error: "El nombre del objetivo es obligatorio (máx. 80 caracteres)" }, 400);
    }

    const targetAmount = cleanPositiveNumber(body?.target_amount);
    if (targetAmount === null) {
      return c.json({ error: "La meta debe ser un monto mayor a 0" }, 400);
    }

    const initialAmount =
      body?.current_amount !== undefined && body?.current_amount !== null && body?.current_amount !== ""
        ? cleanNonNegativeNumber(body.current_amount)
        : 0;
    if (initialAmount === null) {
      return c.json({ error: "El ahorro inicial debe ser 0 o mayor" }, 400);
    }

    const deadline = cleanString(body?.deadline);
    if (deadline && !ISO_DATE_RE.test(deadline)) {
      return c.json({ error: "Fecha límite inválida (usa YYYY-MM-DD)" }, 400);
    }

    const currency = cleanCurrency(body?.currency);
    const icon = cleanString(body?.icon)?.slice(0, 40) ?? "piggy-bank";
    const color = cleanString(body?.color)?.slice(0, 24) ?? "emerald";
    const notes = cleanString(body?.notes)?.slice(0, 500) ?? null;
    const status: SavingsGoalStatus =
      initialAmount >= targetAmount ? "completed" : "active";

    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO savings_goals
        (id, name, target_amount, current_amount, currency, icon, color, deadline, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        name,
        targetAmount,
        initialAmount,
        currency,
        icon,
        color,
        deadline,
        status,
        notes
      )
      .run();

    if (initialAmount > 0) {
      await c.env.DB.prepare(
        `INSERT INTO savings_goal_entries (id, goal_id, amount, date, note)
         VALUES (?, ?, ?, ?, ?)`
      )
        .bind(crypto.randomUUID(), id, initialAmount, todayISO(), "Ahorro inicial")
        .run();
    }

    const goal = await c.env.DB.prepare(
      `SELECT g.*, (SELECT COUNT(*) FROM savings_goal_entries e WHERE e.goal_id = g.id) AS entries_count
       FROM savings_goals g WHERE g.id = ?`
    )
      .bind(id)
      .first<SavingsGoal>();

    return c.json({ goal }, 201);
  });

  app.patch("/api/finance/goals/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare(
      "SELECT * FROM savings_goals WHERE id = ?"
    )
      .bind(id)
      .first<SavingsGoal>();
    if (!existing) {
      return c.json({ error: "Objetivo de ahorro no encontrado" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const name = body?.name !== undefined ? cleanString(body.name) : existing.name;
    if (!name || name.length > 80) {
      return c.json({ error: "Nombre de objetivo inválido" }, 400);
    }

    const targetAmount =
      body?.target_amount !== undefined
        ? cleanPositiveNumber(body.target_amount)
        : existing.target_amount;
    if (targetAmount === null) {
      return c.json({ error: "La meta debe ser un monto mayor a 0" }, 400);
    }

    const currency =
      body?.currency !== undefined ? cleanCurrency(body.currency) : existing.currency;
    const icon =
      body?.icon !== undefined
        ? cleanString(body.icon)?.slice(0, 40) ?? existing.icon
        : existing.icon;
    const color =
      body?.color !== undefined
        ? cleanString(body.color)?.slice(0, 24) ?? existing.color
        : existing.color;
    const deadline =
      body?.deadline !== undefined ? cleanString(body.deadline) : existing.deadline;
    if (deadline && !ISO_DATE_RE.test(deadline)) {
      return c.json({ error: "Fecha límite inválida (usa YYYY-MM-DD)" }, 400);
    }
    const notes =
      body?.notes !== undefined
        ? cleanString(body.notes)?.slice(0, 500) ?? null
        : existing.notes;

    let status: SavingsGoalStatus = existing.status;
    if (body?.status !== undefined) {
      if (!isValidGoalStatus(body.status)) {
        return c.json({ error: "Estado de objetivo inválido" }, 400);
      }
      status = body.status;
    } else if (status === "active" && existing.current_amount >= targetAmount) {
      status = "completed";
    } else if (status === "completed" && existing.current_amount < targetAmount) {
      status = "active";
    }

    await c.env.DB.prepare(
      `UPDATE savings_goals
       SET name = ?, target_amount = ?, currency = ?, icon = ?, color = ?,
           deadline = ?, status = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(name, targetAmount, currency, icon, color, deadline, status, notes, id)
      .run();

    const goal = await c.env.DB.prepare(
      `SELECT g.*, (SELECT COUNT(*) FROM savings_goal_entries e WHERE e.goal_id = g.id) AS entries_count
       FROM savings_goals g WHERE g.id = ?`
    )
      .bind(id)
      .first<SavingsGoal>();

    return c.json({ goal });
  });

  app.delete("/api/finance/goals/:id", async (c) => {
    const id = c.req.param("id");
    const res = await c.env.DB.prepare(
      "DELETE FROM savings_goals WHERE id = ?"
    )
      .bind(id)
      .run();
    if (!res.meta.changes) {
      return c.json({ error: "Objetivo de ahorro no encontrado" }, 404);
    }
    return c.json({ deleted: true, id });
  });

  app.get("/api/finance/goals/:id/entries", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare(
      "SELECT id FROM savings_goals WHERE id = ?"
    )
      .bind(id)
      .first<{ id: string }>();
    if (!existing) {
      return c.json({ error: "Objetivo de ahorro no encontrado" }, 404);
    }

    const { results } = await c.env.DB.prepare(
      `SELECT * FROM savings_goal_entries
       WHERE goal_id = ?
       ORDER BY date DESC, created_at DESC`
    )
      .bind(id)
      .all<SavingsGoalEntry>();

    return c.json({ entries: results });
  });

  app.post("/api/finance/goals/:id/entries", async (c) => {
    const id = c.req.param("id");
    const existing = await c.env.DB.prepare(
      "SELECT * FROM savings_goals WHERE id = ?"
    )
      .bind(id)
      .first<SavingsGoal>();
    if (!existing) {
      return c.json({ error: "Objetivo de ahorro no encontrado" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const amount = cleanNonZeroNumber(body?.amount);
    if (amount === null) {
      return c.json({ error: "El monto debe ser un número distinto de 0" }, 400);
    }

    const date = cleanString(body?.date) ?? todayISO();
    if (!ISO_DATE_RE.test(date)) {
      return c.json({ error: "Fecha inválida (usa YYYY-MM-DD)" }, 400);
    }
    const note = cleanString(body?.note)?.slice(0, 300) ?? null;

    if (amount < 0 && Math.abs(amount) > existing.current_amount) {
      return c.json(
        { error: "No puedes retirar más dinero del que hay ahorrado en esta alcancía" },
        400
      );
    }

    const entryId = crypto.randomUUID();
    const nextAmount = Math.max(0, roundMoney(existing.current_amount + amount));
    let nextStatus: SavingsGoalStatus = existing.status;
    if (existing.status !== "archived") {
      nextStatus = nextAmount >= existing.target_amount ? "completed" : "active";
    }

    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO savings_goal_entries (id, goal_id, amount, date, note)
         VALUES (?, ?, ?, ?, ?)`
      ).bind(entryId, id, amount, date, note),
      c.env.DB.prepare(
        `UPDATE savings_goals
         SET current_amount = ?, status = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).bind(nextAmount, nextStatus, id),
    ]);

    const [goal, entry] = await Promise.all([
      c.env.DB.prepare(
        `SELECT g.*, (SELECT COUNT(*) FROM savings_goal_entries e WHERE e.goal_id = g.id) AS entries_count
         FROM savings_goals g WHERE g.id = ?`
      )
        .bind(id)
        .first<SavingsGoal>(),
      c.env.DB.prepare("SELECT * FROM savings_goal_entries WHERE id = ?")
        .bind(entryId)
        .first<SavingsGoalEntry>(),
    ]);

    return c.json({ goal, entry }, 201);
  });

  app.delete("/api/finance/goals/:id/entries/:entryId", async (c) => {
    const id = c.req.param("id");
    const entryId = c.req.param("entryId");

    const goal = await c.env.DB.prepare(
      "SELECT * FROM savings_goals WHERE id = ?"
    )
      .bind(id)
      .first<SavingsGoal>();
    if (!goal) {
      return c.json({ error: "Objetivo de ahorro no encontrado" }, 404);
    }

    const entry = await c.env.DB.prepare(
      "SELECT * FROM savings_goal_entries WHERE id = ? AND goal_id = ?"
    )
      .bind(entryId, id)
      .first<SavingsGoalEntry>();
    if (!entry) {
      return c.json({ error: "Movimiento de alcancía no encontrado" }, 404);
    }

    const nextAmount = Math.max(0, roundMoney(goal.current_amount - entry.amount));
    let nextStatus: SavingsGoalStatus = goal.status;
    if (goal.status !== "archived") {
      nextStatus = nextAmount >= goal.target_amount ? "completed" : "active";
    }

    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM savings_goal_entries WHERE id = ?").bind(entryId),
      c.env.DB.prepare(
        `UPDATE savings_goals
         SET current_amount = ?, status = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).bind(nextAmount, nextStatus, id),
    ]);

    const updatedGoal = await c.env.DB.prepare(
      `SELECT g.*, (SELECT COUNT(*) FROM savings_goal_entries e WHERE e.goal_id = g.id) AS entries_count
       FROM savings_goals g WHERE g.id = ?`
    )
      .bind(id)
      .first<SavingsGoal>();

    return c.json({ deleted: true, id: entryId, goal: updatedGoal });
  });
}
