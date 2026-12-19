import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index";
import type { Debt } from "../src/shared/types";
import { summarizeDebtsByCurrency } from "../src/client/lib/finance";
import {
  buildReceiptText,
  buildWhatsAppBalanceText,
  getDebtConceptEmoji,
  getDebtProgressPct,
  getDebtRemaining,
  getNextDueDate,
  getWalletCardTheme,
} from "../src/client/lib/debtWallet";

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

describe("Billetera de Deudas: abonos parciales y saldar todo", () => {
  let db: D1Database;
  let contactId: string;
  let otherContactId: string;

  beforeEach(async () => {
    db = createInMemoryD1();
    const c1 = await req(db, "/api/contacts", {
      method: "POST",
      body: JSON.stringify({ name: "Valeria Flores", circle: "Familia" }),
    });
    contactId = ((await c1.json()) as { contact: { id: string } }).contact.id;

    const c2 = await req(db, "/api/contacts", {
      method: "POST",
      body: JSON.stringify({ name: "Ana Pérez", circle: "Amigos" }),
    });
    otherContactId = ((await c2.json()) as { contact: { id: string } }).contact.id;
  });

  it("permite abonos parciales y salda automáticamente al completar el total", async () => {
    const createRes = await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: contactId,
        direction: "owed_by_me",
        amount: 24,
        currency: "USD",
        concept: "Préstamo",
        due_date: "2027-01-05",
        notes: "Transferencia rápida",
      }),
    });
    expect(createRes.status).toBe(201);
    const { debt } = (await createRes.json()) as { debt: Debt };
    expect(debt.paid_amount).toBe(0);
    expect(debt.status).toBe("open");

    // Primer abono parcial ($10)
    const pay1 = await req(db, `/api/debts/${debt.id}/pay`, {
      method: "POST",
      body: JSON.stringify({ amount: 10, note: "Pago Móvil" }),
    });
    expect(pay1.status).toBe(200);
    const pay1Data = (await pay1.json()) as {
      debt: Debt;
      settled: boolean;
      applied_amount: number;
      remaining: number;
    };
    expect(pay1Data.settled).toBe(false);
    expect(pay1Data.applied_amount).toBe(10);
    expect(pay1Data.remaining).toBe(14);
    expect(pay1Data.debt.paid_amount).toBe(10);
    expect(pay1Data.debt.status).toBe("open");
    expect(pay1Data.debt.notes).toContain("Pago Móvil");

    // Segundo abono que completa el saldo ($14)
    const pay2 = await req(db, `/api/debts/${debt.id}/pay`, {
      method: "POST",
      body: JSON.stringify({ amount: 14, note: "Efectivo" }),
    });
    expect(pay2.status).toBe(200);
    const pay2Data = (await pay2.json()) as {
      debt: Debt;
      settled: boolean;
      remaining: number;
    };
    expect(pay2Data.settled).toBe(true);
    expect(pay2Data.remaining).toBe(0);
    expect(pay2Data.debt.status).toBe("settled");
    expect(pay2Data.debt.paid_amount).toBe(24);
    expect(pay2Data.debt.settled_at).toBeTruthy();

    // No permite abonar una deuda ya saldada
    const pay3 = await req(db, `/api/debts/${debt.id}/pay`, {
      method: "POST",
      body: JSON.stringify({ amount: 5 }),
    });
    expect(pay3.status).toBe(400);

    // Reabrir reinicia paid_amount a 0 y limpia settled_at
    const reopen = await req(db, `/api/debts/${debt.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "open" }),
    });
    expect(reopen.status).toBe(200);
    const reopened = ((await reopen.json()) as { debt: Debt }).debt;
    expect(reopened.status).toBe("open");
    expect(reopened.paid_amount).toBe(0);
    expect(reopened.settled_at).toBeNull();
  });

  it("rechaza abonos inválidos y liquida todas las deudas abiertas con settle-all", async () => {
    const d1Res = await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: contactId,
        direction: "owed_by_me",
        amount: 20,
        currency: "USD",
        concept: "Comida",
      }),
    });
    const d1 = ((await d1Res.json()) as { debt: Debt }).debt;

    await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: contactId,
        direction: "owed_to_me",
        amount: 50,
        currency: "USD",
        concept: "Entradas",
      }),
    });

    await req(db, "/api/debts", {
      method: "POST",
      body: JSON.stringify({
        contact_id: otherContactId,
        direction: "owed_to_me",
        amount: 15,
        currency: "USD",
        concept: "Transporte",
      }),
    });

    const badPay = await req(db, `/api/debts/${d1.id}/pay`, {
      method: "POST",
      body: JSON.stringify({ amount: -5 }),
    });
    expect(badPay.status).toBe(400);

    const badPatch = await req(db, `/api/debts/${d1.id}`, {
      method: "PATCH",
      body: JSON.stringify({ paid_amount: -2 }),
    });
    expect(badPatch.status).toBe(400);

    // Saldar todo de contactId
    const settleRes = await req(db, `/api/contacts/${contactId}/debts/settle-all`, {
      method: "POST",
    });
    expect(settleRes.status).toBe(200);
    const settleData = (await settleRes.json()) as {
      settled_count: number;
      debts: Debt[];
    };
    expect(settleData.settled_count).toBe(2);
    expect(settleData.debts.every((d) => d.status === "settled")).toBe(true);
    expect(settleData.debts.every((d) => d.paid_amount === d.amount)).toBe(true);

    // El otro contacto sigue con su deuda abierta
    const otherRes = await req(db, `/api/debts?contact_id=${otherContactId}`);
    const otherDebts = ((await otherRes.json()) as { debts: Debt[] }).debts;
    expect(otherDebts).toHaveLength(1);
    expect(otherDebts[0].status).toBe("open");

    // Contacto inexistente devuelve 404
    const missing = await req(db, "/api/contacts/no-existe/debts/settle-all", {
      method: "POST",
    });
    expect(missing.status).toBe(404);
  });

  it("calcula saldo neto descontando abonos y genera textos de WhatsApp y recibo", () => {
    const partialDebt: Debt = {
      id: "d-1",
      contact_id: "c-1",
      direction: "owed_by_me",
      amount: 24,
      paid_amount: 10,
      currency: "USD",
      concept: "Préstamo",
      date: "2026-12-01",
      due_date: "2027-01-05",
      status: "open",
      settled_at: null,
      notes: "Transferencia rápida",
      created_at: "2026-12-01T10:00:00Z",
      updated_at: "2026-12-01T10:00:00Z",
    };

    const summary = summarizeDebtsByCurrency([partialDebt]);
    expect(summary).toHaveLength(1);
    expect(summary[0].owedByMe).toBe(14);
    expect(summary[0].net).toBe(-14);

    expect(getDebtRemaining(partialDebt)).toBe(14);
    expect(getDebtProgressPct(partialDebt)).toBe(42);
    expect(getWalletCardTheme(-14)).toBe("owed_by_me");
    expect(getWalletCardTheme(14)).toBe("owed_to_me");
    expect(getWalletCardTheme(0)).toBe("settled");
    expect(getNextDueDate([partialDebt])).toBe("2027-01-05");
    expect(getDebtConceptEmoji("Cena de pizza")).toBe("🍔");
    expect(getDebtConceptEmoji("Uber al aeropuerto")).toBe("🚗");
    expect(getDebtConceptEmoji("Entradas de cine")).toBe("🎟️");
    expect(getDebtConceptEmoji("Compras del súper")).toBe("🛍️");

    const waText = buildWhatsAppBalanceText("Valeria Flores", summary, [partialDebt]);
    expect(waText).toContain("Valeria");
    expect(waText).toContain("Préstamo");

    const settledDebt: Debt = {
      ...partialDebt,
      status: "settled",
      paid_amount: 24,
      settled_at: "2026-12-02",
      notes: "Pagado por Pago Móvil",
    };
    const receipt = buildReceiptText(settledDebt, "Alex", "Valeria Flores");
    expect(receipt).toContain("PAGADO");
    expect(receipt).toContain("Alex ↔ Valeria");
    expect(receipt).toContain("Pagado por Pago Móvil");
  });
});
