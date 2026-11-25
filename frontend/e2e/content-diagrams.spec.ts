import { expect, test, type Page } from "./fixtures";

/**
 * v0.13.0 I6: ```mermaid blocks render locally (no CDN) as sandboxed images on the projector,
 * with an accessible description, zoom and source; an invalid diagram falls back to readable
 * code without breaking the reader; diagrams never create sections; the Mermaid library is
 * not downloaded for material without diagrams. The shared fixture fails on console errors
 * and CSP violations, so this also proves the production CSP is unchanged. Public projector
 * contract is mocked (no backend data).
 */

const CODE = "DGM130";
const SESSION_ID = "00000000-0000-4000-8000-000000000136";

const DIAGRAMS = [
  "# Modelagem",
  "Texto inicial.",
  "```mermaid\n%% alt: Fluxo de autenticação\nflowchart TD\n    A[Informar credenciais] --> B{Credenciais válidas?}\n    B -->|Sim| C[Acessar sistema]\n    B -->|Não| D[Exibir erro]\n    D --> A\n```",
  "## Classes",
  "```mermaid\nclassDiagram\n    class Aluno {\n      +String nome\n      +matricular()\n    }\n    Aluno --> Turma\n```",
  "```mermaid\n%% alt: Alunos e matrículas\nerDiagram\n    ALUNO ||--o{ MATRICULA : realiza\n    TURMA ||--o{ MATRICULA : recebe\n```",
  "## Erros",
  "```mermaid\nflowchart TD\n    A --> \n```",
  "```mermaid\nzenuml\n    A.metodo()\n```",
  "Fim do material.",
].join("\n\n");

const outline = [
  { level: 1, title: "Modelagem", anchor: "modelagem", sectionPath: ["Modelagem"], children: [
    { level: 2, title: "Classes", anchor: "classes", sectionPath: ["Modelagem", "Classes"], children: [] },
    { level: 2, title: "Erros", anchor: "erros", sectionPath: ["Modelagem", "Erros"], children: [] },
  ] },
];

async function mockProjector(page: Page, body: string, materialOutline: unknown[]) {
  const now = new Date().toISOString();
  const stage = { sessionId: SESSION_ID, primary: { type: "MATERIAL", sourceId: "pub-0136", displayName: null, step: null,
    activatedAt: null, sectionAnchor: null }, overlays: { timer: false }, audience: "BOTH", occurredAt: now, stageVersion: 1 };
  const runtime = { stage, buzzer: { status: "IDLE", presses: [] }, timer: { timer: null }, wordCloud: { round: null },
    poll: { round: null }, quiz: { round: null }, boss: null, ranking: { sessionId: SESSION_ID, visible: false, anonymized: true,
      limit: "TOP_5", hasScoreEvents: false, scoredParticipantCount: 0, entries: [], generatedAt: now } };
  await page.route(`**/api/projector/${CODE}`, (route) => route.fulfill({
    json: { sessionId: SESSION_ID, classroomName: "Turma", sessionTitle: "Aula", code: CODE,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(), serverTime: now, runtime },
    headers: { "cache-control": "no-store" } }));
  await page.route(`**/api/projector/${CODE}/material`, (route) => route.fulfill({
    json: { publicationId: "pub-0136", title: "Diagramas", revision: 1, format: "MARKDOWN", body,
      outline: materialOutline, parserVersion: "arena-outline-v2", contentHash: "e2e", stageVersion: 1 },
    headers: { "cache-control": "no-store" } }));
  await page.route(`**/api/projector/${CODE}/qr**`, (route) => route.fulfill({ status: 404 }));
  await page.routeWebSocket(/\/ws\/projector\//, (ws) => {
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as { type?: string };
      if (message.type === "PING") { ws.send(JSON.stringify({ type: "PONG" })); return; }
      if (message.type !== "AUTH_PROJECTOR") return;
      const event = (type: string, payload: unknown) => JSON.stringify({ type, sessionId: SESSION_ID, occurredAt: now, payload });
      ws.send(event("AUTH_OK", {}));
      ws.send(event("RUNTIME_SNAPSHOT", runtime));
    });
  });
}

const region = (page: Page) => page.getByRole("region", { name: "Conteúdo publicado para o projetor" });
const naturalWidth = (page: Page, name: string) =>
  region(page).getByRole("img", { name }).evaluate((element) => (element as HTMLImageElement).naturalWidth);

test.describe("v0.13 / I6 — Mermaid", () => {
  test("diagrams render locally as images with fallback, zoom and no new sections", async ({ page, allowedBrowserErrors }) => {
    allowedBrowserErrors.push(/\/qr/i); // QR is intentionally absent in this mock.
    const external: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (!["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol.startsWith("http")) external.push(url.host);
    });
    await mockProjector(page, DIAGRAMS, outline);
    await page.goto(`/projector?code=${CODE}`);

    for (const name of ["Fluxo de autenticação", "Diagrama: diagrama de classes", "Alunos e matrículas"]) {
      const image = region(page).getByRole("img", { name });
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => naturalWidth(page, name), { timeout: 15_000 }).toBeGreaterThan(0);
      expect(await image.getAttribute("src")).toMatch(/^blob:/);
    }
    expect(await region(page).locator("svg").count()).toBe(0); // never inlined into the DOM

    // Diagrams render only near the viewport: bring the error section into view first.
    await region(page).getByText("Fim do material.").scrollIntoViewIfNeeded();
    const fallbacks = region(page).getByRole("note");
    await expect(fallbacks).toHaveCount(2, { timeout: 15_000 });
    await expect(fallbacks.nth(0)).toContainText("Verifique a sintaxe do diagrama");
    await expect(fallbacks.nth(0)).toContainText("A -->");
    await expect(fallbacks.nth(1)).toContainText("Tipo de diagrama não suportado (zenuml)");
    await expect(region(page).getByText("Fim do material.")).toBeVisible();

    expect(await region(page).locator("h1, h2, h3, h4, h5, h6").evaluateAll((items) => items.map((item) => item.id)))
      .toEqual(["modelagem", "classes", "erros"]);

    const flow = region(page).getByRole("button", { name: "Ampliar Fluxo de autenticação" });
    await flow.scrollIntoViewIfNeeded();
    await flow.click();
    const dialog = page.getByRole("dialog", { name: "Fluxo de autenticação" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(external, "no CDN or external request").toEqual([]);
  });

  test("material without diagrams never downloads the Mermaid library", async ({ page, allowedBrowserErrors }) => {
    allowedBrowserErrors.push(/\/qr/i);
    const scripts: Promise<string>[] = [];
    page.on("response", (response) => {
      if (response.url().includes("/_next/static/chunks/") && response.url().endsWith(".js")) {
        scripts.push(response.text().catch(() => ""));
      }
    });
    await mockProjector(page, "# Texto\n\nSem diagramas.\n\n```js\nconsole.log(1)\n```",
      [{ level: 1, title: "Texto", anchor: "texto", sectionPath: ["Texto"], children: [] }]);
    await page.goto(`/projector?code=${CODE}`);
    await expect(region(page).getByText("Sem diagramas.")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const bodies = await Promise.all(scripts);
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.filter((body) => /cytoscape|dagre-d3|katex/.test(body))).toEqual([]);
  });
});
