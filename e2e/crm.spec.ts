import { expect, test } from "@playwright/test";

const MAIN_ROUTES = [
  "#/hoy",
  "#/directorio",
  "#/plaza",
  "#/tareas",
  "#/finanzas",
  "#/habitos",
];

test.describe("CRM Personal — Flujos E2E (Escritorio y Móvil 375 px)", () => {
  test("navega por todas las secciones sin errores de consola ni desbordamiento horizontal", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/#/hoy", { waitUntil: "networkidle" });
    await expect(page.locator("#root")).not.toBeEmpty();

    for (const hash of MAIN_ROUTES) {
      await page.goto(`/${hash}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `Desbordamiento horizontal en ${hash}`).toBeLessThanOrEqual(1);
    }

    expect(consoleErrors).toEqual([]);
  });

  test("abre y cierra la búsqueda rápida (Ctrl+K) usando <dialog> nativo sin bloquear body.overflow", async ({
    page,
  }) => {
    await page.goto("/#/hoy", { waitUntil: "networkidle" });
    await page.keyboard.press("Control+k");

    const dialog = page.locator('dialog[aria-label="Búsqueda rápida"]');
    await expect(dialog).toBeVisible();

    const bodyOverflow = await page.evaluate(() => document.body.style.overflow);
    expect(bodyOverflow).toBe("");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("en Plaza muestra controles de salas y zoom sin romper el layout", async ({
    page,
  }) => {
    await page.goto("/#/plaza", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: /Todos/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Acercar|Zoom/i }).first()).toBeVisible();
  });
});
