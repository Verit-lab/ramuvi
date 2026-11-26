import { expect, test } from "./fixtures";

const api = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const username = process.env.E2E_TEACHER_USERNAME ?? "professor";
const password = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

// This suite only runs against an explicitly enabled, disposable stack.
test("v0.13.4 I4: import, literal rendering, local transitions, revision isolation", async ({ page }) => {
  test.setTimeout(120_000);
  const csrf = await page.request.get(api + "/api/auth/csrf");
  expect(csrf.ok()).toBe(true);
  const { token } = await csrf.json() as { token: string };
  const login = await page.request.post(api + "/api/auth/login", {
    headers: { "X-XSRF-TOKEN": token }, data: { username, password },
  });
  expect(login.ok()).toBe(true);
  const capabilities = await page.request.get(api + "/api/teacher/capabilities");
  expect(capabilities.ok()).toBe(true);
  const enabled = (await capabilities.json()).interactive === true;
  if (process.env.E2E_INTERACTIVE_ENABLED !== "true") {
    test.skip(!enabled, "Interactive Library flag is OFF in this stack");
  }
  expect(enabled).toBe(true);
  await page.goto("/teach");
  await expect(page.getByRole("heading", { name: "Suas turmas" })).toBeVisible();
  await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Recursos interativos" }).click();
  await expect(page.getByRole("heading", { name: "Recursos interativos" })).toBeVisible();
  const editor = page.getByLabel("Documento JSON");
  const title = "Simulador E2E " + Date.now().toString(36);
  const literal = '<img src="/api/interactive-canary" onerror="alert(1)">';
  const data = {
    version: 1, title, states: [
      { id: "capacity", kind: "integer", min: 0, max: 100, initial: 50 },
      { id: "active", kind: "boolean", initial: false },
      { id: "mode", kind: "choice", initial: "normal", options: [{ id: "normal", label: "Normal" }, { id: "eco", label: "Econômico" }] },
    ],
    components: [
      { id: "literal", kind: "text", text: literal },
      { id: "capacity", kind: "range", state: "capacity", label: "Capacidade" },
      { id: "active", kind: "checkbox", state: "active", label: "Ativo" },
      { id: "mode", kind: "select", state: "mode", label: "Modo" },
      { id: "value", kind: "value", state: "capacity", label: "Valor atual" },
      { id: "raise", kind: "button", label: "Aumentar", action: { kind: "step", state: "capacity", delta: 10 } },
    ],
  };
  await editor.fill(JSON.stringify({ ...data, script: "synthetic" }));
  await page.getByRole("button", { name: "Validar e importar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Recurso interativo inválido" })).toBeVisible();
  await editor.fill(JSON.stringify(data));
  await page.getByRole("button", { name: "Validar e importar" }).click();
  await expect(page.getByRole("heading", { name: "Revisão 1" })).toBeVisible();
  let canaryRequests = 0;
  page.on("request", req => { if (req.url().includes("/api/interactive-canary")) canaryRequests++; });
  await page.getByRole("button", { name: "Abrir prévia" }).click();
  const renderer = page.getByRole("region", { name: title });
  await expect(renderer.getByText(literal, { exact: true })).toBeVisible();
  await expect(renderer.locator("img, iframe, script, a")).toHaveCount(0);
  const slider = renderer.getByRole("slider", { name: "Capacidade" });
  await expect(slider).toHaveValue("50");
  await renderer.getByRole("button", { name: "Aumentar" }).click();
  await expect(slider).toHaveValue("60");
  await renderer.getByRole("checkbox", { name: "Ativo" }).check();
  await renderer.getByRole("combobox", { name: "Modo" }).selectOption("eco");
  await renderer.getByRole("button", { name: "Reiniciar interação" }).click();
  await expect(slider).toHaveValue("50");
  await expect(renderer.getByRole("checkbox", { name: "Ativo" })).not.toBeChecked();
  await expect(renderer.getByRole("combobox", { name: "Modo" })).toHaveValue("normal");
  expect(canaryRequests).toBe(0);

  const revised = { ...data, title: title + " revisado" };
  await editor.fill(JSON.stringify(revised));
  await expect(page.getByRole("button", { name: "Abrir prévia" })).toBeDisabled();
  await page.getByRole("button", { name: "Salvar nova revisão" }).click();
  await expect(page.getByRole("heading", { name: "Revisão 2" })).toBeVisible();
  await page.getByRole("button", { name: "Abrir prévia" }).click();
  await expect(page.getByRole("region", { name: revised.title })).toBeVisible();
  await expect(page.getByRole("region", { name: revised.title }).getByRole("slider")).toHaveValue("50");
  await page.getByRole("button", { name: "Arquivar", exact: true }).click();
  await page.getByRole("button", { name: "Arquivados", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(revised.title) }).click();
  await expect(page.getByRole("button", { name: "Restaurar", exact: true })).toBeVisible();
});
