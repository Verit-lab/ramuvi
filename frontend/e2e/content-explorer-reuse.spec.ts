import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, request, test, type APIRequestContext, type APIResponse, type Locator, type Page } from "./fixtures";

/**
 * v0.13.1 — Content Explorer & Reuse, through the real backend (synthetic data only):
 * the Mind Map Explorer keeps the map while a section is read beside it, and a Library
 * material becomes a new DRAFT Journey from the Library and from the Journey wizard,
 * keeping media and a frozen revision.
 */

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApi = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const username = process.env.E2E_TEACHER_USERNAME ?? "professor";
const password = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";
const media = (name: string) => readFileSync(resolve(__dirname, "media", name));

async function ok(response: APIResponse, label: string) {
  if (!response.ok()) throw new Error(`${label} falhou (${response.status()}): ${await response.text()}`);
  return response;
}

async function json<T>(response: Promise<APIResponse>, label: string): Promise<T> {
  return (await (await ok(await response, label)).json()) as T;
}

type Fixture = {
  api: APIRequestContext;
  headers: Record<string, string>;
  suffix: string;
  title: string;
  resource: { id: string; revision: number };
  assetReference: string;
  classroom: { id: string; name: string };
  body: string;
};

async function fixture(): Promise<Fixture> {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const api = await request.newContext({ baseURL: apiBaseUrl });
  const headers = { "X-XSRF-TOKEN": (await json<{ token: string }>(api.get("/api/auth/csrf"), "CSRF")).token };
  await ok(await api.post("/api/auth/login", { data: { username, password }, headers }), "Login");
  const png = await json<{ reference: string }>(api.post("/api/media/assets", { headers,
    multipart: { file: { name: "sintetica.png", mimeType: "image/png", buffer: media("sintetica.png") } } }), "Upload PNG");
  const body = [
    "# Git e GitHub", "", "Introdução antes dos módulos.", "",
    "## 01. O que são Git e GitHub?", "", "### 01. O que são Git e GitHub?", "",
    "Controle de versão distribuído.", "", `![Foto PNG](${png.reference} "Figura 1")`, "",
    "## Comandos", "", "### Commit", "", "```bash\n# não é título\ngit commit -m \"primeiro\"\n```", "",
    "| comando | uso |", "| --- | --- |", "| commit | registra |", "",
    ...Array.from({ length: 30 }, (_, index) => `Parágrafo longo ${index + 1} para exigir rolagem no painel de leitura.`), "",
    "### Branch", "", "```mermaid\n%% alt: Fluxo de branches\nflowchart LR\n  A[main] --> B[feature]\n```", "",
    "#### Detalhe de branch", "", "Conteúdo de detalhe.",
  ].join("\n");
  const title = "Git explorador " + suffix;
  const resource = await json<{ id: string; revision: number }>(api.post("/api/library/resources", { headers, data: {
    title, body, format: "MARKDOWN", sourceType: "MANUAL", language: "pt-BR" } }), "Criar material");
  const name = "Turma reuso " + suffix;
  const classroom = await json<{ id: string }>(api.post("/api/classrooms", { headers,
    data: { name, code: "U" + suffix.slice(-7).toUpperCase() } }), "Turma");
  return { api, headers, suffix, title, resource, assetReference: png.reference, classroom: { id: classroom.id, name }, body };
}

async function login(page: Page) {
  const csrf = await json<{ token: string }>(page.request.get(browserApi + "/api/auth/csrf"), "CSRF navegador");
  await ok(await page.request.post(browserApi + "/api/auth/login", {
    data: { username, password }, headers: { "X-XSRF-TOKEN": csrf.token } }), "Login navegador");
}

async function openMaterial(page: Page, title: string) {
  await page.goto("/teach");
  await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("searchbox", { name: "Buscar materiais" }).fill(title);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { name: title, level: 2 })).toBeVisible();
}

const sectionHeading = (panel: Locator, text: string) =>
  panel.locator(":is(h1,h2,h3,h4,h5,h6)[id]:not(#explorer-panel-title)", { hasText: text }).first();

test("v0.13.1 / I2: o mapa permanece enquanto a seção é lida no painel lateral", async ({ page }) => {
  test.setTimeout(120_000);
  const data = await fixture();
  try {
    // Side-by-side layout is the desktop/tablet-landscape explorer; phones are covered below.
    await page.setViewportSize({ width: 1366, height: 900 });
    await login(page);
    await openMaterial(page, data.title);
    await page.getByRole("button", { name: "Mapa", exact: true }).click();
    const map = page.getByRole("region", { name: "Mapa do conteúdo" });
    await expect(map).toBeVisible();

    // A parent whose only child repeats its title is shown once.
    await expect(map.getByRole("button", { name: "01. O que são Git e GitHub?", exact: true })).toHaveCount(1);

    const commit = map.getByRole("button", { name: "Commit", exact: true });
    await commit.click();
    await expect(page.getByRole("button", { name: "Mapa", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(map).toBeVisible();
    await expect(commit).toHaveAttribute("aria-current", "true");
    const panel = page.getByRole("region", { name: "Commit" });
    await expect(sectionHeading(panel, "Commit")).toBeInViewport();
    await expect(panel.getByText("git commit -m \"primeiro\"")).toBeVisible();

    // Another section without leaving the map; expansion state is kept.
    await map.getByRole("button", { name: "Recolher Comandos" }).click();
    await map.getByRole("button", { name: "01. O que são Git e GitHub?", exact: true }).click();
    const concept = page.getByRole("region", { name: "01. O que são Git e GitHub?" });
    const image = concept.getByRole("img", { name: "Foto PNG" }).first();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await expect(map.getByRole("button", { name: /^Expandir Comandos/ })).toBeVisible();

    // Keyboard-resizable divider.
    const divider = page.getByRole("separator", { name: "Redimensionar painel de leitura" });
    const before = Number(await divider.getAttribute("aria-valuenow"));
    await divider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(divider).toHaveAttribute("aria-valuenow", String(Math.min(80, before + 5)));

    // The divider replaces redundant maximize buttons; the default can be restored.
    await expect(page.getByRole("button", { name: "Maximizar" })).toHaveCount(0);
    await divider.dblclick();
    await expect(divider).toHaveAttribute("aria-valuenow", "60");
    await expect(map).toBeVisible();
    await expect(map.getByRole("button", { name: "01. O que são Git e GitHub?", exact: true })).toHaveAttribute("aria-current", "true");
    // Controls stay fixed while the map transforms; no extra header is visible.
    const tools = map.getByRole("group", { name: "Controles do mapa" });
    const viewport = map.locator('[aria-label^="Canvas do mapa"]');
    const zoom = tools.getByLabel("Zoom atual");
    const beforeZoom = await zoom.textContent();
    await tools.getByRole("button", { name: "Aumentar zoom" }).click();
    await expect(zoom).not.toHaveText(beforeZoom ?? "");
    const bounds = await viewport.boundingBox();
    if (!bounds) throw new Error("Canvas ausente");
    const transformBefore = await viewport.locator(":scope > div").evaluate((node) => (node as HTMLElement).style.transform);
    await viewport.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => viewport.locator(":scope > div").evaluate((node) => (node as HTMLElement).style.transform)).not.toBe(transformBefore);
    await tools.getByRole("button", { name: "Ajustar mapa" }).click();
    await expect(map.getByRole("button", { name: "Git e GitHub", exact: true })).toBeInViewport();
    await expect(tools).toBeInViewport();
    await expect(map.getByText("Selecione um tópico para lê-lo ao lado", { exact: false })).toHaveCount(0);

    // Escape closes the panel and returns focus to the selected node.
    await concept.getByText("Controle de versão distribuído.").click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "01. O que são Git e GitHub?" })).toHaveCount(0);
    await expect(map.getByRole("button", { name: "01. O que são Git e GitHub?", exact: true })).toBeFocused();
  } finally {
    await data.api.dispose();
  }
});

test("v0.13.1 / I3: no celular, mapa e conteúdo alternam e o mapa volta como estava", async ({ page }) => {
  test.setTimeout(120_000);
  const data = await fixture();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);
    await openMaterial(page, data.title);
    await page.getByRole("button", { name: "Mapa", exact: true }).first().click();
    const map = page.getByRole("region", { name: "Mapa do conteúdo" });
    await map.getByRole("button", { name: "Branch", exact: true }).click();
    await expect(map).toBeHidden();
    const panel = page.getByRole("region", { name: "Branch" });
    await expect(panel).toBeFocused();
    await expect(sectionHeading(panel, "Branch")).toBeInViewport();
    await page.getByRole("button", { name: "Voltar ao mapa" }).click();
    await expect(map).toBeVisible();
    await expect(map.getByRole("button", { name: "Branch", exact: true })).toBeFocused();
    await expect(map.getByRole("button", { name: "Branch", exact: true })).toHaveAttribute("aria-current", "true");
  } finally {
    await data.api.dispose();
  }
});

test("v0.13.1 / I4–I6: Biblioteca → nova Jornada estruturada em rascunho, com mídia e revisão congelada", async ({ page }) => {
  test.setTimeout(150_000);
  const data = await fixture();
  try {
    await login(page);
    await openMaterial(page, data.title);
    await page.getByRole("button", { name: /^Ações do material/ }).click();
    await page.getByRole("menuitem", { name: "Criar Jornada" }).click();
    await expect(page.getByRole("heading", { name: "Criar Jornada com este material" })).toBeVisible();
    await page.getByLabel("Turma de destino").selectOption(data.classroom.id);
    await expect(page.getByRole("radio", { name: /Estruturar em etapas/ })).toBeChecked();
    await page.getByRole("button", { name: /^Revisar Jornada para/ }).click();

    // Editable preview: modules from H2, stages from H3, nothing persisted yet.
    // (On phones the module tree is behind "☰ Estrutura"; the footer counts the stages everywhere.)
    await expect(page.getByRole("button", { name: "Usar esta estrutura · 4 conteúdos" })).toBeVisible();
    const before = await json<unknown[]>(data.api.get(`/api/journeys?classroomId=${data.classroom.id}`, { headers: data.headers }), "Jornadas antes");
    expect(before).toHaveLength(0);
    await page.getByRole("button", { name: /^Usar esta estrutura/ }).click();
    await expect(page.getByTestId("toast").getByText(/Jornada “Git e GitHub” criada como rascunho/)).toBeVisible();

    type Journey = { id: string; status: string; stages: { id: string; title: string; learningResourceId: string | null }[] };
    const journeys = await json<Journey[]>(data.api.get(`/api/journeys?classroomId=${data.classroom.id}`, { headers: data.headers }), "Jornadas");
    expect(journeys).toHaveLength(1);
    const journey = journeys[0];
    expect(journey.status).toBe("DRAFT");
    expect(journey.stages.map((stage) => stage.title)).toEqual(["Apresentação", "01. O que são Git e GitHub?", "Commit", "Branch"]);
    // The stage that shows the image keeps exactly that managed reference.
    const concept = journey.stages[1];
    const copy = await json<{ body: string; sourceReference: string }>(
      data.api.get(`/api/learning-resources/${concept.learningResourceId}`, { headers: data.headers }), "Recurso da etapa");
    expect(copy.body).toContain(data.assetReference);
    expect(copy.sourceReference).toBe(`ramuvi-library:${data.resource.id}#r${data.resource.revision}`);

    // Publish, then change the Library: the Journey is not silently updated.
    await ok(await data.api.post(`/api/journeys/${journey.id}/publish`, { headers: data.headers }), "Publicar");
    await ok(await data.api.put(`/api/library/resources/${data.resource.id}`, { headers: data.headers, data: {
      title: data.title, body: data.body + "\n\nParágrafo novo da revisão 2.", format: "MARKDOWN", sourceType: "MANUAL", language: "pt-BR" } }), "Nova revisão");
    const frozen = await json<{ body: string }>(
      data.api.get(`/api/learning-resources/${concept.learningResourceId}`, { headers: data.headers }), "Recurso congelado");
    expect(frozen.body).not.toContain("Parágrafo novo da revisão 2.");
    await openMaterial(page, data.title);
    await page.getByRole("button", { name: /^Ações do material/ }).click();
    await page.getByRole("menuitem", { name: /^Uso em Jornadas/ }).click();
    await expect(page.getByText("Nova revisão disponível").first()).toBeVisible();
    await expect(page.getByText(/estruturada a partir deste material/).first()).toBeVisible();
  } finally {
    await data.api.dispose();
  }
});

test("v0.13.1 / I4: assistente da turma → Da Biblioteca → material integral em rascunho", async ({ page }) => {
  test.setTimeout(120_000);
  const data = await fixture();
  try {
    await login(page);
    await page.goto(`/teach?tela=turma&turma=${data.classroom.id}&aba=jornadas`);
    await page.getByRole("button", { name: "+ Nova jornada" }).click();
    await page.getByRole("button", { name: /Da Biblioteca/ }).click();
    await page.getByLabel("Buscar material").fill(data.title);
    await page.getByRole("button", { name: new RegExp(data.title) }).click();
    await page.getByText("Opções de organização", { exact: true }).click();
    await page.getByRole("radio", { name: /Material integral/ }).check();
    await page.getByRole("button", { name: "Revisar estrutura" }).click();
    await expect(page.getByText(/snapshot da revisão/).first()).toBeVisible();
    await page.getByRole("button", { name: /^Usar esta estrutura/ }).click();
    await expect(page.getByTestId("toast").getByText("Estrutura criada como rascunho. Revise antes de publicar.")).toBeVisible();

    const journeys = await json<{ status: string; stages: { learningResourceId: string }[] }[]>(
      data.api.get(`/api/journeys?classroomId=${data.classroom.id}`, { headers: data.headers }), "Jornadas");
    expect(journeys).toHaveLength(1);
    expect(journeys[0].status).toBe("DRAFT");
    expect(journeys[0].stages.map((stage) => stage.learningResourceId)).toEqual([data.resource.id]);
  } finally {
    await data.api.dispose();
  }
});

test("v0.13.3 / I3: importa Markdown irregular, divide na revisão e materializa rascunho", async ({ page }) => {
  test.setTimeout(120_000);
  const data = await fixture();
  try {
    await login(page);
    await page.goto("/teach?tela=turma&turma=" + data.classroom.id + "&aba=jornadas");
    await page.getByRole("button", { name: "+ Nova jornada" }).click();
    await page.getByRole("button", { name: /Importar material/ }).click();
    await page.getByText("Opções de importação", { exact: true }).click();
    await page.getByLabel("Organização do material").selectOption("CUSTOM");
    const body = "# Apostila\n\n#### Detalhes\n\nPrimeiro parágrafo.\n\nSegundo parágrafo.";
    await page.getByLabel("Cole seu material").fill(body);
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByRole("heading", { name: "Revise a estrutura sugerida" })).toBeVisible();
    const openOutline = page.getByRole("button", { name: /Estrutura · 1 módulos/ });
    if (await openOutline.isVisible()) await openOutline.click();
    await page.getByRole("complementary", { name: "Estrutura do rascunho" }).getByRole("button", { name: "Apostila", exact: true }).click();
    const editor = page.getByPlaceholder("Revise o Markdown deste conteúdo.");
    await expect(editor).toHaveValue(body);
    await editor.evaluate((node, index) => (node as HTMLTextAreaElement).setSelectionRange(index, index), body.indexOf("Segundo"));
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Dividir no cursor" }).click();
    await expect(editor).toHaveValue("Segundo parágrafo.");
    await page.getByRole("button", { name: "Usar esta estrutura · 2 conteúdos" }).click();
    await expect(page.getByTestId("toast").getByText("Estrutura criada como rascunho. Revise antes de publicar.")).toBeVisible();
    const journeys = await json<{ status: string; stages: { title: string }[] }[]>(
      data.api.get("/api/journeys?classroomId=" + data.classroom.id, { headers: data.headers }), "Jornadas");
    expect(journeys).toHaveLength(1);
    expect(journeys[0].status).toBe("DRAFT");
    expect(journeys[0].stages).toHaveLength(2);
  } finally {
    await data.api.dispose();
  }
});
