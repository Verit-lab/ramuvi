import { expect, test } from "./fixtures";

// v0.14 I2 (C4.3): sem preferência salva o tema segue o sistema; claro, salvo se o sistema pedir escuro.
test.describe("tema inicial segue o sistema", () => {
  for (const [colorScheme, expected] of [
    ["light", "light"],
    ["dark", "dark"],
    ["no-preference", "light"],
  ] as const) {
    test(`sem preferência salva e sistema ${colorScheme} → ${expected}`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme });
      const page = await context.newPage();
      try {
        await page.goto("/");
        const html = page.locator("html");
        await expect(html).toHaveAttribute("data-theme", expected);
        await expect(html).toHaveAttribute("data-theme-preference", "system");
        expect(await page.evaluate(() => localStorage.getItem("arena-dev-theme"))).toBeNull();
      } finally {
        await context.close();
      }
    });
  }

  test("preferência salva vence o sistema", async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: "dark" });
    await context.addInitScript(() => window.localStorage.setItem("arena-dev-theme", "light"));
    const page = await context.newPage();
    try {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    } finally {
      await context.close();
    }
  });
});
