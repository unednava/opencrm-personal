import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import app, { type Env } from "../src/worker/index";
import type { Gift } from "../src/shared/types";
import {
  daysUntilBirthday,
  partitionGifts,
  resolveGiftStage,
  safeStoreHref,
  storeDisplayLabel,
} from "../src/client/lib/giftStore";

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
    sqlite.exec(readFileSync(resolve(process.cwd(), file), "utf8"));
  }

  function makeStatement(sql: string, bound: unknown[] = []) {
    const params = () => bound as SQLInputValue[];
    return {
      bind(...values: unknown[]) {
        return makeStatement(sql, values);
      },
      async first<T = Record<string, unknown>>() {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...params());
        return (row ?? null) as T | null;
      },
      async all<T = Record<string, unknown>>() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...params()) as T[];
        return { results, success: true, meta: {} };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const res = stmt.run(...params());
        return {
          results: [],
          success: true,
          meta: { changes: Number(res.changes ?? 0) },
        };
      },
    };
  }

  return {
    prepare(sql: string) {
      return makeStatement(sql);
    },
    async batch(statements: Array<{ run(): Promise<unknown> }>) {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;
}

describe("Tienda de regalos — API (/api/gifts)", () => {
  let env: Env;
  let contactId: string;

  async function req(path: string, init?: RequestInit) {
    return app.request(path, init, env);
  }

  beforeEach(async () => {
    env = { DB: createInMemoryD1() };
    const res = await req("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Valeria", circle: "Familia" }),
    });
    const data = (await res.json()) as { contact: { id: string } };
    contactId = data.contact.id;
  });

  it("crea y actualiza regalos por etapas (wishlist -> cart -> purchased -> wrapped -> delivered) con tienda y reseña", async () => {
    const createRes = await req(`/api/contacts/${contactId}/gifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        direction: "given",
        item: "Vaso térmico Owala",
        stage: "wishlist",
        price: 32,
        occasion: "Cumpleaños",
        store_name: "Amazon",
        store_url: "https://www.amazon.com/dp/B0EXAMPLE",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as { gift: Gift }).gift;
    expect(created.stage).toBe("wishlist");
    expect(created.status).toBe("idea");
    expect(created.store_name).toBe("Amazon");
    expect(created.store_url).toBe("https://www.amazon.com/dp/B0EXAMPLE");

    // Mover a carrito
    const cartRes = await req(`/api/gifts/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: "cart" }),
    });
    expect(cartRes.status).toBe(200);
    const inCart = ((await cartRes.json()) as { gift: Gift }).gift;
    expect(inCart.stage).toBe("cart");
    expect(inCart.status).toBe("planned");

    // Comprado -> Envuelto -> Entregado + reseña 5 estrellas
    const wrappedRes = await req(`/api/gifts/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: "wrapped" }),
    });
    expect(((await wrappedRes.json()) as { gift: Gift }).gift.stage).toBe("wrapped");

    const deliveredRes = await req(`/api/gifts/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stage: "delivered",
        reaction_rating: 5,
        reaction_note: "¡Le encantó! Lo usa todos los días.",
      }),
    });
    expect(deliveredRes.status).toBe(200);
    const delivered = ((await deliveredRes.json()) as { gift: Gift }).gift;
    expect(delivered.stage).toBe("delivered");
    expect(delivered.status).toBe("completed");
    expect(delivered.reaction_rating).toBe(5);
    expect(delivered.reaction_note).toBe("¡Le encantó! Lo usa todos los días.");
  });

  it("permite calificar con estrellas y guardar reseña propia en un regalo recibido", async () => {
    // Un regalo recibido: alguien te lo dio a ti.
    const createRes = await req(`/api/contacts/${contactId}/gifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        direction: "received",
        item: "Taza de cerámica",
        occasion: "Cumpleaños",
        date: "2026-03-14",
        notes: "Para que te acuerdes de nosotros.",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as { gift: Gift }).gift;
    expect(created.direction).toBe("received");
    expect(created.reaction_rating).toBeNull();
    expect(created.reaction_note).toBeNull();

    // 4 estrellas + nota en primera persona, como en la sección Recibidos.
    const ratedRes = await req(`/api/gifts/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reaction_rating: 4,
        reaction_note: "¡Me encantó! La uso todos los días.",
      }),
    });
    expect(ratedRes.status).toBe(200);
    const rated = ((await ratedRes.json()) as { gift: Gift }).gift;
    expect(rated.direction).toBe("received");
    expect(rated.reaction_rating).toBe(4);
    expect(rated.reaction_note).toBe("¡Me encantó! La uso todos los días.");

    // Se puede cambiar la calificación y la nota después.
    const updatedRes = await req(`/api/gifts/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reaction_rating: 2, reaction_note: "No era mi estilo." }),
    });
    expect(updatedRes.status).toBe(200);
    const updated = ((await updatedRes.json()) as { gift: Gift }).gift;
    expect(updated.reaction_rating).toBe(2);
    expect(updated.reaction_note).toBe("No era mi estilo.");

    // Y se puede borrar la reseña por completo.
    const clearedRes = await req(`/api/gifts/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reaction_rating: null, reaction_note: "" }),
    });
    expect(clearedRes.status).toBe(200);
    const cleared = ((await clearedRes.json()) as { gift: Gift }).gift;
    expect(cleared.reaction_rating).toBeNull();
    expect(cleared.reaction_note).toBeNull();

    // Los valores fuera de rango siguen rechazándose también en recibidos.
    for (const bad of [0, 6, 2.5, "abc"]) {
      const badRes = await req(`/api/gifts/${created.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reaction_rating: bad }),
      });
      expect(badRes.status).toBe(400);
    }
  });

  it("rechaza URLs inseguras (javascript:), etapas inválidas y calificaciones fuera de rango", async () => {
    const badUrl = await req(`/api/contacts/${contactId}/gifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        direction: "given",
        item: "XSS test",
        store_url: "javascript:alert(1)",
      }),
    });
    expect(badUrl.status).toBe(400);

    const badStage = await req(`/api/contacts/${contactId}/gifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        direction: "given",
        item: "Stage test",
        stage: "enviado_a_marte",
      }),
    });
    expect(badStage.status).toBe(400);

    const badRating = await req(`/api/contacts/${contactId}/gifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        direction: "given",
        item: "Rating test",
        reaction_rating: 7,
      }),
    });
    expect(badRating.status).toBe(400);
  });
});

describe("Tienda de regalos — Helpers (giftStore.ts)", () => {
  it("mapea regalos heredados sin stage y particiona correctamente los totales", () => {
    expect(resolveGiftStage({ status: "idea", stage: null })).toBe("wishlist");
    expect(resolveGiftStage({ status: "planned", stage: null })).toBe("purchased");
    expect(resolveGiftStage({ status: "completed", stage: null })).toBe("delivered");

    const base: Omit<Gift, "id" | "direction" | "item" | "status" | "stage" | "price"> = {
      contact_id: "c1",
      occasion: "Cumpleaños",
      date: null,
      notes: null,
      created_at: "2026-12-13T00:00:00Z",
    };

    const p = partitionGifts([
      { ...base, id: "1", direction: "given", item: "Kit sushi", status: "idea", stage: "wishlist", price: 26 },
      { ...base, id: "2", direction: "given", item: "Vaso Owala", status: "planned", stage: "cart", price: 32 },
      { ...base, id: "3", direction: "given", item: "Libro", status: "planned", stage: "purchased", price: 38 },
      { ...base, id: "4", direction: "given", item: "Vinilo", status: "completed", stage: "delivered", price: 45 },
      { ...base, id: "5", direction: "received", item: "Taza", status: "completed", stage: "delivered", price: 30 },
    ]);

    expect(p.wishlist.length).toBe(1);
    expect(p.cart.length).toBe(1);
    expect(p.tracking.length).toBe(1);
    expect(p.delivered.length).toBe(1);
    expect(p.received.length).toBe(1);
    expect(p.cartSubtotal).toBe(32);
    expect(p.givenTotal).toBe(83);
    expect(p.receivedTotal).toBe(30);
  });

  it("sanitiza enlaces de tienda y calcula días hasta el cumpleaños", () => {
    expect(safeStoreHref("https://www.amazon.com/item")).toBe("https://www.amazon.com/item");
    expect(safeStoreHref("javascript:alert(1)")).toBeNull();
    expect(storeDisplayLabel(null, "https://www.mercadolibre.com.ve/x")).toBe("mercadolibre.com.ve");
    expect(storeDisplayLabel("Sony Store", "https://sony.com")).toBe("Sony Store");

    const refDate = new Date(2026, 11, 13); // 13 dic 2026
    expect(daysUntilBirthday("2012-12-19", refDate)).toBe(6);
    expect(daysUntilBirthday("1995-12-13", refDate)).toBe(0);
    expect(daysUntilBirthday("--12-12", refDate)).toBe(364);
  });
});
