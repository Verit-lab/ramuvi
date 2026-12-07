import {
  expect,
  request,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "./fixtures";

type ClassroomView = { id: string; name: string };
type StudentView = { id: string };
type SessionView = { id: string; title: string };

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

const viewports = [
  { width: 1920, height: 1080 },
  { width: 1728, height: 920 },
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1024, height: 768 },
  { width: 820, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];

async function expectOk(response: APIResponse, operation: string) {
  if (!response.ok()) {
    throw new Error(`${operation} falhou (${response.status()}): ${await response.text()}`);
  }
}
async function authenticatedApi() {
  const api = await request.newContext({ baseURL: apiBaseUrl });
  const csrfResponse = await api.get("/api/auth/csrf");
  await expectOk(csrfResponse, "Token CSRF E2E");
  const { token: csrfToken } = (await csrfResponse.json()) as { token: string };
  const csrfHeaders = { "X-XSRF-TOKEN": csrfToken };
  const login = await api.post("/api/auth/login", {
    data: { username: teacherUsername, password: teacherPassword },
    headers: csrfHeaders,
  });
  await expectOk(login, "Login E2E");
  return { api, csrfHeaders };
}

async function createFixture(api: APIRequestContext, csrfHeaders: Record<string, string>) {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const classroomName = `Organizar e operacionalizar procedimentos de recepção - 76h · Responsividade ${suffix}`;

  const classroomResponse = await api.post("/api/classrooms", {
    data: { name: classroomName, code: `UX-${suffix.slice(-6)}`, themeColor: "teal", themeIcon: "code" },
    headers: csrfHeaders,
  });
  await expectOk(classroomResponse, "Criação da turma responsiva");
  const classroom = (await classroomResponse.json()) as ClassroomView;

  const studentIds: string[] = [];
  for (let index = 0; index < 2; index += 1) {
    const studentResponse = await api.post("/api/students", {
      data: {
        registration: `UX-${suffix}-${index + 1}`,
        name: `Aluno Responsivo ${index + 1}`,
        nickname: `Aluno ${index + 1}`,
      },
      headers: csrfHeaders,
    });
    await expectOk(studentResponse, "Criação do aluno responsivo");
    const student = (await studentResponse.json()) as StudentView;
    studentIds.push(student.id);
    const enrollment = await api.post(`/api/classrooms/${classroom.id}/students/${student.id}`, {
      headers: csrfHeaders,
    });
    await expectOk(enrollment, "Matrícula responsiva");
  }

  return { classroom, studentIds };
}
async function loginAndOpenClassroom(page: Page, classroomName: string) {
  const csrfResponse = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
  await expectOk(csrfResponse, "Token CSRF do navegador");
  const { token } = (await csrfResponse.json()) as { token: string };
  const loginResponse = await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
    headers: { "X-XSRF-TOKEN": token },
    data: { username: teacherUsername, password: teacherPassword },
  });
  await expectOk(loginResponse, "Login do navegador");
  await page.goto("/teach");
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible({ timeout: 10_000 });

  const card = page.locator("article.overview-class-card").filter({ hasText: classroomName });
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
}

// The open screen lives in the URL, so a reload lands back on the same classroom.
async function reopenClassroomAfterReload(page: Page, classroomName: string) {
  await page.reload();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  await expect(page.getByTestId("classroom-home-hero")).toContainText(classroomName);
}
async function expectInsideViewport(page: Page, testId: string, viewportWidth: number) {
  const box = await page.getByTestId(testId).boundingBox();
  expect(box, `${testId} precisa possuir caixa visual`).not.toBeNull();
  if (!box) return;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth + 1);
}

async function assertClassroomGutter(page: Page, view: string) {
  const inset = await page.evaluate(() => {
    const workspace = document.querySelector<HTMLElement>(".classroom-workspace")!;
    const content = workspace.querySelector<HTMLElement>(":scope > :not(.classroom-section-nav)")!;
    const style = getComputedStyle(content);
    return {
      left: Number.parseFloat(style.paddingLeft),
      right: Number.parseFloat(style.paddingRight),
      top: Number.parseFloat(style.paddingTop),
      bottom: Number.parseFloat(style.paddingBottom),
      width: workspace.getBoundingClientRect().width,
      viewport: window.innerWidth,
    };
  });
  if (inset.viewport >= 1200) {
    expect(inset.left, `sem margem interna duplicada em ${view}`).toBe(0);
    expect(inset.right, `sem margem interna duplicada em ${view}`).toBe(0);
  } else {
    expect(inset.left, `padding à esquerda em ${view}`).toBeGreaterThanOrEqual(15);
    expect(inset.right, `padding à direita em ${view}`).toBeGreaterThanOrEqual(15);
  }
  expect(Math.abs(inset.left - inset.right), `padding simétrico em ${view}`).toBeLessThanOrEqual(1);
  expect(inset.top, `respiro superior em ${view}`).toBeGreaterThanOrEqual(15);
  expect(inset.bottom, `respiro inferior em ${view}`).toBeGreaterThanOrEqual(19);
  if (inset.viewport >= 1920) {
    expect(inset.width, `workspace ampliado em ${view}`).toBeGreaterThan(1700);
    expect(inset.width).toBeLessThanOrEqual(2880);
  }
}

async function assertHomeLayout(page: Page, viewport: { width: number; height: number }) {
  await assertClassroomGutter(page, `Início ${viewport.width}px`);
  await expect(page.getByText("TURMA", { exact: true })).toBeVisible();
  await expect(page.getByTestId("classroom-session-panel")).toBeVisible();
  expect(await page.getByTestId("classroom-home-hero").evaluate(el => el.nextElementSibling?.getAttribute("data-testid"))).toBe("classroom-session-panel");
  await expect(page.getByTestId("classroom-session-action")).toBeVisible();
  await expect(page.getByTestId("classroom-summary")).toBeVisible();
  const integration = page.getByTestId("classroom-integration-workspace");
  await expect(integration).not.toHaveAttribute("data-state", "loading");
  if (viewport.width >= 1200 && await integration.getAttribute("data-state") === "empty") await expect(integration).toBeHidden();
  else await expect(integration).toBeVisible();

  const overflow = await page.evaluate(
    () =>
      Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
  );
  expect(
    overflow,
    `overflow horizontal em ${viewport.width}x${viewport.height}`,
  ).toBeLessThanOrEqual(1);
  const scrollY = await page.evaluate(() => window.scrollY);
  expect(scrollY, "Home da turma deve abrir no topo").toBeLessThanOrEqual(1);

  const skipLinkState = await page.locator(".skip-link").evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      focused: document.activeElement === element,
      focusVisible: element.matches(":focus-visible"),
      bottom: rect.bottom,
    };
  });
  expect(skipLinkState.focused).toBe(false);
  expect(skipLinkState.focusVisible).toBe(false);
  expect(
    skipLinkState.bottom,
    "skip-link deve permanecer fora da viewport sem foco",
  ).toBeLessThanOrEqual(0);

  await expectInsideViewport(page, "classroom-home-hero", viewport.width);
  await expectInsideViewport(page, "classroom-session-panel", viewport.width);
  await expectInsideViewport(page, "classroom-session-action", viewport.width);
  await expectInsideViewport(page, "classroom-summary", viewport.width);

  const panel = page.getByTestId("classroom-session-panel");
  const action = page.getByTestId("classroom-session-action");
  const state = panel.getByText(/Sem sessão ativa|SESSÃO EM ANDAMENTO/).first();
  const copy = state.locator("../..");
  const [copyBox, actionBox] = await Promise.all([copy.boundingBox(), action.boundingBox()]);
  if (viewport.width <= 640) {
    expect(copyBox).toBeNull();
    expect(actionBox).not.toBeNull();
    expect(Math.abs((await panel.boundingBox())!.height-actionBox!.height)).toBeLessThanOrEqual(1);
  } else {
    expect(copyBox).not.toBeNull();
    expect(actionBox).not.toBeNull();
  }

  if (copyBox && actionBox) {
    if (viewport.width <= 820) {
      expect(actionBox.y).toBeGreaterThanOrEqual(copyBox.y + copyBox.height - 1);
    } else {
      expect(actionBox.x).toBeGreaterThanOrEqual(copyBox.x + copyBox.width - 1);
    }
  }
  const cards = page.getByTestId("classroom-summary").locator(":scope > div");
  await expect(cards).toHaveCount(2);
  const [firstBox, secondBox] = await Promise.all([
    cards.nth(0).boundingBox(),
    cards.nth(1).boundingBox(),
  ]);
  expect(firstBox).not.toBeNull();
  expect(secondBox).not.toBeNull();

  if (firstBox && secondBox) {
    expect(secondBox.y).toBeGreaterThanOrEqual(firstBox.y + firstBox.height - 1);
  }
}

test.describe.serial("Classroom Home responsive contract", () => {
  let api: APIRequestContext;
  let csrfHeaders: Record<string, string>;
  let fixture: Awaited<ReturnType<typeof createFixture>>;
  let activeSession: SessionView | undefined;

  test.beforeAll(async () => {
    ({ api, csrfHeaders } = await authenticatedApi());
    fixture = await createFixture(api, csrfHeaders);
  });

  test.afterAll(async () => {
    if (activeSession) {
      await api.post(`/api/sessions/${activeSession.id}/finish`, { headers: csrfHeaders });
    }
    await api.delete(`/api/classrooms/${fixture.classroom.id}`, {
      data: { confirmationName: fixture.classroom.name },
      headers: csrfHeaders,
    });
    await api.dispose();
  });
  test.describe("Ingressos sem interferência do service worker da PWA", () => {
    test.use({ serviceWorkers: "block" });
    test("Home mantém estado do convite, revisão e compartilhamento sem persistir o segredo", async ({
      page,
    }) => {
      const token = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
      let generated = false;
      let pendingRequests = 1;
      const expiresAt = new Date(Date.now() + 7 * 86400_000).toISOString();
      let generatedRequest: { validDays: number; requiresApproval: boolean } | undefined;
      await page.route("**/api/student-account-invitations/capabilities", (route) =>
        route.fulfill({
          status: 200,
          json: { classroomJoinLinksEnabled: true, autoEmailLinkEnabled: false },
        }),
      );
      await page.route(/\/api\/classrooms\/[^/]+\/join-link$/, (route) => {
        if (route.request().method() === "POST") {
          generatedRequest = route.request().postDataJSON() as typeof generatedRequest;
          generated = true;
          return route.fulfill({
            status: 201,
            json: {
              token,
              path: `/learn?account=1#ingresso=${token}`,
              expiresAt: expiresAt,
              requiresApproval: true,
            },
          });
        }
        return route.fulfill({
          status: 200,
          json: {
            active: generated,
            createdAt: generated ? "2026-11-23T12:00:00Z" : null,
            expiresAt: generated ? expiresAt : null,
            expired: false,
            requiresApproval: generated,
            acceptedCount: 0,
            lastAcceptedAt: null,
            pendingRequests,
          },
        });
      });

      await page.route(/\/api\/classrooms\/[^/]+\/join-requests$/, (route) =>
        route.fulfill({ status: 200, json: { requests: pendingRequests ? [{
          requestId: "pilot-request", reason: "APPROVAL_REQUIRED", displayName: "Aluno de teste",
          verifiedEmail: null, createdAt: new Date().toISOString(), accountAlreadyLinked: false,
          emailMatchStudentId: null,
        }] : [], candidates: [] } }),
      );
      await page.route(/\/api\/classrooms\/[^/]+\/join-requests\/pilot-request\/approve$/, (route) => {
        pendingRequests = 0;
        return route.fulfill({ status: 200, json: {} });
      });
      await loginAndOpenClassroom(page, fixture.classroom.name);
      const ingress = page.getByTestId("classroom-home-ingress");
      await expect(ingress).toContainText("Nenhum convite ativo");
      await expect(ingress).toContainText("1 pedido aguardando aprovação");
      await ingress.getByRole("button", { name: "Analisar pedidos" }).click();
      const review = page.getByRole("dialog", { name: "Pedidos de ingresso" });
      await expect(review.getByTestId("join-request-item")).toContainText("Aluno de teste");
      await review.getByRole("button", { name: "Aprovar como novo: Aluno de teste" }).click();
      await expect(review).toContainText("Nenhum pedido aguardando");
      await review.getByRole("button", { name: "Fechar pedidos de ingresso" }).click();
      await expect(ingress).toContainText("Nenhum pedido aguardando");
      await expect(page.getByTestId("classroom-join-quick-card")).toHaveCount(0);
      await expect(page.getByTestId("classroom-home-share-actions")).toHaveCount(0);
      await expect(page.getByTestId("classroom-home-hero")).toContainText(
        "Identificação interna da turma:",
      );
      await expect(page.getByTestId("classroom-home-join-requests")).toHaveCount(0);
      await page.getByRole("button", { name: "Gerenciar turma" }).click();
      await page.getByRole("button", { name: "Ingresso", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Link de ingresso da turma" })).toBeVisible();
      await page
        .getByRole("checkbox", { name: "Exigir minha aprovação para alunos novos" })
        .check();
      await page.getByRole("button", { name: "Gerar link de ingresso", exact: true }).click();
      await expect(page.getByLabel("Novo link (mostrado só agora)")).toHaveValue(
        new URL(`/learn?account=1#ingresso=${token}`, page.url()).toString(),
      );
      expect(generatedRequest).toEqual({ validDays: 7, requiresApproval: true });
      await page.getByRole("button", { name: "Mostrar QR Code" }).click();
      const qr = page.getByRole("img", { name: "QR Code de ingresso da turma" });
      await expect(qr).toBeVisible();
      expect(await qr.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
      const stored = await page.evaluate(() => ({
        local: JSON.stringify({ ...localStorage }),
        session: JSON.stringify({ ...sessionStorage }),
      }));
      expect(stored.local).not.toContain(token);
      expect(stored.session).not.toContain(token);

      await page.getByRole("button", { name: "Voltar ao gerenciamento" }).click();
      await page.getByRole("button", { name: /Voltar para a turma/ }).click();
      const share = page.getByTestId("classroom-home-share-actions");
      await expect(share.getByRole("button", { name: "Copiar link" })).toBeVisible();
      await share.getByRole("button", { name: "QR Code" }).click();
      const dialog = page.getByRole("dialog", { name: "QR Code de ingresso" });
      await expect(dialog.getByRole("img", { name: "QR Code de ingresso da turma" })).toBeVisible();
      await dialog.getByRole("button", { name: /Fechar qr code de ingresso/i }).click();
      await expect(page.getByTestId("classroom-join-quick-card")).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("classroom-home-ingress")).toContainText("O link continua válido para quem já o recebeu");
      await expect(page.getByTestId("classroom-home-ingress")).not.toContainText(/gere outro|novo link/i);
      await expect(page.getByTestId("classroom-home-share-actions")).toHaveCount(0);
      await page.getByRole("button", { name: "Gerenciar turma" }).click();
      await page.getByRole("button", { name: "Ingresso", exact: true }).click();
      await expect(page.getByLabel("Novo link (mostrado só agora)")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Mostrar QR Code" })).toHaveCount(0);

      // R-22: destructive link operations need an accessible dialog, never window.confirm.
      await page.getByRole("button", { name: "Gerar novo link (desativa o atual)" }).click();
      const replaceDialog = page.getByRole("dialog", { name: "Substituir link de ingresso?" });
      await expect(replaceDialog).toContainText("revoga imediatamente");
      await replaceDialog.getByRole("button", { name: "Cancelar" }).click();
      await expect(replaceDialog).toHaveCount(0);

      await page.locator(".settings-join-options:not([open]) summary").count().then(async count => { if (count) await page.locator(".settings-join-options summary").click(); });
      await page.getByRole("button", { name: "Revogar link" }).click();
      const revokeDialog = page.getByRole("dialog", { name: "Revogar link de ingresso?" });
      await expect(revokeDialog).toContainText("Matrículas existentes");
      await revokeDialog.getByRole("button", { name: "Cancelar" }).click();
      await expect(revokeDialog).toHaveCount(0);
    });
  });

  test("classroom layout scales through desktop and ultrawide without wasting width", async ({ browser }) => {
    test.setTimeout(65_000);
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    try {
      await loginAndOpenClassroom(page, fixture.classroom.name);
      for (const width of [1366, 1920, 2560, 3440]) {
        await page.setViewportSize({ width, height: 900 });
        await assertClassroomGutter(page, `desktop ${width}px`);
        const metrics = await page.evaluate(() => {
          const workspace = document.querySelector<HTMLElement>(".classroom-workspace")!;
          const rect = workspace.getBoundingClientRect();
          return {
            width: rect.width,
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            outerGutter: Math.abs(rect.left - (window.innerWidth - rect.right)),
          };
        });
        expect(metrics.overflow, `overflow desktop em ${width}px`).toBeLessThanOrEqual(1);
        expect(metrics.outerGutter, `centralização desktop em ${width}px`).toBeLessThanOrEqual(1.5);
        if (width >= 2560) expect(metrics.width).toBeGreaterThan(2300);
        if (width === 3440) expect(metrics.width).toBeLessThanOrEqual(2880);
      }
    } finally {
      await context.close();
    }
  });

  test.describe("Aviso de Jornada publicada, mas invisível (R-03)", () => {
    test.use({ serviceWorkers: "block" });

    test("Home e aba Jornadas avisam e exigem confirmação antes de liberar", async ({ page }) => {
      await page.route(/\/api\/journeys\?classroomId=/, (route) => route.fulfill({
        status: 200,
        json: [{
          id: "fixture-published-journey", classroomId: fixture.classroom.id,
          title: "Jornada publicada", description: null, status: "PUBLISHED",
          stages: [], copyProtected: false, offlineAllowed: false,
          createdAt: "2026-11-23T12:00:00Z", updatedAt: "2026-11-23T12:00:00Z",
          releasedChapterCount: null,
        }],
      }));

      await loginAndOpenClassroom(page, fixture.classroom.name);
      const notice = page.getByTestId("classroom-study-visibility-warning");
      await expect(notice).toBeVisible();
      await expect(notice).toContainText("1 Jornada publicada");
      await page.getByRole("tab", { name: "Jornadas" }).click();
      await expect(notice).toBeVisible();

      await notice.getByRole("button", { name: "Liberar para alunos" }).click();
      const confirmation = page.getByRole("dialog", { name: "Disponibilizar Jornadas?" });
      await expect(confirmation).toContainText("toda a turma");
      await confirmation.getByRole("button", { name: "Cancelar" }).click();
      await expect(notice).toBeVisible();

      await notice.getByRole("button", { name: "Liberar para alunos" }).click();
      await confirmation.getByRole("button", { name: "Liberar Jornadas" }).click();
      await expect(notice).toHaveCount(0);
      const current = await api.get("/api/classrooms?includeInactive=true");
      await expectOk(current, "Consultar liberação de estudos");
      const currentClassroom = (await current.json() as Array<{
        id: string; code: string | null; studentStudyAccessEnabled: boolean;
      }>).find((item) => item.id === fixture.classroom.id);
      expect(currentClassroom?.studentStudyAccessEnabled).toBe(true);

      const rollback = await api.put(`/api/classrooms/${fixture.classroom.id}`, {
        headers: csrfHeaders,
        data: {
          name: fixture.classroom.name,
          code: currentClassroom?.code ?? "",
          active: true,
          studentStudyAccessEnabled: false,
        },
      });
      await expectOk(rollback, "Restaurar flag de estudos do fixture");
    });
  });

  test("H02/H03: preparação da Arena, turma vazia e menu ancorado", async ({ page }) => {
    test.setTimeout(65_000);
    const response = await api.post("/api/classrooms", { headers: csrfHeaders, data: { name: "QA Arena vazia " + Date.now(), code: null } });
    await expectOk(response, "Criar turma vazia");
    const empty = (await response.json()) as ClassroomView;
    try {
      await loginAndOpenClassroom(page, empty.name);
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const trigger = page.getByRole("button", { name: "Abrir menu do professor" });
        await trigger.click();
        const menu = page.getByRole("menu");
        await expect(menu.getByRole("menuitem", { name: "Configurações" })).toBeVisible();
        const anchor = (await trigger.boundingBox())!;
        const panel = (await menu.boundingBox())!;
        expect(Math.abs(panel.x + panel.width - anchor.x - anchor.width)).toBeLessThanOrEqual(2);
        expect(panel.y).toBeGreaterThanOrEqual(anchor.y + anchor.height);
        expect(panel.x).toBeGreaterThanOrEqual(0);
        expect(panel.x + panel.width).toBeLessThanOrEqual(width + 1);
        // A menu can be geometrically visible but painted underneath another card.
        for (const item of await menu.getByRole("menuitem").all()) {
          expect(await item.evaluate(el => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }), `menu must receive pointer at ${width}px`).toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
        await expect(trigger).toBeFocused();
      }
      await page.getByTestId("classroom-bottom-nav-arena").click();
      await expect(page.getByRole("heading", { name: "Abrir nova sessão" })).toBeVisible();
      await expect(page.getByLabel("Título da sessão")).toBeVisible();
      await expect(page.getByLabel("Fonte dos desafios")).toBeVisible();
      await expect(page.getByText("Nenhum aluno ativo nesta turma")).toBeVisible();
      await expect(page.getByRole("button", { name: "Iniciar sessão" })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Marcar todos" })).toHaveCount(0);
      await expect(page.getByText("Todos pensam")).toBeHidden();
      await page.getByText("Como funciona a Arena", { exact: true }).click();
      await expect(page.getByText("Todos pensam")).toBeVisible();
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const geometry = await page.evaluate(() => ({
          excess: document.documentElement.scrollWidth - innerWidth,
          offenders: Array.from(document.querySelectorAll("body *")).filter(el => {
            const r = el.getBoundingClientRect();
            return r.right > innerWidth + 1 || (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 5);
          }).slice(0, 25).map(el => ({ tag: el.tagName, class: String(el.className).slice(0,100), right: el.getBoundingClientRect().right, scroll: el.scrollWidth, client: el.clientWidth })),
        }));
        expect(geometry.excess, JSON.stringify({width,...geometry})).toBeLessThanOrEqual(1);
      }
      await page.getByRole("button", { name: "Gerenciar alunos", exact: true }).click();
      await expect(page.locator("#classroom-settings-students")).toBeVisible();
    } finally {
      await expectOk(await api.delete("/api/classrooms/" + empty.id, { headers: csrfHeaders, data: { confirmationName: empty.name } }), "Remover turma sintética");
    }
  });

  test("H02: presença continua controlando a habilitação de iniciar sessão", async ({ page }) => {
    await loginAndOpenClassroom(page, fixture.classroom.name);
    await page.getByTestId("classroom-bottom-nav-arena").click();
    const start = page.getByRole("button", { name: "Iniciar sessão", exact: true });
    await expect(start).toBeEnabled();
    await expect(page.getByText("2/2 presentes")).toBeVisible();
    await page.getByRole("button", { name: "Limpar", exact: true }).click();
    await expect(start).toBeDisabled();
    await expect(page.getByText("Marque ao menos um aluno presente para iniciar a sessão.")).toBeVisible();
    await page.getByRole("checkbox", { name: /Aluno Responsivo 1/ }).check();
    await expect(page.getByText("1/2 presentes")).toBeVisible();
    await expect(start).toBeEnabled();
    await page.getByRole("button", { name: "Marcar todos" }).click();
    await expect(page.getByText("2/2 presentes")).toBeVisible();
    await expect(start).toBeEnabled();
  });

  test("H06: símbolo decorativo ampliado respeita tema e seção independente", async ({ page }) => {
    await loginAndOpenClassroom(page, fixture.classroom.name);
    const hero = page.getByTestId("classroom-home-hero");
    const glyph = page.getByTestId("classroom-home-glyph");
    await expect(glyph.locator("svg")).toHaveAttribute("data-classroom-symbol", "code");
    await expect(glyph).toHaveAttribute("aria-hidden", "true");
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"]) {
        await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
        const appearance = await hero.evaluate(el => {
          const h = getComputedStyle(el);
          const glyph = el.querySelector('[data-testid="classroom-home-glyph"]')!;
          const g = getComputedStyle(glyph);
          const card = el.getBoundingClientRect();
          const rect = glyph.getBoundingClientRect();
          const svg = glyph.querySelector("svg")!.getBoundingClientRect();
          return { border: h.borderLeftWidth, gradient: h.backgroundImage, stripe: getComputedStyle(el, "::before").content, opacity: Number(g.opacity), width: rect.width, height: rect.height, svgWidth: svg.width, position: g.position, tile: g.backgroundColor, pointer: g.pointerEvents, color: g.color, leftInset: rect.left - card.left, rightInset: card.right - rect.right, fontSize: parseFloat(g.fontSize), topInset: rect.top - card.top, bottomInset: card.bottom - rect.bottom };
        });
        expect(appearance.border).toBe("0px");
        expect(appearance.gradient).toBe("none");
        expect(appearance.stripe).toBe("none");
        expect(appearance.opacity).toBeCloseTo(.07, 2);
        expect(appearance.position).toBe("absolute");
        expect(appearance.tile).toBe("rgba(0, 0, 0, 0)");
        expect(appearance.width).toBeGreaterThanOrEqual(width <= 640 ? 72 : 88);
        expect(appearance.width).toBeLessThanOrEqual(112);
        expect(appearance.height).toBe(appearance.width);
        expect(appearance.svgWidth).toBeCloseTo(appearance.width, 1);
        expect(appearance.leftInset).toBeGreaterThanOrEqual(0);
        expect(appearance.rightInset).toBeGreaterThanOrEqual(0);
        expect(appearance.topInset).toBeGreaterThanOrEqual(0);
        expect(appearance.fontSize).toBeCloseTo(appearance.width, 1);
        expect(appearance.bottomInset).toBeGreaterThanOrEqual(-1);
        expect(appearance.pointer).toBe("none");
        expect(appearance.color).toBe(theme === "light" ? "rgb(15, 118, 110)" : "rgb(45, 212, 191)");
        await expectInsideViewport(page, "classroom-home-hero", width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        await expect(hero.getByRole("button", { name: "Gerenciar turma" })).toHaveCount(0);
        if (width < 1200) await expect(page.getByTestId("classroom-management-footer").getByRole("button", { name: "Gerenciar turma" })).toBeVisible();
        else await expect(page.getByTestId("classroom-nav-manage")).toBeVisible();
      }
    }
  });

  test("reloads the idle Home through all target breakpoints and themes without overflow or collisions", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(60_000);
    for (const theme of ["dark", "light"] as const) {
      const context = await browser.newContext({ viewport: viewports[0] });
      await context.addInitScript((preference) => {
        window.localStorage.setItem("arena-dev-theme", preference);
      }, theme);
      const page = await context.newPage();

      try {
        await loginAndOpenClassroom(page, fixture.classroom.name);

        for (const viewport of viewports) {
          await page.setViewportSize(viewport);
          await reopenClassroomAfterReload(page, fixture.classroom.name);
          const status = page.getByText("Sem sessão ativa", { exact: true });
          if (viewport.width <= 640) await expect(status).toBeHidden();
          else await expect(status).toBeVisible();
          await expect(page.getByRole("button", { name: /Abrir Arena/ })).toBeVisible();
          await assertHomeLayout(page, viewport);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

          const shot = await page.screenshot();
          await testInfo.attach(`home-${theme}-${viewport.width}x${viewport.height}`, {
            body: shot,
            contentType: "image/png",
          });
        }
      } finally {
        await context.close();
      }
    }
  });

  test("active-session state survives reload at desktop and mobile widths", async ({ browser }) => {
    const response = await api.post("/api/sessions", {
      data: {
        classroomId: fixture.classroom.id,
        title: "Sessão da Arena · Validação responsiva",
        presentStudentIds: fixture.studentIds,
      },
      headers: csrfHeaders,
    });
    await expectOk(response, "Criação da sessão responsiva");
    activeSession = (await response.json()) as SessionView;

    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await context.addInitScript(() => {
      window.localStorage.setItem("arena-dev-theme", "dark");
    });
    const page = await context.newPage();

    try {
      await loginAndOpenClassroom(page, fixture.classroom.name);
      for (const viewport of [
        { width: 1366, height: 768 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await reopenClassroomAfterReload(page, fixture.classroom.name);
        const status = page.getByText("SESSÃO EM ANDAMENTO", { exact: true });
        if (viewport.width <= 640) await expect(status).toBeHidden();
        else await expect(status).toBeVisible();
        await expect(page.getByRole("button", { name: /Retomar sessão/ })).toBeVisible();
        await assertHomeLayout(page, viewport);
      }

      await page.setViewportSize({ width: 1366, height: 768 });
      await reopenClassroomAfterReload(page, fixture.classroom.name);
      await page.getByRole("button", { name: /Retomar sessão/ }).click();
      await expect(page.locator("aside.arena-cockpit-nav")).toBeVisible();
      await page.getByRole("button", { name: /^Abrir (?:Sincronizando )?Timer(?:$|:| indisponível)/ }).click();
      const timerDialog = page.getByRole("dialog", { name: "Timer" });
      await expect(timerDialog).toBeVisible();
      await expect(timerDialog.getByText("Configuração do timer", { exact: true })).toHaveCount(0);
      await expect(timerDialog.getByText("NOVO TEMPORIZADOR", { exact: true })).toHaveCount(0);
      await expect(timerDialog.getByText("Tempo da atividade", { exact: true })).toBeVisible();
      await expect(timerDialog.getByText("Conteúdo", { exact: true })).toBeVisible();
      await expect(timerDialog.getByText("Exibição", { exact: true })).toBeVisible();
      await expect(timerDialog.getByText("Alertas locais", { exact: true })).toBeVisible();
      await expect(timerDialog.getByText("Ações", { exact: true })).toHaveCount(0);
      await expect(timerDialog.getByText("Configurar", { exact: true })).toHaveCount(0);
      await expect(timerDialog.locator(".timer-config-card")).toHaveCount(1);

      for (const viewport of [
        { width: 1366, height: 768 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        const overflow = await timerDialog.evaluate((element) => element.scrollWidth - element.clientWidth);
        expect(overflow, `Timer sem overflow em ${viewport.width}px`).toBeLessThanOrEqual(1);

        const drawerContent = timerDialog.getByTestId("arena-tool-drawer-content");
        await expect(drawerContent).toHaveCSS("overflow-y", "scroll");
        await expect(drawerContent).toHaveCSS("scrollbar-width", "none");

        const segments = timerDialog.locator(".timer-duration-segment");
        await expect(segments).toHaveCount(3);
        const boxes = await Promise.all([0, 1, 2].map((index) => segments.nth(index).boundingBox()));
        for (const box of boxes) {
          expect(box).not.toBeNull();
          if (box) expect(box.width).toBeGreaterThan(80);
        }

        const presetRail = timerDialog.locator(".timer-preset-chips");
        const presetOverflow = await presetRail.evaluate((element) => element.scrollWidth - element.clientWidth);
        expect(presetOverflow, `Presets sem scroll horizontal em ${viewport.width}px`).toBeLessThanOrEqual(1);

        const presets = presetRail.locator("button");
        await expect(presets).toHaveCount(8);
        // One layout read for all chips: separate boundingBox() calls can land on
        // different frames while the drawer is still settling.
        const presetTops = await presetRail.evaluate((element) => (
          Array.from(element.querySelectorAll("button"), (button) => button.getBoundingClientRect().top)
        ));
        expect(presetTops).toHaveLength(8);
        for (const top of presetTops) {
          expect(Math.abs(top - presetTops[0])).toBeLessThanOrEqual(5);
        }

        const startButton = timerDialog.getByRole("button", { name: "Iniciar agora" });
        await startButton.scrollIntoViewIfNeeded();
        await expect(startButton).toBeInViewport();
        await drawerContent.focus();
        await page.keyboard.press("Home");
        await page.keyboard.press("End");
        await expect(startButton).toBeInViewport();
      }
    } finally {
      await context.close();
    }
  });

  // MOB07 — < 1024px: abas superiores com 5 destinos, sem rolagem horizontal.
  test("MOB: mobile profile overlays and flat classroom surface", async ({ page }, testInfo) => {
    await page.setViewportSize({width:390,height:844});
    await loginAndOpenClassroom(page, fixture.classroom.name);
    const trigger = page.getByRole("button",{name:"Abrir menu do professor"});
    for (const width of [320,390,430,768,1440]) {
      await page.setViewportSize({width,height:844});
      for (const theme of ["light","dark"]) {
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        await trigger.click();
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();
        for (const item of await menu.getByRole("menuitem").all()) {
          expect(await item.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}), `${width} ${theme} overlay`).toBe(true);
        }
        if(width===390) await page.screenshot({path:testInfo.outputPath(`mobile-menu-${theme}.png`),scale:"css"});
        await page.keyboard.press("Escape");
        await expect(trigger).toBeFocused();
        await expect(menu).toHaveCount(0);
        if(width<=430) {
          const geometry=await page.getByTestId("classroom-home-hero").evaluate(el=>{
            const workspace=el.closest(".classroom-workspace")!;
            const hero=getComputedStyle(el), outer=getComputedStyle(workspace);
            return {border:hero.borderTopWidth,outerBorder:outer.borderTopWidth,padding:hero.paddingLeft,inset:el.getBoundingClientRect().left,overflow:document.documentElement.scrollWidth-innerWidth};
          });
          expect(geometry).toEqual({border:"0px",outerBorder:"0px",padding:"0px",inset:16,overflow:0});
        }
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:testInfo.outputPath("mobile-home.png"),scale:"css"});
    await trigger.click();
    await page.getByRole("menuitem",{name:"Configurações"}).click();
    await expect(page.getByRole("heading",{name:"Professor e sistema"})).toBeVisible();
  });

  test("mobile: top nav shows four destinations without horizontal scroll", async ({ browser, browserName }, testInfo) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    try {
      await loginAndOpenClassroom(page, fixture.classroom.name);
      const nav = page.getByRole("navigation", { name: "Navegação da turma" });
      for (const width of [320, 375, 390, 430, 768, 1023]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(nav.locator(".classroom-section-tab").filter({ hasText: "Ranking" })).toBeHidden();
        await expect(nav.locator(".classroom-section-tab").filter({ hasText: "Histórico" })).toBeHidden();
        await expect(nav.getByTestId("classroom-bottom-nav-arena")).toBeVisible();
        await expect(page.locator('.topbar-brand svg[aria-label="Ramuvi Teach"]')).toBeVisible();
        for (const tabName of ["Início", "Atividades", "Jornadas"]) {
          await nav.getByRole("tab", { name: new RegExp(tabName) }).click();
          await expect(nav.getByRole("tab", { name: new RegExp(tabName) })).toHaveAttribute("aria-selected", "true");
          const state = await page.evaluate(() => {
            const navEl = document.querySelector<HTMLElement>(".classroom-section-nav")!;
            const strip = navEl.querySelector<HTMLElement>(".classroom-section-tabs")!;
            const items = Array.from(navEl.querySelectorAll<HTMLElement>(".classroom-section-tab, .classroom-section-arena"))
              .filter((item) => getComputedStyle(item).display !== "none");
            const header = document.querySelector<HTMLElement>(".contextual-topbar")!;
            const profile = header.querySelector<HTMLElement>(".topbar-profile")!;
            window.scrollTo(0, 0);
            const navBounds = navEl.getBoundingClientRect();
            const workspace = document.querySelector<HTMLElement>(".classroom-workspace")!;
            const firstContent = Array.from(workspace.children).find((child) => !child.classList.contains("classroom-section-nav"))!;
            const contentTop = firstContent.getBoundingClientRect().top;
            const result = {
              position: getComputedStyle(navEl).position,
              navTop: navBounds.top,
              navBottom: navBounds.bottom,
              headerBottom: header.getBoundingClientRect().bottom,
              contentTop,
              stripOverflow: strip.scrollWidth - strip.clientWidth,
              navOverflow: navEl.scrollWidth - navEl.clientWidth,
              labels: items.map((item) => item.querySelector("strong")!.textContent),
              items: items.map((item) => {
                const box = item.getBoundingClientRect();
                const label = item.querySelector<HTMLElement>("strong")!;
                return { left: box.left, right: box.right, width: box.width, height: box.height, clipped: label.scrollWidth > label.clientWidth + 1 };
              }),
              profileGap: header.getBoundingClientRect().right - profile.getBoundingClientRect().right,
              pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
            };
            window.scrollTo(0, 0);
            return result;
          });
          expect(state.position).toBe("relative");
          expect(state.navTop, `nav abaixo do cabeçalho em ${width}px`).toBeGreaterThanOrEqual(state.headerBottom - 1);
          expect(state.navBottom, `nav antes do conteúdo em ${width}px`).toBeLessThanOrEqual(state.contentTop + 1);
          expect(state.labels).toEqual(["Início", "Jornadas", "Atividades", "Arena"]);
          expect(state.stripOverflow, `sem rolagem horizontal em ${width}px`).toBeLessThanOrEqual(1);
          expect(state.navOverflow).toBeLessThanOrEqual(1);
          for (const item of state.items) {
            expect(item.width, `alvo >= 44px em ${width}px`).toBeGreaterThanOrEqual(44);
            expect(item.height).toBeGreaterThanOrEqual(44);
            expect(item.left).toBeGreaterThanOrEqual(-1);
            expect(item.right).toBeLessThanOrEqual(width + 1);
            expect(item.clipped, `rótulo cortado em ${width}px`).toBe(false);
          }

          expect(state.profileGap, `profile inset at ${width}px`).toBeGreaterThanOrEqual(-1);
          expect(state.profileGap, `profile inset at ${width}px / ${tabName}`).toBeLessThanOrEqual(18);
          expect(state.pageOverflow).toBeLessThanOrEqual(1);
          await assertClassroomGutter(page, `${tabName} ${width}px`);
        }
        await testInfo.attach(`mobile-classroom-${width}`, { body: await page.screenshot(), contentType: "image/png" });
      }

      // Foco segue a ordem visual e chega à ação Arena (WebKit não foca botões com Tab por padrão).
      await page.setViewportSize({ width: 320, height: 700 });
      await nav.getByRole("tab", { name: /Início/ }).click();
      if (browserName !== "webkit") {
        await nav.getByRole("tab", { name: /Início/ }).focus();
        // Roving tabindex: arrow keys move within the tablist; Tab exits it.
        await page.keyboard.press("ArrowRight");
        await expect(nav.getByRole("tab", {name:"Jornadas",exact:true})).toBeFocused();
        await expect(nav.getByRole("tab", {name:"Início",exact:true})).toHaveAttribute("aria-selected","true");
        await page.keyboard.press("ArrowLeft");
        await expect(nav.getByRole("tab", {name:"Início",exact:true})).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(nav.getByTestId("classroom-bottom-nav-arena")).toBeFocused();
      }

      // Ranking via Início; destino pai marcado e retorno fácil.
      await nav.getByRole("tab", { name: /Início/ }).click();
      await page.getByTestId("classroom-context").getByRole("button", { name: /Ranking da turma/ }).click();
      await expect(page).toHaveURL(/aba=ranking/);
      await expect(nav.getByRole("tab", { name: /Início/ })).toHaveClass(/parent-active/);
      await expect(nav.getByRole("tab", { name: "Início (Ranking aberto)" })).toBeVisible();
      await page.getByRole("button", { name: "Voltar para Início" }).click();
      await expect(nav.getByRole("tab", { name: /Início/ })).toHaveAttribute("aria-selected", "true");

      // Histórico via Início; deep link + reload preservam o pai.
      await nav.getByRole("tab", { name: /Início/ }).click();
      await page.getByRole("button", {name:"Gerenciar turma",exact:true}).first().click();
      await page.getByRole("navigation",{name:"Seções das configurações da turma"}).getByRole("button",{name:"Histórico",exact:true}).click();
      await expect(page).toHaveURL(/aba=historico/);
      await page.reload();
      await expect(page.getByRole("heading", { name: "Histórico", exact:true })).toBeVisible();
      await expect(nav).toHaveCount(0);
      await page.goBack();
      await expect(page.getByRole("navigation",{name:"Seções das configurações da turma"})).toBeVisible();
      await page.getByRole("button",{name:/Voltar para a turma/}).click();
      await expect(nav.getByRole("tab", { name: /Início/ })).toHaveAttribute("aria-selected", "true");

      // Arena abre a view existente, sem iniciar sessão.
      await nav.getByTestId("classroom-bottom-nav-arena").click();
      await expect(page).toHaveURL(/tela=arena/);
      await expect(page.locator(".classroom-section-nav")).toHaveCount(0);
      await page.goBack();
      await expect(nav).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("desktop >= 1024px keeps four destinations and contextual routes", async ({ page }) => {
    await loginAndOpenClassroom(page, fixture.classroom.name);
    const nav = page.getByRole("navigation", { name: "Navegação da turma" });
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(nav.getByRole("tab")).toHaveText([/Início/, /Jornadas/, /Atividades/]);
      await expect(nav.getByTestId("classroom-bottom-nav-arena")).toBeVisible();
      expect(await nav.evaluate((element) => getComputedStyle(element).position)).not.toBe("fixed");
      await nav.getByRole("tab", { name: /Início/ }).click();
      await page.getByTestId("classroom-context").getByRole("button", { name: /Ranking da turma/ }).click();
      await expect(page).toHaveURL(/aba=ranking/);
      await expect(nav.getByRole("tab", { name: /Início/ })).toHaveAttribute("aria-selected", "true");
      await page.getByRole("button", { name: "Voltar para Início" }).click();
      await nav.getByRole("tab", { name: /Início/ }).click();
      await page.getByRole("button", {name:"Gerenciar turma",exact:true}).first().click();
      await page.getByRole("navigation",{name:"Seções das configurações da turma"}).getByRole("button",{name:"Histórico",exact:true}).click();
      await expect(page.getByRole("heading", { name: "Histórico", exact:true })).toBeVisible();
      await expect(nav).toHaveCount(0);
      await page.getByRole("button", { name: "Voltar ao gerenciamento" }).click();
      await page.getByRole("button", { name: /Voltar para a turma/ }).click();
    }
  });
});
