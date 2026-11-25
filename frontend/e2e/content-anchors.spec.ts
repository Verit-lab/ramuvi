import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

/**
 * v0.13.0 I1 (ADR-0080): the projector reader takes heading ids from the canonical
 * outline, never from its own slug, and section sync scrolls to the heading by id.
 * The headings below are the cases that diverged before v0.13 (link, setext, inline
 * code, Notion aside, fence-like content). The public projector contract is mocked.
 */

const CODE = "ANC130";
const SESSION_ID = "00000000-0000-4000-8000-000000000130";
const PUBLICATION_ID = "pub-0130";
const FILLER = "Texto contínuo para a leitura coletiva. ".repeat(40);

const BODY = [
  "# Introdução", FILLER,
  "Conceitos com setext\n--------------------", FILLER,
  "```mermaid\nflowchart TD\n# não é título\n```", FILLER,
  "![Figura sem seção](ramuvi-asset:00000000-0000-4000-8000-000000000000)", FILLER,
  "<aside>\n💡 Dica\n\n## Dentro do destaque\n</aside>", FILLER,
  "## Função `print()`", FILLER,
  "## Veja [a documentação](https://example.com/docs)", FILLER,
].join("\n\n");

const node = (level: number, title: string, anchor: string) => ({ level, title, anchor, sectionPath: [title], children: [] });
// Exactly what arena-outline-v2 emits for BODY (see outline-parity.json rules).
const OUTLINE_V2 = [
  node(1, "Introdução", "introducao"),
  node(2, "Conceitos com setext", "conceitos-com-setext"),
  node(2, "Dentro do destaque", "dentro-do-destaque"),
  node(2, "Função print()", "funcao-print"),
  node(2, "Veja a documentação", "veja-a-documentacao"),
];

function stage(version: number, anchor: string | null) {
  return {
    sessionId: SESSION_ID,
    primary: { type: "MATERIAL", sourceId: PUBLICATION_ID, displayName: null, step: null, activatedAt: null, sectionAnchor: anchor },
    overlays: { timer: false }, audience: "BOTH", occurredAt: new Date().toISOString(), stageVersion: version,
  };
}

async function mockProjector(page: Page, outline: unknown[], anchor: string) {
  const now = new Date().toISOString();
  const runtime = {
    stage: stage(1, anchor), buzzer: { status: "IDLE", presses: [] }, timer: { timer: null },
    wordCloud: { round: null }, poll: { round: null }, quiz: { round: null }, boss: null,
    ranking: { sessionId: SESSION_ID, visible: false, anonymized: true, limit: "TOP_5", hasScoreEvents: false,
      scoredParticipantCount: 0, entries: [], generatedAt: now },
  };
  await page.route(`**/api/projector/${CODE}`, (route) => route.fulfill({
    json: { sessionId: SESSION_ID, classroomName: "Turma", sessionTitle: "Aula v0.13", code: CODE,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(), serverTime: now, runtime },
    headers: { "cache-control": "no-store" },
  }));
  await page.route(`**/api/projector/${CODE}/material`, (route) => route.fulfill({
    json: { publicationId: PUBLICATION_ID, title: "Âncoras canônicas", revision: 1, format: "MARKDOWN",
      body: BODY, outline, parserVersion: "arena-outline-v2", contentHash: "e2e", stageVersion: 1 },
    headers: { "cache-control": "no-store" },
  }));
  await page.route(`**/api/projector/${CODE}/qr**`, (route) => route.fulfill({ status: 404 }));
  let socket: WebSocketRoute | null = null;
  await page.routeWebSocket(/\/ws\/projector\//, (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as { type?: string };
      if (message.type === "PING") { ws.send(JSON.stringify({ type: "PONG" })); return; }
      if (message.type !== "AUTH_PROJECTOR") return;
      const event = (type: string, payload: unknown) => JSON.stringify({ type, sessionId: SESSION_ID, occurredAt: now, payload });
      ws.send(event("AUTH_OK", {}));
      ws.send(event("RUNTIME_SNAPSHOT", runtime));
    });
  });
  return (version: number, nextAnchor: string) => socket!.send(JSON.stringify({
    type: "LIVE_STAGE_STATE", sessionId: SESSION_ID, occurredAt: new Date().toISOString(), payload: stage(version, nextAnchor) }));
}

const region = (page: Page) => page.getByRole("region", { name: "Conteúdo publicado para o projetor" });

test("v0.13 / I1: projector headings carry canonical ids and sync scrolls by id", async ({ page }) => {
  const navigate = await mockProjector(page, OUTLINE_V2, "veja-a-documentacao");
  await page.goto(`/projector?code=${CODE}`);

  const headings = region(page).locator("h1, h2, h3, h4, h5, h6");
  await expect(region(page).getByRole("heading", { name: "Veja a documentação" })).toBeVisible();
  expect(await headings.evaluateAll((items) => items.map((item) => [item.textContent, item.id])))
    .toEqual(OUTLINE_V2.map((entry) => [entry.title, entry.anchor]));

  // The link heading (previously a slug mismatch) is brought into view.
  await expect(region(page).locator("#veja-a-documentacao")).toBeInViewport();
  await expect(region(page).locator("#introducao")).not.toBeInViewport();

  // Setext and aside headings (previously invisible to the backend) are reachable.
  navigate(2, "conceitos-com-setext");
  await expect(region(page).locator("#conceitos-com-setext")).toBeInViewport();
  navigate(3, "dentro-do-destaque");
  await expect(region(page).locator("#dentro-do-destaque")).toBeInViewport();
});

test("v0.13 / I1: a frozen v1 outline stays navigable without guessing anchors", async ({ page }) => {
  // arena-outline-v1 kept raw Markdown titles, ignored setext and had its own slugs.
  const v1 = [
    node(1, "Introdução", "introducao"),
    node(2, "Dentro do destaque", "dentro-do-destaque"),
    node(2, "Função `print()`", "funcao-print"),
    node(2, "Veja [a documentação](https://example.com/docs)", "veja-a-documentacao-https-example-com-docs"),
  ];
  await mockProjector(page, v1, "funcao-print");
  await page.goto(`/projector?code=${CODE}`);

  // Position 2 is the setext heading v1 never counted: from there on titles disagree,
  // so those headings stay without ids instead of pointing at the wrong section.
  await expect(region(page).getByRole("heading", { name: "Veja a documentação" })).toBeVisible();
  const ids = await region(page).locator("h1, h2").evaluateAll((items) => items.map((item) => item.id));
  expect(ids[0]).toBe("introducao");
  expect(ids.slice(1).every((id) => id === "")).toBe(true);
  await expect(region(page).locator("h1")).toBeInViewport();
});
