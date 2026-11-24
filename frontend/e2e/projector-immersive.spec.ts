import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

/**
 * v0.12.5 — immersive projector chrome. The public projector contract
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

async function mockProjector(page: Page, { kind = "MATERIAL" as StageKind, anchor = null as string | null, timer = false } = {}) {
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
      body: SECTIONS.map((n) => `## Seção ${n}\n\nParágrafo de leitura ${n}. `.concat("Texto contínuo para exposição. ".repeat(14))).join("\n\n"),
      outline: SECTIONS.map((n) => ({ level: 2, title: `Seção ${n}`, anchor: `secao-${n}`, sectionPath: [`Seção ${n}`], children: [] })),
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
const region = (page: Page) => page.getByRole("region", { name: "Conteúdo publicado para o projetor" });

/** Distance from a heading to the top of the reading region, in CSS px. */
function headingOffset(page: Page, name: string) {
  return region(page).evaluate((element, heading) => {
    const target = [...element.querySelectorAll("h2")].find((node) => node.textContent === heading)!;
    return target.getBoundingClientRect().top - element.getBoundingClientRect().top;
  }, name);
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium" && !testInfo.title.startsWith("v0.12.5: toque"), "Desktop scenarios use Chromium; the touch scenario also runs on WebKit.");
  test.setTimeout(60_000);
  // Each test starts with default local preferences.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e-prefs-cleared")) {
      localStorage.removeItem("ramuvi.projector.chromePinned");
      localStorage.removeItem("ramuvi.projector.materialScale");
      sessionStorage.setItem("e2e-prefs-cleared", "1");
    }
  });
});

test("material: título real, barras recolhem após 5s ampliando a leitura e o timer segue visível", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page, { anchor: "secao-20", timer: true });
  await page.goto(`/projector?code=${CODE}`);

  const reader = page.getByTestId("projector-material-stage");
  await expect(reader.getByRole("heading", { level: 1, name: TITLE })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/LEITURA GUIADA/)).toHaveCount(0);
  await expect(page.getByTestId("projector-material-revision")).toHaveText("Revisão 3");
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  await expect.poll(() => region(page).evaluate((element) => element.scrollTop)).toBeGreaterThan(100);

  const before = await region(page).evaluate((element) => element.clientHeight);
  const offsetBefore = await headingOffset(page, "Seção 20");
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: 8_000 });
  // Collapsed rows really give the reader the space (not only opacity).
  await expect.poll(() => region(page).evaluate((element) => element.clientHeight)).toBeGreaterThan(before + 100);
  await expect.poll(() => headingOffset(page, "Seção 20")).toBeLessThan(offsetBefore + 4);
  expect(Math.abs(await headingOffset(page, "Seção 20") - offsetBefore)).toBeLessThanOrEqual(4);
  // Hidden controls are inert: out of the accessibility tree and tab order.
  await expect(page.getByRole("button", { name: "Fixar barras visíveis" })).toHaveCount(0);
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("timer")).toContainText("Leitura individual · 05:00");

  await page.mouse.move(400, 300);
  await page.mouse.move(420, 320);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  await expect(page.getByRole("button", { name: "Fixar barras visíveis" })).toBeVisible();
  expect(Math.abs(await headingOffset(page, "Seção 20") - offsetBefore)).toBeLessThanOrEqual(4);

  // Local font size keeps the same section at the top of the reader.
  await page.getByRole("button", { name: "Aumentar texto do material" }).click();
  await page.getByRole("button", { name: "Aumentar texto do material" }).click();
  await expect(page.getByRole("button", { name: /Restaurar tamanho padrão do texto \(atual 130%\)/ })).toBeVisible();
  await expect.poll(() => headingOffset(page, "Seção 20")).toBeLessThan(offsetBefore + 6);
  expect(await headingOffset(page, "Seção 20")).toBeGreaterThan(offsetBefore - 6);
  await page.reload();
  await expect(page.getByRole("button", { name: /atual 130%/ })).toBeVisible({ timeout: 15_000 });
});

test("4:3 e tela estreita: leitura sem overflow horizontal e barras recolhidas devolvem altura", async ({ page }) => {
  await mockProjector(page);
  for (const viewport of [{ width: 1024, height: 768 }, { width: 800, height: 600 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/projector?code=${CODE}`);
    await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
    const visible = await region(page).evaluate((element) => element.clientHeight);
    await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: 8_000 });
    await expect.poll(() => region(page).evaluate((element) => element.clientHeight)).toBeGreaterThan(visible + 60);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test("teclado: foco visível mantém as barras e fixar persiste localmente", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page);
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: 8_000 });

  // Any key brings the bars back; Tab then reaches the controls.
  await page.keyboard.press("Shift");
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  const pin = page.getByRole("button", { name: "Fixar barras visíveis" });
  for (let index = 0; index < 12 && !(await pin.evaluate((element) => element === document.activeElement)); index += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(pin).toBeFocused();
  await page.waitForTimeout(6_000);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  await expect(pin).toBeFocused();

  await page.keyboard.press("Enter");
  const unpin = page.getByRole("button", { name: "Liberar barras para ocultar automaticamente" });
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
  await expect(unpin).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(6_000);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");

  // Mouse activation does not keep focus trapped in controls that become inert.
  await unpin.click();
  await expect(page.getByRole("button", { name: "Fixar barras visíveis" })).toHaveAttribute("aria-pressed", "false");
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: 8_000 });
  expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Palco da aula");
});

test("aguardando: barras permanecem visíveis e o QR é um controle independente", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await mockProjector(page, { kind: "IDLE" });
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByRole("heading", { name: "Aguardando próxima dinâmica" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("img", { name: `QR Code para entrar na sessão ${CODE}` })).toBeVisible();
  await page.waitForTimeout(6_000);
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
  await expect(page.getByRole("heading", { name: "A aula foi finalizada" })).toBeVisible();
  await expect(page.getByTestId("projector-connection")).toHaveText("Encerrada");
  await expect(page.getByText("Offline")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /QR Code/ })).toHaveCount(0);
  await expect(page.getByTestId("projector-join")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /QR de ingresso/ })).toHaveCount(0);
  await expect(page.getByText(CODE, { exact: true })).toHaveCount(0);
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: 8_000 });
  await page.mouse.move(200, 200);
  await page.mouse.move(240, 260);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  await expect(page.getByRole("img", { name: /QR Code/ })).toHaveCount(0);
});

test("desconexão real: material oculto (fail-closed), indicador e barras visíveis", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const mock = await mockProjector(page);
  await page.goto(`/projector?code=${CODE}`);
  await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
  await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: 8_000 });

  mock.refuseReconnect();
  await mock.socket().close();
  await expect(page.getByTestId("projector-material-stage")).toHaveCount(0);
  await expect(page.getByText(TITLE)).toHaveCount(0);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
  await expect(page.getByTestId("projector-connection")).toHaveText(/Reconectando|Conectando|Offline/);
  await expect(page.getByRole("status").filter({ hasText: "Conexão interrompida" })).toBeVisible();
  await page.waitForTimeout(6_000);
  await expect(view(page)).toHaveAttribute("data-chrome", "visible");
});

test("v0.12.5: toque: tocar no palco revela as barras em tela estreita", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await mockProjector(page);
    await page.goto(`/projector?code=${CODE}`);
    await expect(page.getByTestId("projector-material-stage")).toBeVisible({ timeout: 15_000 });
    await expect(view(page)).toHaveAttribute("data-chrome", "hidden", { timeout: 8_000 });
    await page.touchscreen.tap(195, 420);
    await expect(view(page)).toHaveAttribute("data-chrome", "visible");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  } finally {
    await context.close();
  }
});
