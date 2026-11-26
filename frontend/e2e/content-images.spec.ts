import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, request, test, type APIRequestContext, type Page } from "./fixtures";

/**
 * v0.13.0 I3 (ADR-0081): the teacher inserts managed images from the existing Markdown
 * editor (never typing asset ids), the preview and the reader use the same renderer, and
 * PNG/JPEG/WebP render with alt text, caption and an accessible zoom dialog.
 * Synthetic images only (e2e/media).
 */

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";
const media = (name: string) => readFileSync(resolve(__dirname, "media", name));

async function teacherApi() {
  const api = await request.newContext({ baseURL: apiBaseUrl });
  const { token } = (await (await api.get("/api/auth/csrf")).json()) as { token: string };
  const headers = { "X-XSRF-TOKEN": token };
  const login = await api.post("/api/auth/login", { headers, data: { username: teacherUsername, password: teacherPassword } });
  expect(login.ok()).toBe(true);
  return { api, headers };
}

async function uploadViaApi(api: APIRequestContext, headers: Record<string, string>, name: string, mimeType: string) {
  const response = await api.post("/api/media/assets", {
    headers, multipart: { file: { name, mimeType, buffer: media(name) } },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as { id: string; reference: string; mimeType: string };
}

async function openResource(page: Page, title: string) {
  const csrf = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
  const { token } = (await csrf.json()) as { token: string };
  await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
    headers: { "X-XSRF-TOKEN": token }, data: { username: teacherUsername, password: teacherPassword },
  });
  await page.goto("/teach");
  await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Biblioteca" }).click();
  await page.getByPlaceholder("Buscar por título, descrição, assunto ou tag...").fill(title);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

test.describe("v0.13 / I3 — imagens gerenciadas", () => {
  let api: APIRequestContext;
  let headers: Record<string, string>;
  let resourceId = "";
  let title = "";

  test.beforeAll(async () => {
    ({ api, headers } = await teacherApi());
    const jpeg = await uploadViaApi(api, headers, "sintetica.jpg", "image/jpeg");
    const webp = await uploadViaApi(api, headers, "sintetica.webp", "image/webp");
    const svg = await uploadViaApi(api, headers, "hostil.svg", "image/svg+xml");
    expect(svg.mimeType).toBe("image/svg+xml"); // rebuilt from the allowlist (v0.13 I5)
    expect(jpeg.mimeType).toBe("image/jpeg");
    expect(webp.mimeType).toBe("image/png"); // WebP is decoded and stored re-encoded.
    title = `Imagens E2E ${Date.now().toString(36)}`;
    const created = await api.post("/api/library/resources", {
      headers,
      data: {
        title, summary: "Material sintético com imagens", format: "MARKDOWN", sourceType: "MANUAL", language: "pt-BR",
        body: [
          "# Galeria", "", "Texto inicial.", "",
          `![Foto JPEG sintética](${jpeg.reference} "Figura JPEG")`, "",
          `![Imagem WebP sintética](${webp.reference})`, "",
          `![Diagrama SVG sintético](${svg.reference})`, "",
          "## Depois", "", "Fim.",
        ].join("\n"),
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    resourceId = ((await created.json()) as { id: string }).id;
  });

  test.afterAll(async () => {
    if (resourceId) await api.post(`/api/library/resources/${resourceId}/archive`, { headers });
    await api?.dispose();
  });

  test("JPEG and WebP render with alt, caption and zoom without creating sections", async ({ page }) => {
    await openResource(page, title);
    const reader = page.locator("article").filter({ has: page.getByRole("heading", { name: "Galeria" }) });

    const jpeg = reader.getByRole("img", { name: "Foto JPEG sintética" });
    await expect(jpeg).toBeVisible();
    await expect.poll(() => jpeg.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(64);
    expect(await jpeg.getAttribute("src")).toMatch(/^blob:/);
    await expect(reader.getByRole("figure", { name: "Figura JPEG" })).toBeVisible();
    await expect(reader.getByText("Figura JPEG", { exact: true })).toBeVisible();
    const webp = reader.getByRole("img", { name: "Imagem WebP sintética" });
    await expect.poll(() => webp.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(1);

    // Images never become sections of the outline.
    expect(await reader.locator("h1, h2, h3, h4, h5, h6").allTextContents()).toEqual(["Galeria", "Depois"]);

    await reader.getByRole("button", { name: "Ampliar Foto JPEG sintética" }).click();
    const dialog = page.getByRole("dialog", { name: "Figura JPEG" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("img", { name: "Foto JPEG sintética" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Fechar" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("v0.13 / I5: sanitized SVG renders as an image and never runs script", async ({ page }) => {
    await openResource(page, title);
    const reader = page.locator("article").filter({ has: page.getByRole("heading", { name: "Galeria" }) });
    const svg = reader.getByRole("img", { name: "Diagrama SVG sintético" });
    await svg.scrollIntoViewIfNeeded();
    await expect.poll(() => svg.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await svg.getAttribute("src")).toMatch(/^blob:/);
    // Rendered with a visible box (a viewBox-only SVG used to collapse to 0×0).
    expect((await svg.boundingBox())?.width ?? 0).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as unknown as { __svgPwned?: number }).__svgPwned)).toBeUndefined();
    expect(await reader.locator("svg script, iframe, foreignObject").count()).toBe(0);
  });

  test("teacher inserts an image from the editor without typing asset ids", async ({ page }) => {
    await openResource(page, title);
    await page.getByRole("button", { name: /^Ações do material/ }).click();
    await page.getByRole("menuitem", { name: "Editar material" }).click();
    const body = page.getByLabel("Markdown");
    await body.evaluate((element) => {
      const field = element as HTMLTextAreaElement;
      const at = field.value.indexOf("## Depois");
      field.focus();
      field.setSelectionRange(at, at);
    });

    await page.getByRole("button", { name: "Imagem", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Inserir imagem" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Arquivo (PNG, JPEG, WebP ou SVG)").setInputFiles(resolve(__dirname, "media", "sintetica.png"));
    await dialog.getByRole("button", { name: "Inserir" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Descreva a imagem");

    await dialog.getByRole("textbox", { name: "Texto alternativo" }).fill("Diagrama PNG sintético");
    await dialog.getByLabel("Legenda (opcional)").fill("Figura 2");
    await dialog.getByRole("button", { name: "Inserir" }).click();
    await expect(dialog).toBeHidden();

    const markdown = await body.inputValue();
    expect(markdown).toMatch(/!\[Diagrama PNG sintético\]\(ramuvi-asset:[0-9a-f-]{36} "Figura 2"\)\n\n## Depois/);

    // Images load only near the viewport: on phones the preview is stacked below the editor.
    const preview = page.getByRole("region", { name: "Preview do material" });
    await preview.getByRole("figure", { name: "Figura 2" }).scrollIntoViewIfNeeded();
    await expect(preview.getByRole("img", { name: "Diagrama PNG sintético" })).toBeVisible();

    await page.getByRole("button", { name: "Salvar alterações" }).click();
    const reader = page.locator("article").filter({ has: page.getByRole("heading", { name: "Galeria" }) });
    await expect(reader.getByRole("figure", { name: "Figura 2" })).toBeVisible();
    await expect(reader.getByRole("img", { name: "Diagrama PNG sintético" })).toBeVisible();
  });
});
