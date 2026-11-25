import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, request, test, type APIRequestContext, type Page } from "./fixtures";

/**
 * v0.13.0 I7 (ADR-0082): HTML is interpreted only inside ```html-static blocks, rebuilt from an
 * allowlist; raw HTML elsewhere stays ignored; invalid blocks are refused on save with the
 * reason. Synthetic content only.
 */

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function teacherApi() {
  const api = await request.newContext({ baseURL: apiBaseUrl });
  const { token } = (await (await api.get("/api/auth/csrf")).json()) as { token: string };
  const headers = { "X-XSRF-TOKEN": token };
  expect((await api.post("/api/auth/login", { headers, data: { username: teacherUsername, password: teacherPassword } })).ok()).toBe(true);
  return { api, headers };
}

async function openResource(page: Page, title: string) {
  const { token } = (await (await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`)).json()) as { token: string };
  await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
    headers: { "X-XSRF-TOKEN": token }, data: { username: teacherUsername, password: teacherPassword } });
  await page.goto("/teach");
  await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Biblioteca" }).click();
  await page.getByPlaceholder("Buscar por título, descrição, assunto ou tag...").fill(title);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

test.describe("v0.13 / I7 — HTML estático", () => {
  let api: APIRequestContext;
  let headers: Record<string, string>;
  let resourceId = "";
  const title = `HTML estático E2E ${Date.now().toString(36)}`;

  test.beforeAll(async () => {
    ({ api, headers } = await teacherApi());
    const upload = await api.post("/api/media/assets", { headers, multipart: { file: {
      name: "sintetica.png", mimeType: "image/png", buffer: readFileSync(resolve(__dirname, "media", "sintetica.png")) } } });
    const asset = (await upload.json()) as { reference: string };
    const body = [
      "# Avaliação", "",
      "<b onclick=\"window.__htmlPwned=1\">HTML solto histórico</b>", "",
      "```html-static",
      "<table><caption>Notas por bimestre</caption>",
      "<thead><tr><th scope=\"col\">Aluno</th><th scope=\"col\" colspan=\"2\">Notas</th></tr></thead>",
      "<tbody><tr><td>Ana</td><td>9</td><td>10</td></tr></tbody></table>",
      `<figure><img src="${asset.reference}" alt="Esquema sintético"><figcaption>H<sub>2</sub>O e x<sup>2</sup></figcaption></figure>`,
      "<details><summary>Ver gabarito</summary><p>Resposta: <strong>42</strong></p></details>",
      "```", "",
      "## Depois",
    ].join("\n");
    const created = await api.post("/api/library/resources", { headers, data: {
      title, format: "MARKDOWN", sourceType: "MANUAL", language: "pt-BR", body } });
    expect(created.status(), await created.text()).toBe(201);
    resourceId = ((await created.json()) as { id: string }).id;
  });

  test.afterAll(async () => {
    if (resourceId) await api.post(`/api/library/resources/${resourceId}/archive`, { headers });
    await api?.dispose();
  });

  test("allowed structures render; raw HTML outside the block stays ignored", async ({ page }) => {
    await openResource(page, title);
    const reader = page.locator("article").filter({ has: page.getByRole("heading", { name: "Avaliação" }) });
    const block = reader.locator('[data-content-block="html-static"]');
    await expect(block.getByRole("table", { name: "Notas por bimestre" })).toBeVisible();
    await expect(block.getByRole("columnheader", { name: "Notas" })).toHaveAttribute("colspan", "2");
    await expect(block.locator("figcaption sub")).toHaveText("2");
    const image = block.getByRole("img", { name: "Esquema sintético" });
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(64);

    await expect(block.getByText("Resposta:")).toBeHidden();
    await block.getByText("Ver gabarito").click();
    await expect(block.getByText("Resposta:")).toBeVisible();

    // Historical raw HTML outside the block is not interpreted.
    // (CommonMark inline HTML: the tags are skipped, the text stays as plain text.)
    await expect(reader.getByText("HTML solto histórico")).toBeVisible();
    await expect(reader.locator("b")).toHaveCount(0);
    expect(await reader.locator("h1, h2, h3, h4, h5, h6").allTextContents()).toEqual(["Avaliação", "Depois"]);
    expect(await page.evaluate(() => (window as unknown as { __htmlPwned?: number }).__htmlPwned)).toBeUndefined();
  });

  test("a block outside the allowlist is refused on save with the reason", async () => {
    const refused = await api.post("/api/library/resources", { headers, data: {
      title: `${title} inválido`, format: "MARKDOWN", sourceType: "MANUAL", language: "pt-BR",
      body: "```html-static\n<p onclick=\"alert(1)\">x</p><script>alert(2)</script>\n```" } });
    expect(refused.status()).toBe(400);
    const message = await refused.text();
    expect(message).toContain("atributo onclick em <p>");
    expect(message).toContain("elemento <script>");
  });
});
