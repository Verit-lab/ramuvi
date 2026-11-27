import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, request, test, type APIRequestContext, type APIResponse, type Locator } from "./fixtures";

/**
 * v0.13.0 I9 — one synthetic rich material across surfaces, through the real backend:
 * Library (teacher) → Journey (student device, Learn) → Arena publication → Projector,
 * section sync unaffected by media, media isolated per context, and a new revision that
 * never changes a frozen publication and reaches the student after the Journey refresh.
 * Offline (verified account) is covered by offline-journeys.spec.ts; the formative quiz on
 * the projector by critical-flows. Synthetic data only.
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

/** Images load only near the viewport: bring the figure (present from the start) into view first. */
async function loaded(region: Locator, figure: string, alt: string) {
  await region.getByRole("figure", { name: figure }).first().scrollIntoViewIfNeeded();
  const image = region.getByRole("img", { name: alt }).first();
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth), { timeout: 15_000 })
    .toBeGreaterThan(0);
  expect((await image.boundingBox())?.width ?? 0).toBeGreaterThan(0);
}

/** Every rich element of the material, wherever it is rendered. */
async function expectRichMaterial(region: Locator) {
  await expect(region.getByRole("table").first()).toContainText("Coluna B");
  for (const [figure, alt] of [["Figura 1", "Foto PNG"], ["Foto JPEG", "Foto JPEG"], ["Foto WebP", "Foto WebP"],
    ["Diagrama SVG", "Diagrama SVG"], ["Classes do domínio", "Classes do domínio"], ["Modelo ER", "Modelo ER"]] as const) {
    await loaded(region, figure, alt);
  }
  await expect(region.locator('[data-content-block="html-static"]').getByRole("columnheader", { name: "Notas" }))
    .toHaveAttribute("colspan", "2");
  await expect(region.getByText("console.log(\"ramuvi\")")).toBeVisible();
}

test("v0.13 / I9: um material rico na Biblioteca, Jornada, Learn, Arena e Projetor", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const suffix = Date.now().toString(36);
  const api: APIRequestContext = await request.newContext({ baseURL: apiBaseUrl });
  const studentApi = await request.newContext({ baseURL: apiBaseUrl });
  let sessionId: string | undefined;
  let headers: Record<string, string> = {};
  try {
    headers = { "X-XSRF-TOKEN": (await json<{ token: string }>(api.get("/api/auth/csrf"), "CSRF")).token };
    await ok(await api.post("/api/auth/login", { data: { username, password }, headers }), "Login");

    const upload = (name: string, mimeType: string) => json<{ id: string; reference: string }>(
      api.post("/api/media/assets", { headers, multipart: { file: { name, mimeType, buffer: media(name) } } }), "Upload " + name);
    const [png, jpeg, webp, svg] = [await upload("sintetica.png", "image/png"), await upload("sintetica.jpg", "image/jpeg"),
      await upload("sintetica.webp", "image/webp"), await upload("hostil.svg", "image/svg+xml")];
    const body = (extra = "") => [
      "# Arquitetura de Sistemas", "Material sintético da v0.13.", "",
      "| Coluna A | Coluna B |", "| --- | --- |", "| 1 | 2 |", "",
      `![Foto PNG](${png.reference} "Figura 1")`, "", `![Foto JPEG](${jpeg.reference})`, "",
      `![Foto WebP](${webp.reference})`, "", `![Diagrama SVG](${svg.reference})`, "",
      "## Código", "```js\nconsole.log(\"ramuvi\")\n```", "",
      "## Modelagem",
      "```mermaid\n%% alt: Classes do domínio\nclassDiagram\n  class Aluno\n  class Turma\n  Aluno --> Turma\n```", "",
      "```mermaid\n%% alt: Modelo ER\nerDiagram\n  ALUNO ||--o{ MATRICULA : faz\n```", "",
      "## Avaliação",
      "```html-static\n<table><thead><tr><th>Aluno</th><th colspan=\"2\">Notas</th></tr></thead><tbody><tr><td>Ana</td><td>9</td><td>10</td></tr></tbody></table>\n```",
      extra,
    ].join("\n");
    const title = "Material rico " + suffix;
    const resource = await json<{ id: string }>(api.post("/api/library/resources", { headers, data: {
      title, body: body(), format: "MARKDOWN", sourceType: "MANUAL", language: "pt-BR" } }), "Criar material");

    // 1. Library — teacher reads the published revision.
    const browserCsrf = await json<{ token: string }>(page.request.get(browserApi + "/api/auth/csrf"), "CSRF navegador");
    await ok(await page.request.post(browserApi + "/api/auth/login", {
      data: { username, password }, headers: { "X-XSRF-TOKEN": browserCsrf.token } }), "Login navegador");
    await page.goto("/teach");
    await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Biblioteca" }).click();
    await page.getByPlaceholder("Buscar por título, descrição, assunto ou tag...").fill(title);
    await page.getByRole("button", { name: new RegExp(title) }).click();
    await expectRichMaterial(page.locator("article").filter({ has: page.getByRole("heading", { name: "Arquitetura de Sistemas" }) }));

    // 2. Journey — reused material, student reads through the device credential (Learn).
    const classroom = await json<{ id: string }>(api.post("/api/classrooms", { headers,
      data: { name: "Turma rica " + suffix, code: "R" + suffix.slice(-7) } }), "Turma");
    const registration = "RICH-" + suffix;
    const student = await json<{ id: string }>(api.post("/api/students", { headers,
      data: { registration, name: "Aluno rico " + suffix } }), "Aluno");
    await ok(await api.post(`/api/classrooms/${classroom.id}/students/${student.id}`, { headers }), "Matrícula");
    const journey = await json<{ id: string; stages: { id: string }[] }>(api.post("/api/journeys", { headers, data: {
      classroomId: classroom.id, title: "Jornada rica " + suffix, stages: [{ title: "Arquitetura", sectionTitle: "Capítulo 1",
        unlockRule: "IMMEDIATE", completionRule: "MANUAL", itemType: "CONTENT", learningResourceId: resource.id }] } }), "Jornada");
    await ok(await api.post(`/api/journeys/${journey.id}/publish`, { headers }), "Publicar Jornada");
    sessionId = (await json<{ id: string }>(api.post("/api/sessions", { headers,
      data: { classroomId: classroom.id, title: "Aula rica " + suffix, presentStudentIds: [student.id] } }), "Aula")).id;
    const { code: joinCode } = await json<{ code: string }>(api.get(`/api/sessions/${sessionId}/join-code`, { headers }), "Código");
    const { deviceToken } = await json<{ deviceToken: string }>(studentApi.post("/api/join/" + joinCode, {
      data: { identity: registration, rememberDevice: true } }), "Entrada do aluno");
    const { code: redemption } = await json<{ code: string }>(api.post(`/api/journeys/${journey.id}/redemption/enable`, { headers }), "Código da Jornada");
    await ok(await studentApi.post("/api/learn/journeys/redeem", { data: { code: redemption }, headers: { "X-Study-Token": deviceToken } }), "Resgate");
    const stageId = journey.stages[0].id;

    const learner = await browser.newContext();
    const learn = await learner.newPage();
    await learn.addInitScript(([key, token]) => window.localStorage.setItem(key, token),
      [`arena-dev-device:${classroom.id}`, deviceToken] as const);
    await learn.goto(`/learn/journeys/${journey.id}/content/${stageId}`);
    const reader = learn.locator("article").filter({ has: learn.getByRole("heading", { name: "Arquitetura de Sistemas" }) });
    await expectRichMaterial(reader);
    // Media are scoped to the chapter: an asset not referenced by it is refused.
    // Distinct bytes (same bytes would be deduplicated into the material's own asset).
    const foreign = await json<{ id: string }>(api.post("/api/media/assets", { headers, multipart: { file: {
      name: "fora.png", mimeType: "image/png", buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64") } } }), "Upload fora do material");
    const denied = await studentApi.get(`/api/learn/journeys/${journey.id}/contents/${stageId}/assets/${foreign.id}`,
      { headers: { "X-Study-Token": deviceToken } });
    expect(denied.status()).toBe(404);

    // 3. Arena → Projector, and section sync is not shifted by images/diagrams.
    await ok(await api.put(`/api/sessions/${sessionId}/contextual-material`, { headers, data: { resourceId: resource.id } }), "Vincular material");
    const stage = await json<{ stageVersion: number }>(api.get(`/api/sessions/${sessionId}/stage`, { headers }), "Palco");
    const publication = await json<{ id: string; publishedStageVersion: number }>(api.post(`/api/sessions/${sessionId}/material-presentation`,
      { headers, data: { resourceId: resource.id, expectedVersion: stage.stageVersion, requestId: crypto.randomUUID() } }), "Publicar");
    const projector = await (await browser.newContext()).newPage();
    await projector.goto(`/projector?code=${joinCode}`);
    const projected = projector.getByRole("region", { name: "Conteúdo publicado para o projetor" });
    await expectRichMaterial(projected);
    await ok(await api.put(`/api/sessions/${sessionId}/material-presentation/section`, { headers, data: {
      publicationId: publication.id, anchor: "avaliacao", expectedVersion: publication.publishedStageVersion,
      requestId: crypto.randomUUID() } }), "Navegar seção");
    await expect(projected.locator("#avaliacao")).toBeInViewport({ timeout: 10_000 });
    const otherSession = await projector.request.get(`/api/projector/NOPE00/material/assets/${png.id}`);
    expect(otherSession.status()).toBe(404);

    // 4. A new revision: the frozen publication does not change; the Journey shows it after refresh.
    await ok(await api.put(`/api/library/resources/${resource.id}`, { headers, data: {
      title, body: body("\n## Revisão 2\nTexto novo da revisão."), format: "MARKDOWN", sourceType: "MANUAL", language: "pt-BR" } }), "Nova revisão");
    await projector.reload();
    await expect(projected.getByText("Texto novo da revisão.")).toHaveCount(0);
    await learn.reload();
    await expect(reader.getByText("Texto novo da revisão.")).toHaveCount(0);
    await ok(await api.post(`/api/journeys/${journey.id}/stages/${stageId}/refresh-resource`, { headers, data: { confirmReplacement: true } }), "Atualizar Jornada");
    await learn.reload();
    await expect(reader.getByText("Texto novo da revisão.")).toBeVisible();
    await loaded(reader, "Figura 1", "Foto PNG");
    await learner.close();
  } finally {
    if (sessionId) await api.post(`/api/sessions/${sessionId}/finish`, { headers }).catch(() => undefined);
    await api.dispose();
    await studentApi.dispose();
  }
});
