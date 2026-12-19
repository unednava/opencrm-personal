import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { advanceBillingDate } from "../src/worker/index";
import type {
  Debt,
  ExportBundle,
  FinanceCategory,
  FinanceMonthData,
  FinanceTransaction,
  SavingsGoal,
  SavingsGoalEntry,
  Subscription,
} from "../src/shared/types";
import {
  formatMoney,
  monthlyEquivalent,
  summarizeDebtsByCurrency,
  summarizeSubscriptionsByCurrency,
  yearlyEquivalent,
} from "../src/client/lib/finance";

function createInMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  for (const file of [
    "migrations/0001_init.sql",
    "migrations/0002_tasks.sql",
    "migrations/0003_finance.sql",
    "migrations/0004_security.sql",
    "migrations/0005_finance_monthly_goals.sql",
    "migrations/0010_debts_partial_payments.sql",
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

async function req(
  db: D1Database,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return app.fetch(
    new Request(`http://localhost${path}`, { ...init, headers }),
    { DB: db }
  );
}

describe("API /api/subscriptions", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createInMemoryD1();
  });

  it("crea, lista con filtros, edita/pausa y elimina suscripciones", async () => {
    const c1 = await req(db, "/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        name: "Spotify",
        amount: 9.99,
        currency: "usd",
        billing_cycle: "monthly",
        category: "Música",
        next_billing_date: "2026-12-15",
      }),
    });
    expect(c1.status).toBe(201);
    const { subscription: sub1 } = (await c1.json()) as {
      subscription: Subscription;
    };
    expect(sub1.name).toBe("Spotify");
    expect(sub1.currency).toBe("USD");
    expect(sub1.status).toBe("active");

    const c2 = await req(db, "/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        name: "iCloud+",
        amount: 2.99,
        currency: "USD",
        billing_cycle: "monthly",
        category: "Nube",
        status: "paused",
      }),
    });
    expect(c2.status).toBe(201);

    // Listar todas
    const allRes = await req(db, "/api/subscriptions");
    expect(allRes.status).toBe(200);
    const allData = (await allRes.json()) as { subscriptions: Subscription[] };
    expect(allData.subscriptions).toHaveLength(2);

    // Filtrar por status y category
    const activeRes = await req(db, "/api/subscriptions?status=active");
    const activeData = (await activeRes.json()) as {
      subscriptions: Subscription[];
    };
    expect(activeData.subscriptions).toHaveLength(1);
    expect(activeData.subscriptions[0].name).toBe("Spotify");

    const catRes = await req(
      db,
      `/api/subscriptions?category=${encodeURIComponent("Nube")}`
    );
    const catData = (await catRes.json()) as { subscriptions: Subscription[] };
    expect(catData.subscriptions).toHaveLength(1);
    expect(catData.subscriptions[0].name).toBe("iCloud+");

    // Pausar y editar monto
    const patchRes = await req(db, `/api/subscriptions/${sub1.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "paused", amount: 11.99 }),
    });
    expect(patchRes.status).toBe(200);
    const { subscription: updated } = (await patchRes.json()) as {
      subscription: Subscription;
    };
    expect(updated.status).toBe("paused");
    expect(updated.amount).toBe(11.99);

    // Eliminar
    const delRes = await req(db, `/api/subscriptions/${sub1.id}`, {
      method: "DELETE",
    });
    expect(delRes.status).toBe(200);

    const afterRes = await req(db, "/api/subscriptions");
    const afterData = (await afterRes.json()) as {
      subscriptions: Subscription[];
    };
    expect(afterData.subscriptions).toHaveLength(1);
  });

  it("valida errores 400 y 404 en /api/subscriptions", async () => {
    expect(
      (
        await req(db, "/api/subscriptions", {
          method: "POST",
          body: "{invalido",
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(db, "/api/subscriptions", {
          method: "POST",
          body: "[]",
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(db, "/api/subscriptions", {
          method: "POST",
          body: JSON.stringify({ name: "  ", amount: 10 }),
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(db, "/api/subscriptions", {
          method: "POST",
          body: JSON.stringify({ name: "Test", amount: -5 }),
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(db, "/api/subscriptions/no-existe", {
          method: "PATCH",
          body: JSON.stringify({ status: "paused" }),
        })
      ).status
    ).toBe(404);

    expect(
      (
        await req(db, "/api/subscriptions/no-existe", {
          method: "DELETE",
        })
      ).status
    ).toBe(404);
  });

  it("POST /api/subscriptions/:id/pay avanza next_billing_date, persiste en D1 y devuelve 404 si no existe", async () => {
    const createRes = await req(db, "/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        name: "Netflix",
        amount: 15.99,
        currency: "USD",
        billing_cycle: "monthly",
        category: "Streaming",
        next_billing_date: "2026-01-31",
      }),
    });
    expect(createRes.status).toBe(201);
    const { subscription: created } = (await createRes.json()) as {
      subscription: Subscription;
    };

    const payRes = await req(db, `/api/subscriptions/${created.id}/pay`, {
      method: "POST",
    });
    expect(payRes.status).toBe(200);
    const payData = (await payRes.json()) as {
      subscription: Subscription;
      previous_billing_date: string | null;
      next_billing_date: string;
    };
    expect(payData.previous_billing_date).toBe("2026-01-31");
    expect(payData.next_billing_date).toBe("2026-02-28");
    expect(payData.subscription.next_billing_date).toBe("2026-02-28");

    const listRes = await req(db, "/api/subscriptions");
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { subscriptions: Subscription[] };
    expect(listData.subscriptions).toHaveLength(1);
    expect(listData.subscriptions[0].next_billing_date).toBe("2026-02-28");

    const notFoundRes = await req(db, "/api/subscriptions/no-existe/pay", {
      method: "POST",
    });
    expect(notFoundRes.status).toBe(404);
  });
});

describe("API /api/debts y su integración", () => {
  let db: D1Database;
  let contactId: string;

  beforeEach(async () => {
    db = createInMemoryD1();
    const res = await req(db, "/api/contacts", {
      method: "POST",
      body: JSON.stringify({ name: "Elena Noguera", circle: "Familia" }),
    });
    contactId = ((await res.json()) as { contact: { id: string } }).contact.id;
  });

  it("crea deudas owed_to_me/owed_by_me, salda/reabre con settled_at y elimina", async () => {
    const c1 = await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: contactId,
        direction: "owed_to_me",
        amount: 50,
        currency: "USD",
        concept: "Cena compartida",
        date: "2026-12-01",
      }),
    });
    expect(c1.status).toBe(201);
    const { debt: d1 } = (await c1.json()) as { debt: Debt };
    expect(d1.status).toBe("open");
    expect(d1.settled_at).toBeNull();
    expect(d1.contact?.name).toBe("Elena Noguera");

    const c2 = await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: contactId,
        direction: "owed_by_me",
        amount: 20,
        currency: "USD",
        concept: "Café",
      }),
    });
    expect(c2.status).toBe(201);

    // Saldar d1
    const settleRes = await req(db, `/api/debts/${d1.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "settled" }),
    });
    expect(settleRes.status).toBe(200);
    const { debt: settled } = (await settleRes.json()) as { debt: Debt };
    expect(settled.status).toBe("settled");
    expect(settled.settled_at).toBeTruthy();

    // Reabrir d1 -> limpia settled_at
    const reopenRes = await req(db, `/api/debts/${d1.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "open" }),
    });
    expect(reopenRes.status).toBe(200);
    const { debt: reopened } = (await reopenRes.json()) as { debt: Debt };
    expect(reopened.status).toBe("open");
    expect(reopened.settled_at).toBeNull();

    // Filtrar por direction
    const owedToMeRes = await req(db, "/api/debts?direction=owed_to_me");
    const owedToMeData = (await owedToMeRes.json()) as { debts: Debt[] };
    expect(owedToMeData.debts).toHaveLength(1);

    // Eliminar d1
    const delRes = await req(db, `/api/debts/${d1.id}`, { method: "DELETE" });
    expect(delRes.status).toBe(200);
  });

  it("valida errores 400/404 y eliminación en cascada al borrar contacto", async () => {
    expect(
      (
        await req(db, "/api/debts", {
          method: "POST",
          body: "[]",
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(db, "/api/debts", {
          method: "POST",
          body: JSON.stringify({
            contact_id: "contacto-fantasma",
            direction: "owed_to_me",
            amount: 10,
            concept: "Préstamo",
          }),
        })
      ).status
    ).toBe(404);

    expect(
      (
        await req(db, "/api/debts", {
          method: "POST",
          body: JSON.stringify({
            contact_id: contactId,
            direction: "otra",
            amount: 10,
            concept: "Préstamo",
          }),
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(db, "/api/debts", {
          method: "POST",
          body: JSON.stringify({
            contact_id: contactId,
            direction: "owed_to_me",
            amount: 0,
            concept: "Préstamo",
          }),
        })
      ).status
    ).toBe(400);

    expect(
      (
        await req(db, "/api/debts", {
          method: "POST",
          body: JSON.stringify({
            contact_id: contactId,
            direction: "owed_to_me",
            amount: 15,
            concept: "   ",
          }),
        })
      ).status
    ).toBe(400);

    // Crear deuda y luego borrar contacto -> cascada
    await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: contactId,
        direction: "owed_to_me",
        amount: 35,
        concept: "Entradas",
      }),
    });

    await req(db, `/api/contacts/${contactId}`, { method: "DELETE" });
    const listAfter = await req(db, "/api/debts");
    const listData = (await listAfter.json()) as { debts: Debt[] };
    expect(listData.debts).toHaveLength(0);
  });

  it("incluye debts en GET /api/contacts/:id, finanzas en /api/dashboard y /api/export/json v1.2", async () => {
    await req(db, "/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        name: "Netflix",
        amount: 15,
        currency: "USD",
        billing_cycle: "monthly",
        status: "active",
      }),
    });
    await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: contactId,
        direction: "owed_to_me",
        amount: 40,
        currency: "USD",
        concept: "Pasaje",
      }),
    });

    const contactRes = await req(db, `/api/contacts/${contactId}`);
    expect(contactRes.status).toBe(200);
    const contactData = (await contactRes.json()) as {
      contact: { debts: Debt[] };
    };
    expect(contactData.contact.debts).toHaveLength(1);
    expect(contactData.contact.debts[0].concept).toBe("Pasaje");

    const dashRes = await req(db, "/api/dashboard");
    expect(dashRes.status).toBe(200);
    const dashData = (await dashRes.json()) as {
      stats: { active_subscriptions_count: number; open_debts_count: number };
      upcoming_subscriptions: Subscription[];
      open_debts: Debt[];
    };
    expect(dashData.stats.active_subscriptions_count).toBe(1);
    expect(dashData.stats.open_debts_count).toBe(1);
    expect(dashData.upcoming_subscriptions).toHaveLength(1);
    expect(dashData.open_debts).toHaveLength(1);

    const exportRes = await req(db, "/api/export/json");
    expect(exportRes.status).toBe(200);
    const bundle = (await exportRes.json()) as {
      version: string;
      stats: { subscriptions: number; debts: number };
      subscriptions: Subscription[];
      debts: Debt[];
    };
    expect(bundle.version).toBe("1.4");
    expect(bundle.stats.subscriptions).toBe(1);
    expect(bundle.stats.debts).toBe(1);
    expect(bundle.subscriptions).toHaveLength(1);
    expect(bundle.debts).toHaveLength(1);
  });
});

describe("finance.ts helpers", () => {
  it("formatea montos y calcula equivalentes mensuales y anuales", () => {
    expect(formatMoney(100, "VES")).toContain("Bs.");
    expect(formatMoney(12.5, "USD")).toContain("12");
    expect(formatMoney(10, "INVALID")).toBe("INVALID 10.00");

    expect(monthlyEquivalent(120, "yearly")).toBe(10);
    expect(monthlyEquivalent(12, "weekly")).toBe(52);
    expect(monthlyEquivalent(15, "monthly")).toBe(15);
    expect(monthlyEquivalent(-5, "monthly")).toBe(0);

    expect(yearlyEquivalent(10, "monthly")).toBe(120);
    expect(yearlyEquivalent(10, "weekly")).toBe(520);
    expect(yearlyEquivalent(99, "yearly")).toBe(99);
  });

  it("resume suscripciones activas y deudas abiertas por moneda", () => {
    const subs: Subscription[] = [
      {
        id: "1",
        name: "A",
        amount: 10,
        currency: "USD",
        billing_cycle: "monthly",
        next_billing_date: null,
        category: "Streaming",
        status: "active",
        payment_method: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "2",
        name: "B",
        amount: 120,
        currency: "USD",
        billing_cycle: "yearly",
        next_billing_date: null,
        category: "Nube",
        status: "active",
        payment_method: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "3",
        name: "C (pausada)",
        amount: 50,
        currency: "EUR",
        billing_cycle: "monthly",
        next_billing_date: null,
        category: "Otros",
        status: "paused",
        payment_method: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
    ];
    expect(summarizeSubscriptionsByCurrency(subs)).toEqual([
      {
        currency: "USD",
        monthlyTotal: 20,
        yearlyTotal: 240,
        activeCount: 2,
      },
    ]);

    const debts: Debt[] = [
      {
        id: "d1",
        contact_id: "c1",
        direction: "owed_to_me",
        amount: 50,
        currency: "USD",
        concept: "Cena",
        date: "2026-12-01",
        due_date: null,
        status: "open",
        settled_at: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "d2",
        contact_id: "c1",
        direction: "owed_by_me",
        amount: 15,
        currency: "USD",
        concept: "Taxi",
        date: "2026-12-01",
        due_date: null,
        status: "open",
        settled_at: null,
        notes: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "d3",
        contact_id: "c1",
        direction: "owed_to_me",
        amount: 100,
        currency: "USD",
        concept: "Saldada",
        date: "2026-11-01",
        due_date: null,
        status: "settled",
        settled_at: "2026-11-05",
        notes: null,
        created_at: "",
        updated_at: "",
      },
    ];
    expect(summarizeDebtsByCurrency(debts)).toEqual([
      {
        currency: "USD",
        owedToMe: 50,
        owedByMe: 15,
        net: 35,
        openCount: 2,
      },
    ]);
  });
});

describe("advanceBillingDate", () => {
  it("avanza ciclo semanal (+7 días) incluyendo cruce de mes y año", () => {
    expect(advanceBillingDate("2026-12-01", "weekly")).toBe("2026-12-08");
    expect(advanceBillingDate("2026-12-28", "weekly")).toBe("2027-01-04");
  });

  it("avanza ciclo mensual normal y ajusta fin de mes (normal y bisiesto)", () => {
    expect(advanceBillingDate("2026-03-15", "monthly")).toBe("2026-04-15");
    expect(advanceBillingDate("2026-12-15", "monthly")).toBe("2027-01-15");
    expect(advanceBillingDate("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(advanceBillingDate("2024-01-31", "monthly")).toBe("2024-02-29");
  });

  it("avanza ciclo anual y ajusta 29 de febrero en año no bisiesto", () => {
    expect(advanceBillingDate("2024-02-29", "yearly")).toBe("2025-02-28");
    expect(advanceBillingDate("2026-05-10", "yearly")).toBe("2027-05-10");
  });

  it("usa fallbackToday cuando la fecha actual es null", () => {
    expect(advanceBillingDate(null, "monthly", "2026-01-31")).toBe("2026-02-28");
    expect(advanceBillingDate(null, "weekly", "2026-06-10")).toBe("2026-06-17");
  });
});

describe("Finanzas v2: control mensual sin arrastre", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createInMemoryD1();
  });

  it("mantiene cero arrastre entre meses (diciembre no se traspasa a enero)", async () => {
    const incRes = await req(db, "/api/finance/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "income",
        amount: 500,
        currency: "USD",
        category_id: "cat-inc-salario",
        date: "2026-12-05",
        note: "Salario diciembre",
      }),
    });
    expect(incRes.status).toBe(201);

    const expRes = await req(db, "/api/finance/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "expense",
        amount: 125,
        currency: "USD",
        category_id: "cat-exp-mercado",
        date: "2026-12-10",
        note: "Compras",
      }),
    });
    expect(expRes.status).toBe(201);

    const decRes = await req(db, "/api/finance/month?month=2026-12");
    expect(decRes.status).toBe(200);
    const dec = (await decRes.json()) as FinanceMonthData;
    expect(dec.month).toBe("2026-12");
    expect(dec.transactions).toHaveLength(2);
    expect(dec.summary_by_currency).toHaveLength(1);
    expect(dec.summary_by_currency[0].income_total).toBe(500);
    expect(dec.summary_by_currency[0].expense_total).toBe(125);
    expect(dec.summary_by_currency[0].balance).toBe(375);

    const janRes = await req(db, "/api/finance/month?month=2027-01");
    expect(janRes.status).toBe(200);
    const jan = (await janRes.json()) as FinanceMonthData;
    expect(jan.month).toBe("2027-01");
    expect(jan.transactions).toEqual([]);
    expect(jan.summary_by_currency).toEqual([]);
  });

  it("gestiona categorías CRUD y conserva snapshot en movimientos al eliminar la categoría", async () => {
    const listRes = await req(db, "/api/finance/categories");
    expect(listRes.status).toBe(200);
    const { categories: seeded } = (await listRes.json()) as {
      categories: FinanceCategory[];
    };
    expect(seeded.length).toBeGreaterThanOrEqual(18);

    const createRes = await req(db, "/api/finance/categories", {
      method: "POST",
      body: JSON.stringify({
        name: "Mascotas",
        type: "expense",
        icon: "heart",
        color: "amber",
      }),
    });
    expect(createRes.status).toBe(201);
    const { category } = (await createRes.json()) as {
      category: FinanceCategory;
    };
    expect(category.name).toBe("Mascotas");

    const txRes = await req(db, "/api/finance/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "expense",
        amount: 42.5,
        currency: "USD",
        category_id: category.id,
        date: "2026-12-12",
      }),
    });
    expect(txRes.status).toBe(201);
    const { transaction: createdTx } = (await txRes.json()) as {
      transaction: FinanceTransaction;
    };
    expect(createdTx.category_name).toBe("Mascotas");
    expect(createdTx.category_icon).toBe("heart");

    const patchRes = await req(db, `/api/finance/categories/${category.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name: "Veterinaria", icon: "stethoscope" }),
    });
    expect(patchRes.status).toBe(200);
    const { category: updated } = (await patchRes.json()) as {
      category: FinanceCategory;
    };
    expect(updated.name).toBe("Veterinaria");

    const delRes = await req(db, `/api/finance/categories/${category.id}`, {
      method: "DELETE",
    });
    expect(delRes.status).toBe(200);

    const monthRes = await req(db, "/api/finance/month?month=2026-12");
    const monthData = (await monthRes.json()) as FinanceMonthData;
    expect(monthData.transactions).toHaveLength(1);
    expect(monthData.transactions[0].category_id).toBeNull();
    expect(monthData.transactions[0].category_name).toBe("Mascotas");
    expect(monthData.transactions[0].category_icon).toBe("heart");
  });

  it("crea, edita (cambiando de mes), elimina movimientos y valida errores 400/404", async () => {
    const cRes = await req(db, "/api/finance/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "expense",
        amount: 30,
        currency: "USD",
        category_id: "cat-exp-delivery",
        date: "2026-12-11",
        note: "Almuerzo",
      }),
    });
    expect(cRes.status).toBe(201);
    const { transaction: tx } = (await cRes.json()) as {
      transaction: FinanceTransaction;
    };
    expect(tx.month_key).toBe("2026-12");

    // Mover a enero 2027 cambiando la fecha
    const pRes = await req(db, `/api/finance/transactions/${tx.id}`, {
      method: "PATCH",
      body: JSON.stringify({ date: "2027-01-03", amount: 35 }),
    });
    expect(pRes.status).toBe(200);
    const { transaction: moved } = (await pRes.json()) as {
      transaction: FinanceTransaction;
    };
    expect(moved.month_key).toBe("2027-01");
    expect(moved.amount).toBe(35);

    const decAfter = (await (
      await req(db, "/api/finance/month?month=2026-12")
    ).json()) as FinanceMonthData;
    expect(decAfter.transactions).toHaveLength(0);

    const janAfter = (await (
      await req(db, "/api/finance/month?month=2027-01")
    ).json()) as FinanceMonthData;
    expect(janAfter.transactions).toHaveLength(1);
    expect(janAfter.transactions[0].amount).toBe(35);

    // Eliminar
    const dRes = await req(db, `/api/finance/transactions/${tx.id}`, {
      method: "DELETE",
    });
    expect(dRes.status).toBe(200);

    // Errores 400 / 404
    expect(
      (
        await req(db, "/api/finance/month?month=2026-13")
      ).status
    ).toBe(400);
    expect(
      (
        await req(db, "/api/finance/transactions", {
          method: "POST",
          body: JSON.stringify({ type: "expense", amount: 0 }),
        })
      ).status
    ).toBe(400);
    expect(
      (
        await req(db, "/api/finance/transactions", {
          method: "POST",
          body: JSON.stringify({ type: "expense", amount: 0.001 }),
        })
      ).status
    ).toBe(400);
    expect(
      (
        await req(db, "/api/finance/transactions/no-existe", {
          method: "PATCH",
          body: JSON.stringify({ amount: 10 }),
        })
      ).status
    ).toBe(404);
    expect(
      (
        await req(db, "/api/finance/transactions/no-existe", {
          method: "DELETE",
        })
      ).status
    ).toBe(404);
  });
});

describe("Finanzas v2: alcancías (savings goals) y exportación v1.3", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createInMemoryD1();
  });

  it("crea alcancías con y sin ahorro inicial, aporta, auto-completa, retira, rechaza sobregiro y recalcula al borrar", async () => {
    // Sin ahorro inicial
    const emptyRes = await req(db, "/api/finance/goals", {
      method: "POST",
      body: JSON.stringify({
        name: "Fondo emergencias",
        target_amount: 1000,
        currency: "USD",
      }),
    });
    expect(emptyRes.status).toBe(201);
    const { goal: emptyGoal } = (await emptyRes.json()) as {
      goal: SavingsGoal;
    };
    expect(emptyGoal.current_amount).toBe(0);
    expect(emptyGoal.entries_count).toBe(0);
    expect(emptyGoal.status).toBe("active");

    // Con ahorro inicial (crea entrada inicial automática)
    const initRes = await req(db, "/api/finance/goals", {
      method: "POST",
      body: JSON.stringify({
        name: "Laptop nueva",
        target_amount: 500,
        current_amount: 200,
        currency: "USD",
        icon: "laptop",
      }),
    });
    expect(initRes.status).toBe(201);
    const { goal: laptopGoal } = (await initRes.json()) as {
      goal: SavingsGoal;
    };
    expect(laptopGoal.current_amount).toBe(200);
    expect(laptopGoal.entries_count).toBe(1);
    expect(laptopGoal.status).toBe("active");

    // Aportar +300 -> alcanza la meta y se auto-completa
    const depRes = await req(
      db,
      `/api/finance/goals/${laptopGoal.id}/entries`,
      {
        method: "POST",
        body: JSON.stringify({
          amount: 300,
          date: "2026-12-13",
          note: "Bono",
        }),
      }
    );
    expect(depRes.status).toBe(201);
    const depData = (await depRes.json()) as {
      goal: SavingsGoal;
      entry: SavingsGoalEntry;
    };
    expect(depData.goal.current_amount).toBe(500);
    expect(depData.goal.status).toBe("completed");

    // Intentar retirar más del saldo actual -> 400
    const overRes = await req(
      db,
      `/api/finance/goals/${laptopGoal.id}/entries`,
      {
        method: "POST",
        body: JSON.stringify({ amount: -600 }),
      }
    );
    expect(overRes.status).toBe(400);

    // Retirar -100 -> baja a 400 y vuelve a active
    const wdRes = await req(
      db,
      `/api/finance/goals/${laptopGoal.id}/entries`,
      {
        method: "POST",
        body: JSON.stringify({ amount: -100, note: "Imprevisto" }),
      }
    );
    expect(wdRes.status).toBe(201);
    const wdData = (await wdRes.json()) as {
      goal: SavingsGoal;
      entry: SavingsGoalEntry;
    };
    expect(wdData.goal.current_amount).toBe(400);
    expect(wdData.goal.status).toBe("active");

    // Eliminar el movimiento de retiro -> vuelve a 500 y completed
    const delEntryRes = await req(
      db,
      `/api/finance/goals/${laptopGoal.id}/entries/${wdData.entry.id}`,
      { method: "DELETE" }
    );
    expect(delEntryRes.status).toBe(200);
    const delEntryData = (await delEntryRes.json()) as {
      deleted: boolean;
      goal: SavingsGoal;
    };
    expect(delEntryData.deleted).toBe(true);
    expect(delEntryData.goal.current_amount).toBe(500);
    expect(delEntryData.goal.status).toBe("completed");
  });

  it("incluye finance_categories, finance_transactions, savings_goals y savings_goal_entries en /api/export/json v1.3", async () => {
    await req(db, "/api/finance/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "income",
        amount: 150,
        currency: "USD",
        category_id: "cat-inc-freelance",
        date: "2026-12-13",
      }),
    });

    await req(db, "/api/finance/goals", {
      method: "POST",
      body: JSON.stringify({
        name: "Viaje",
        target_amount: 800,
        current_amount: 100,
      }),
    });

    const exportRes = await req(db, "/api/export/json");
    expect(exportRes.status).toBe(200);
    const bundle = (await exportRes.json()) as ExportBundle;
    expect(bundle.version).toBe("1.4");
    expect(bundle.finance_categories?.length).toBeGreaterThanOrEqual(18);
    expect(bundle.finance_transactions).toHaveLength(1);
    expect(bundle.savings_goals).toHaveLength(1);
    expect(bundle.savings_goal_entries).toHaveLength(1);
    expect(bundle.stats.finance_transactions).toBe(1);
    expect(bundle.stats.savings_goals).toBe(1);
    expect(bundle.stats.savings_goal_entries).toBe(1);
  });
});
