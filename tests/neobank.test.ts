import { describe, expect, it } from "vitest";
import type {
  FinanceMonthCurrencySummary,
  FinanceTransaction,
} from "../src/shared/types";
import {
  SAVINGS_VAULT_TEMPLATES,
  buildDonutSegments,
  computeMonthHealth,
  getSubscriptionBrand,
  groupTransactionsByDate,
} from "../src/client/lib/neobank";

describe("Helpers de Tu Neobanco Personal (neobank.ts)", () => {
  it("calcula el termómetro de salud del mes (positivo, déficit y vacío)", () => {
    const positive: FinanceMonthCurrencySummary = {
      currency: "USD",
      income_total: 500,
      expense_total: 470,
      balance: 30,
      expense_by_category: [],
      income_by_category: [],
    };
    const hPos = computeMonthHealth(positive);
    expect(hPos.tone).toBe("positive");
    expect(hPos.usedPct).toBe(94);
    expect(hPos.freePct).toBe(6);
    expect(hPos.pillText).toContain("94% usado");
    expect(hPos.badgeText).toContain("6% libre");

    const negative: FinanceMonthCurrencySummary = {
      currency: "USD",
      income_total: 300,
      expense_total: 380,
      balance: -80,
      expense_by_category: [],
      income_by_category: [],
    };
    const hNeg = computeMonthHealth(negative);
    expect(hNeg.tone).toBe("negative");
    expect(hNeg.pillText).toContain("Excedido");

    const empty = computeMonthHealth(null);
    expect(empty.tone).toBe("neutral");
  });

  it("construye segmentos de Donut y agrupa movimientos por día con subtotal neto", () => {
    const segments = buildDonutSegments(
      [
        { category_id: "1", category_name: "Deuda", category_icon: "banknote", total: 250, count: 1, pct: 53.2 },
        { category_id: "2", category_name: "Familia", category_icon: "heart", total: 220, count: 3, pct: 46.8 },
      ],
      470
    );
    expect(segments).toHaveLength(2);
    expect(segments[0].label).toBe("Deuda");
    expect(segments[1].dashOffset).toBeLessThan(0);

    const txs: FinanceTransaction[] = [
      {
        id: "t1",
        type: "expense",
        amount: 250,
        currency: "USD",
        category_id: "1",
        category_name: "Deuda",
        category_icon: "banknote",
        date: "2026-12-13",
        month_key: "2026-12",
        note: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "t2",
        type: "expense",
        amount: 120,
        currency: "USD",
        category_id: "2",
        category_name: "Familia",
        category_icon: "heart",
        date: "2026-12-13",
        month_key: "2026-12",
        note: "Cumple Mama",
        created_at: "",
        updated_at: "",
      },
      {
        id: "t3",
        type: "income",
        amount: 500,
        currency: "USD",
        category_id: "3",
        category_name: "4geeks",
        category_icon: "coins",
        date: "2026-12-02",
        month_key: "2026-12",
        note: "Pago Mensual",
        created_at: "",
        updated_at: "",
      },
    ];

    const groups = groupTransactionsByDate(txs);
    expect(groups).toHaveLength(2);
    expect(groups[0].date).toBe("2026-12-13");
    expect(groups[0].net).toBe(-370);
    expect(groups[0].items).toHaveLength(2);
    expect(groups[1].date).toBe("2026-12-02");
    expect(groups[1].net).toBe(500);
  });

  it("resuelve identidades de marca para suscripciones y expone 3 plantillas de alcancías", () => {
    expect(getSubscriptionBrand("Netflix").monogram).toBe("N");
    expect(getSubscriptionBrand("Amazon Prime").monogram).toBe("a");
    expect(getSubscriptionBrand("Google AI PRO").monogram).toBe("✦");
    expect(getSubscriptionBrand("Google ONE").monogram).toBe("1");
    expect(getSubscriptionBrand("Mi Servicio Custom").monogram).toBe("M");
    expect(SAVINGS_VAULT_TEMPLATES).toHaveLength(3);
  });
});
