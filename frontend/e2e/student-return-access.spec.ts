import { expect, test } from "./fixtures";

test.use({ serviceWorkers: "block" });

test("primeiro acesso mantém código; dispositivo lembrado oferece atalhos de retorno", async ({ page }) => {
  // Frontend-only: unmocked API requests must not reach a missing backend.
  await page.route("**/api/**", route => route.fulfill({ status: 404 }));
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 404 }));
  await page.route("**/api/learn/live", route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.goto("/join");
  await expect(page.getByRole("textbox", { name: "Código da sessão" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continuar meus estudos" })).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem("arena-dev-device:classroom-test", "token-sintetico-so-ui"));
  await page.reload();
  await expect(page.getByRole("link", { name: "Continuar meus estudos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continuar meus estudos" })).toHaveAttribute("href", "/learn/journeys");
  await expect(page.getByRole("link", { name: "Sessões das minhas turmas" })).toHaveAttribute("href", "/learn/live");
  await expect(page.getByRole("textbox", { name: "Código da sessão" })).toBeVisible();

  await page.getByRole("link", { name: "Sessões das minhas turmas" }).click();
  await expect(page).toHaveURL(/\/learn\/live/);
  await expect(page.getByText("Nenhuma sessão da Arena encontrada neste momento.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Código da sessão" })).toBeVisible();
});
