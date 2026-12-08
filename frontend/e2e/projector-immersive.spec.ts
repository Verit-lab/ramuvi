import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

/**
 * v0.12.5/v0.12.6 — immersive projector chrome: overlay bars revealed only by
 * intent (edge hot zones, Tab), never by reading/scrolling. The public projector contract
 * (snapshot, material snapshot, QR and /ws/projector) is simulated in the
 * browser so these checks need no backend, credentials or real session data.
 */

const CODE = "IMM125";
const SESSION_ID = "00000000-0000-4000-8000-000000000125";
const PUBLICATION_ID = "pub-0125";
const TITLE = "Normalização de Bancos de Dados";
const SECTIONS = Array.from({ length: 40 }, (_, index) => index + 1);
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

type StageKind = "MATERIAL" | "IDLE";

function stage(kind: StageKind, version: number, anchor: string | null = null) {
  return {
    sessionId: SESSION_ID,
    primary: kind === "MATERIAL"
      ? { type: "MATERIAL", sourceId: PUBLICATION_ID, displayName: null, step: null, activatedAt: null, sectionAnchor: anchor }
      : { type: "IDLE", sourceId: null, displayName: null, step: null, activatedAt: null },
    overlays: { timer: true },
    audience: "BOTH",
    occurredAt: new Date().toISOString(),
    stageVersion: version,
  };
}

function runtime(kind: StageKind, anchor: string | null, withTimer: boolean) {
  const now = new Date().toISOString();
  return {
    stage: stage(kind, 1, anchor),
    buzzer: { status: "IDLE", presses: [] },
    timer: {
      timer: withTimer ? {
        id: "timer-0125", sessionId: SESSION_ID, title: "Leitura individual", status: "PAUSED",
        durationSeconds: 600, remainingSeconds: 300, createdAt: now, updatedAt: now,
      } : null,
    },
    wordCloud: { round: null },
    poll: { round: null },
    quiz: { round: null },
    boss: null,
    ranking: {
      sessionId: SESSION_ID, visible: false, anonymized: true, limit: "TOP_5", hasScoreEvents: false,
      scoredParticipantCount: 0, entries: [], generatedAt: now,
    },
  };
}

type ProjectorMock = {
  socket: () => WebSocketRoute;
  send: (type: string, payload: unknown) => void;
  /** Refuse authorization on future connections (simulates a lost backend). */
  refuseReconnect: () => void;
};

async function mockProjector(page: Page, { kind = "MATERIAL" as StageKind, anchor = null as string | null, timer = false, titleInBody = false } = {}) {
  const initialRuntime = runtime(kind, anchor, timer);
  await page.route(`**/api/projector/${CODE}`, (route) => route.fulfill({
    json: {
      sessionId: SESSION_ID, classroomName: "Turma Imersiva", sessionTitle: "Aula v0.12.5", code: CODE,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(), serverTime: new Date().toISOString(),
      runtime: initialRuntime,
    },
    headers: { "cache-control": "no-store" },
  }));
  await page.route(`**/api/projector/${CODE}/material`, (route) => route.fulfill({
    json: {
      publicationId: PUBLICATION_ID, title: TITLE, revision: 3, format: "MARKDOWN",
      body: (titleInBody ? `# ${TITLE}\n\n` : "")
        + SECTIONS.map((n) => `## Seção ${n}\n\nParágrafo de leitura ${n}. `.concat("Texto contínuo para exposição. ".repeat(14))).join("\n\n"),
      outline: [
        ...(titleInBody ? [{ level: 1, title: TITLE, anchor: "titulo", sectionPath: [TITLE], children: [] }] : []),
        ...SECTIONS.map((n) => ({ level: 2, title: `Seção ${n}`, anchor: `secao-${n}`, sectionPath: [`Seção ${n}`], children: [] })),
      ],
      parserVersion: "e2e", contentHash: "e2e", stageVersion: 1,
    },
    headers: { "cache-control": "no-store" },
  }));
  await page.route(`**/api/projector/${CODE}/qr**`, (route) => route.fulfill({ body: PNG_1PX, contentType: "image/png" }));

  let current: WebSocketRoute | null = null;
  let accept = true;
  await page.routeWebSocket(/\/ws\/projector\//, (ws) => {
    current = ws;
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as { type?: string };
      if (message.type === "PING" && accept) { ws.send(JSON.stringify({ type: "PONG" })); return; }
      if (message.type !== "AUTH_PROJECTOR" || !accept) return;
      const event = (type: string, payload: unknown) => JSON.stringify({
        type, sessionId: SESSION_ID, occurredAt: new Date().toISOString(), payload });
      ws.send(event("AUTH_OK", {}));
      ws.send(event("RUNTIME_SNAPSHOT", initialRuntime));
    });
  });
  const mock: ProjectorMock = {
    socket: () => { if (!current) throw new Error("Projector socket not opened"); return current; },
    send: (type, payload) => mock.socket().send(JSON.stringify({
      type, sessionId: SESSION_ID, occurredAt: new Date().toISOString(), payload })),
    refuseReconnect: () => { accept = false; },
  };
  return mock;
}

const view = (page: Page) => page.getByTestId("projector-view");
const HIDE_TIMEOUT = 6_000;
/** Pointer positions: reading area, top edge and bottom edge of the viewport. */
async function pointerTo(page: Page, where: "middle" | "top" | "bottom") {
  const { width, height } = page.viewportSize()!;
  const y = where === "top" ? 4 : where === "bottom" ? height - 4 : Math.round(height / 2);
  await page.mouse.move(Math.round(width / 2), y, { steps: 3 });
}
const region = (page: Page) => page.getByRole("region", { name: "Conteúdo publicado para o projetor" });

/** Distance from a heading to the top of the reading region, in CSS px. */
function headingOffset(page: Page, name: string) {
  return region(page).evaluate((element, heading) => {
    const target = [...element.querySelectorAll("h2")].find((node) => node.textContent === heading)!;
    return target.getBoundingClientRect().top - element.getBoundingClientRect().top;
  }, name);
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium" && !testInfo.title.startsWith("v0.12.5: toque") && !testInfo.title.startsWith("I7:"), "Desktop scenarios use Chromium; the touch scenario also runs on WebKit.");
  test.setTimeout(60_000);
  // Each test starts with default local preferences.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e-prefs-cleared")) {
      localStorage.removeItem("ramuvi.projector.chromePinned");
      localStorage.removeItem("ramuvi.projector.materialScale");
      localStorage.removeItem("ramuvi.projector.theme");
      sessionStorage.setItem("e2e-prefs-cleared", "1");
    }
  });
});

test("material: barras recolhem em ~3s como overlay, scroll não as reexibe e cada borda revela só a sua barra", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page, { anchor: "secao-20", timer: true });
  await page.goto(`/projector?code=${CODE}`);

  const reader = page.getByTestId("projector-material-stage");
  await expect(reader.getByRole("heading", { level: 1, name: TITLE })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/LEITURA GUIADA/)).toHaveCount(0);
  // Revision is kept for assistive tech but is not a headline on the stage.
  await expect(page.getByTestId("projector-material-revision")).toHaveText("Revisão 3");
  await expect(page.getByTestId("projector-material-revision")).not.toBeInViewport();
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  await expect.poll(() => region(page).evaluate((element) => element.scrollTop)).toBeGreaterThan(100);

  const before = await region(page).evaluate((element) => element.clientHeight);
  const offsetBefore = await headingOffset(page, "Seção 20");
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });
  // Overlays: hiding/revealing the bars never reflows the reader.
  expect(await region(page).evaluate((element) => element.clientHeight)).toBe(before);
  expect(Math.abs(await headingOffset(page, "Seção 20") - offsetBefore)).toBeLessThanOrEqual(1);
  // Hidden controls are inert: out of the accessibility tree and tab order.
  await expect(page.getByRole("button", { name: "Fixar barras visíveis" })).toHaveCount(0);
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("timer")).toContainText("Leitura individual · 05:00");

  // Reading: pointer moves, wheel and keyboard scrolling keep the bars away.
  await pointerTo(page, "middle");
  await page.mouse.move(500, 300, { steps: 4 });
  const scrolled = await region(page).evaluate((element) => element.scrollTop);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => region(page).evaluate((element) => element.scrollTop)).toBeGreaterThan(scrolled + 100);
  await region(page).focus();
  await page.keyboard.press("PageDown");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(800);
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden");

  // Top edge reveals only the header; it retracts ~3s after leaving.
  await pointerTo(page, "top");
  await expect(view(page)).toHaveAttribute("data-header", "visible");
  await expect(view(page)).toHaveAttribute("data-footer", "hidden");
  await expect(page.getByRole("button", { name: "Fixar barras visíveis" })).toBeVisible();
  expect(await region(page).evaluate((element) => element.clientHeight)).toBe(before);
  await page.waitForTimeout(3_500);
  await expect(view(page)).toHaveAttribute("data-header", "visible", { timeout: 100 });
  await pointerTo(page, "middle");
  await page.waitForTimeout(1_500);
  await expect(view(page)).toHaveAttribute("data-header", "visible");
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });

  // Bottom edge reveals only the footer, and the timer floats above it.
  await pointerTo(page, "bottom");
  await expect(view(page)).toHaveAttribute("data-footer", "visible");
  await expect(view(page)).toHaveAttribute("data-header", "hidden");
  await expect(page.getByRole("img", { name: `QR Code para entrar na sessão ${CODE}` })).toBeVisible();
  const footerTop = await page.getByTestId("projector-footer").evaluate((element) => element.getBoundingClientRect().top);
  await expect.poll(() => page.getByRole("timer").evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(footerTop);
  await pointerTo(page, "middle");
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });

  // Local font size keeps the same section at the top of the reader.
  await pointerTo(page, "top");
  const sectionBeforeScale = await region(page).evaluate((element) => {
    const top = element.getBoundingClientRect().top;
    const heading = [...element.querySelectorAll("h2")].find((node) => node.getBoundingClientRect().bottom > top + 1)!;
    return { name: heading.textContent!, offset: heading.getBoundingClientRect().top - top };
  });
  await page.getByRole("button", { name: "Aumentar texto do material" }).click();
  await page.getByRole("button", { name: "Aumentar texto do material" }).click();
  await expect(page.getByRole("button", { name: /Restaurar tamanho padrão do texto \(atual 130%\)/ })).toBeVisible();
  await expect.poll(() => headingOffset(page, sectionBeforeScale.name)).toBeLessThan(sectionBeforeScale.offset + 6);
  expect(await headingOffset(page, sectionBeforeScale.name)).toBeGreaterThan(sectionBeforeScale.offset - 6);
  await page.reload();
  await pointerTo(page, "top");
  await expect(page.getByRole("button", { name: /atual 130%/ })).toBeVisible({ timeout: 15_000 });
});

test("título: material cujo Markdown abre com o mesmo título exibe um único título", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page, { titleInBody: true, anchor: "secao-3" });
  await page.goto(`/projector?code=${CODE}`);
  const reader = page.getByTestId("projector-material-stage");
  await expect(reader).toHaveAttribute("data-title-source", "body", { timeout: 15_000 });
  await expect(reader.getByRole("heading", { name: TITLE })).toHaveCount(1);
  await expect(reader.getByText(TITLE, { exact: true })).toHaveCount(1);
  // Section sync still lands on the right heading (outline indexes intact).
  await expect.poll(() => headingOffset(page, "Seção 3")).toBeLessThan(40);
  expect(await headingOffset(page, "Seção 3")).toBeGreaterThan(-4);
});

test("4:3 e tela estreita: leitura sem overflow horizontal e barras em overlay não roubam altura", async ({ page }) => {
  await mockProjector(page);
  for (const viewport of [{ width: 1024, height: 768 }, { width: 800, height: 600 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/projector?code=${CODE}`);
    await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
    const visible = await region(page).evaluate((element) => element.clientHeight);
    await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });
    expect(await region(page).evaluate((element) => element.clientHeight)).toBe(visible);
    expect(visible).toBeGreaterThan(viewport.height - 160);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test("teclado: Tab revela os controles, foco visível os mantém e fixar persiste localmente", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page);
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });

  // Reading keys do not; Tab reveals the header (only) and focuses the toolbar.
  await page.keyboard.press("Shift");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(500);
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden");
  await page.keyboard.press("Tab");
  await expect(view(page)).toHaveAttribute("data-header", "visible");
  await expect(view(page)).toHaveAttribute("data-footer", "hidden");
  await expect(page.getByRole("button", { name: "Diminuir texto do material" })).toBeFocused();

  // Focusing the QR toggle (footer-related) also reveals the footer.
  const qr = page.getByRole("button", { name: "Ocultar QR de ingresso" });
  const pin = page.getByRole("button", { name: "Fixar barras visíveis" });
  for (let index = 0; index < 8 && !(await qr.evaluate((element) => element === document.activeElement)); index += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(qr).toBeFocused();
  await expect(view(page)).toHaveAttribute("data-footer", "visible");
  await page.keyboard.press("Tab");
  await expect(pin).toBeFocused();
  await expect(view(page)).toHaveAttribute("data-footer", "hidden", { timeout: HIDE_TIMEOUT });
  await page.waitForTimeout(4_000);
  await expect(view(page)).toHaveAttribute("data-header", "visible");
  await expect(pin).toBeFocused();

  await page.keyboard.press("Enter");
  const unpin = page.getByRole("button", { name: "Liberar barras para ocultar automaticamente" });
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(4_000);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");

  // Mouse activation does not keep focus trapped in controls that become inert.
  await unpin.click();
  await expect(page.getByRole("button", { name: "Fixar barras visíveis" })).toHaveAttribute("aria-pressed", "false");
  await pointerTo(page, "middle");
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });
  expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Palco da sessão");
});

test("apresentando: QR alterna pelo cabeçalho e tela cheia continua funcionando", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page);
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });

  await pointerTo(page, "top");
  await page.getByRole("button", { name: "Ocultar QR de ingresso" }).click();
  await expect(page.getByRole("button", { name: "Mostrar QR de ingresso" })).toHaveAttribute("aria-pressed", "false");
  await pointerTo(page, "bottom");
  await expect(view(page)).toHaveAttribute("data-footer", "visible");
  await expect(page.getByRole("img", { name: /QR Code/ })).toHaveCount(0);
  await expect(page.getByText("QR de ingresso oculto neste projetor")).toBeVisible();
  await pointerTo(page, "top");
  await page.getByRole("button", { name: "Mostrar QR de ingresso" }).click();
  await pointerTo(page, "bottom");
  await expect(page.getByRole("img", { name: /QR Code/ })).toBeVisible();

  await pointerTo(page, "top");
  await page.getByRole("button", { name: "Entrar em tela cheia" }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(page.getByRole("button", { name: "Sair da tela cheia" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Sair da tela cheia" }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
});

test("aguardando: barras permanecem visíveis e o QR é um controle independente", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page, { kind: "IDLE" });
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByRole("heading", { name: "Aguardando próxima dinâmica" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("img", { name: `QR Code para entrar na sessão ${CODE}` })).toBeVisible();
  await page.waitForTimeout(4_000);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");

  await page.getByRole("button", { name: "Ocultar QR de ingresso" }).click();
  await expect(page.getByRole("img", { name: /QR Code/ })).toHaveCount(0);
  await expect(page.getByText("QR de ingresso oculto neste projetor")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mostrar QR de ingresso" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Fixar barras visíveis" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Mostrar QR de ingresso" }).click();
  await expect(page.getByRole("img", { name: /QR Code/ })).toBeVisible();
});

test("encerramento: status Encerrada, nenhum QR e barras retráteis", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const mock = await mockProjector(page, { kind: "IDLE" });
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByTestId("projector-connection")).toHaveText("Sincronizado", { timeout: 15_000 });
  mock.send("SESSION_FINISHED", {});
  await expect(page.getByRole("heading", { name: "A sessão foi encerrada" })).toBeVisible();
  await expect(page.getByTestId("projector-connection")).toHaveText("Encerrada");
  await expect(page.getByText("Offline")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /QR Code/ })).toHaveCount(0);
  await expect(page.getByTestId("projector-join")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /QR de ingresso/ })).toHaveCount(0);
  await expect(page.getByText(CODE, { exact: true })).toHaveCount(0);
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });
  await pointerTo(page, "middle");
  await page.waitForTimeout(500);
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden");
  await pointerTo(page, "top");
  await expect(view(page)).toHaveAttribute("data-header", "visible");
  await expect(page.getByTestId("projector-connection")).toHaveText("Encerrada");
  await pointerTo(page, "bottom");
  await expect(view(page)).toHaveAttribute("data-footer", "visible");
  await expect(page.getByRole("img", { name: /QR Code/ })).toHaveCount(0);
});

test("desconexão real: material oculto (fail-closed), indicador e barras visíveis", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const mock = await mockProjector(page);
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });

  mock.refuseReconnect();
  await mock.socket().close();
  await expect(page.getByTestId("projector-material-stage")).toHaveCount(0);
  await expect(page.getByText(TITLE)).toHaveCount(0);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  await expect(page.getByTestId("projector-connection")).toHaveText(/Reconectando|Conectando|Offline/);
  await expect(page.getByRole("status").filter({ hasText: "Conexão interrompida" })).toBeVisible();
  await page.waitForTimeout(4_000);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
});

test("v0.12.5: toque: tocar na leitura não revela barras; tocar na borda revela só a barra dela", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await mockProjector(page);
    await page.goto(`/projector?code=${CODE}`);
    await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
    await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });
    await page.touchscreen.tap(195, 420);
    await page.waitForTimeout(500);
    await expect(view(page)).toHaveAttribute("data-chrome", "hidden");
    await page.touchscreen.tap(195, 20);
    await expect(view(page)).toHaveAttribute("data-header", "visible");
    await expect(view(page)).toHaveAttribute("data-footer", "hidden");
    await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: HIDE_TIMEOUT });
    await page.touchscreen.tap(195, 830);
    await expect(view(page)).toHaveAttribute("data-footer", "visible");
    await expect(view(page)).toHaveAttribute("data-header", "hidden");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  } finally {
    await context.close();
  }
});

test("I7: simuladores independentes em dois projetores, navegação e retirada", async ({ page, browser }, testInfo) => {
  // Independent browser contexts model distinct devices, not two tabs competing
  // for the mobile WebKit accessibility tree.
  const secondContext = await browser.newContext(testInfo.project.use);
  const second = await secondContext.newPage();
  try {
    const documentJson = JSON.stringify({version: 1, title: "Simulador local", states: [
      {id: "capacity", kind: "integer", min: 0, max: 100, initial: 50},
    ], components: [
      {id: "range", kind: "range", label: "Capacidade", state: "capacity"},
      {id: "step", kind: "button", label: "Aumentar", action: {kind: "step", state: "capacity", delta: 10}},
    ]});
    const prepare = async (target: Page) => {
      await target.bringToFront();
      const mock = await mockProjector(target);
      await target.route(`**/api/projector/${CODE}/material`, route => route.fulfill({
        json: {publicationId: PUBLICATION_ID, title: TITLE, revision: 3, format: "MARKDOWN",
          body: "# Aula\n\n```ramuvi-interactive\nfirst\n```\n\n## Seção 2\n\n```ramuvi-interactive\nsecond\n```",
          outline: [{level: 1, title: "Aula", anchor: "aula", sectionPath: ["Aula"], children: []},
            {level: 2, title: "Seção 2", anchor: "secao-2", sectionPath: ["Seção 2"], children: []}],
          parserVersion: "e2e", contentHash: "e2e", stageVersion: 1,
          interactive: {status: "AVAILABLE", notice: null, placements: ["first", "second"].map(slot => ({slot, revision: 1, documentJson}))}},
        headers: {"cache-control": "no-store"},
      }));
      await target.goto(`/projector?code=${CODE}`);
      await expect(target.getByRole("slider")).toHaveCount(2, { timeout: 15_000 });
      return mock;
    };
    const firstMock = await prepare(page);
    const secondMock = await prepare(second);
    await page.bringToFront();
    const sliders = page.getByRole("slider");
    await page.getByRole("button", {name: "Aumentar", exact: true}).first().click();
    await expect(sliders.first()).toHaveValue("60");
    await expect(sliders.last()).toHaveValue("50");
    await second.bringToFront();
    await expect(second.getByRole("slider").first()).toHaveValue("50");
    await page.bringToFront();
    firstMock.send("LIVE_STAGE_STATE", stage("MATERIAL", 2, "secao-2"));
    await expect(page.getByRole("heading", {name: "Seção 2"})).toBeInViewport();
    await expect(sliders.first()).toHaveValue("60");
    await page.getByRole("button", {name: "Reiniciar interação"}).first().click();
    await expect(sliders.first()).toHaveValue("50");
    firstMock.send("LIVE_STAGE_STATE", stage("IDLE", 3));
    await expect(sliders).toHaveCount(0);
    await second.bringToFront();
    secondMock.send("SESSION_FINISHED", {});
    await expect(second.getByRole("slider")).toHaveCount(0);
  } finally { await secondContext.close(); }
});

// The projector API and WebSocket are mocked; exclude service-worker interception
// from this isolated theme contract, not from the existing PWA coverage.
test.describe("I7: projector theme contract", () => {
  test.use({ serviceWorkers: "block" });
  test("I7: projector theme is reversible, independent and preserves the paused timer", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.addInitScript(() => localStorage.setItem("arena-dev-theme", "light"));
    await mockProjector(page, { kind: "MATERIAL", timer: true });
    await page.goto(`/projector?code=${CODE}`);
    await expect(view(page)).toHaveAttribute("data-projector-theme", "dark");
    await expect(page.getByRole("timer")).toContainText("05:00");
    await pointerTo(page, "top");
    await page.getByTestId("projector-theme-toggle").click();
    await expect(view(page)).toHaveAttribute("data-projector-theme", "light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByRole("timer")).toContainText("05:00");
    await expect(page.getByTestId("projector-material-stage").getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
    await page.reload();
    await expect(view(page)).toHaveAttribute("data-projector-theme", "light");
    await pointerTo(page, "top");
    await page.getByTestId("projector-theme-toggle").click();
    await expect(view(page)).toHaveAttribute("data-projector-theme", "dark");
    await expect(page.getByRole("timer")).toContainText("05:00");
  });
});
