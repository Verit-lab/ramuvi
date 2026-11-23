import { expect, request, test, type APIRequestContext, type APIResponse, type Page, type Route } from "./fixtures";

/**
 * R-07 / R-26: the teacher decides join requests in Gerenciar turma or on the Alunos tab.
 * Home contains only a compact status and pending-count summary. Teacher login and the classroom are real; the ADR-0074
 * join endpoints are mocked (their security is covered by ClassroomJoinLinkHttpIT), so the
 * test checks what the UI sends: the decision body and the CSRF header.
 */
const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

type Pending = {
  requestId: string; reason: "APPROVAL_REQUIRED" | "POSSIBLE_DUPLICATE" | "EMAIL_REVIEW";
  displayName: string; verifiedEmail: string | null; createdAt: string;
  accountAlreadyLinked: boolean; emailMatchStudentId: string | null;
};
type Decision = { requestId: string; action: "approve" | "reject"; body: unknown; csrf: string | undefined };

async function expectOk(response: APIResponse, operation: string) {
  if (!response.ok()) throw new Error(`${operation} falhou (${response.status()}): ${await response.text()}`);
}

async function teacherApi() {
  const api = await request.newContext({ baseURL: apiBaseUrl });
  const csrf = await api.get("/api/auth/csrf");
  await expectOk(csrf, "CSRF");
  const headers = { "X-XSRF-TOKEN": ((await csrf.json()) as { token: string }).token };
  await expectOk(await api.post("/api/auth/login", { data: { username: teacherUsername, password: teacherPassword }, headers }), "Login");
  return { api, headers };
}

async function mockJoinEndpoints(page: Page, queue: { requests: Pending[]; failNextList?: boolean }, candidates: unknown[]) {
  const decisions: Decision[] = [];
  let listCalls = 0;
  await page.route("**/api/student-account-invitations/capabilities", route => route.fulfill({
    status: 200, json: { classroomJoinLinksEnabled: true, autoEmailLinkEnabled: false },
  }));
  await page.route(/\/api\/classrooms\/[^/]+\/join-link$/, route => route.fulfill({ status: 200, json: {
    active: false, createdAt: null, expiresAt: null, expired: false, requiresApproval: false,
    acceptedCount: 0, lastAcceptedAt: null, pendingRequests: queue.requests.length,
  } }));
  await page.route(/\/api\/classrooms\/[^/]+\/join-requests$/, route => {
    listCalls++;
    if (queue.failNextList) {
      queue.failNextList = false;
      return route.fulfill({ status: 429, json: { message: "Muitas consultas. Tente novamente em instantes." } });
    }
    return route.fulfill({ status: 200, json: { requests: queue.requests, candidates } });
  });
  await page.route(/\/api\/classrooms\/[^/]+\/join-requests\/[^/]+\/(approve|reject)$/, (route: Route) => {
    const url = new URL(route.request().url());
    const [, requestId, action] = url.pathname.match(/join-requests\/([^/]+)\/(approve|reject)$/)!;
    expect(route.request().method()).toBe("POST");
    decisions.push({ requestId, action: action as Decision["action"], body: route.request().postDataJSON(),
      csrf: route.request().headers()["x-xsrf-token"] });
    queue.requests = queue.requests.filter(item => item.requestId !== requestId);
    return route.fulfill({ status: 204, body: "" });
  });
  return { decisions, listCalls: () => listCalls };
}

async function openClassroom(page: Page, classroomName: string) {
  const csrf = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
  await expectOk(csrf, "CSRF do navegador");
  const { token } = (await csrf.json()) as { token: string };
  await expectOk(await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
    headers: { "X-XSRF-TOKEN": token }, data: { username: teacherUsername, password: teacherPassword },
  }), "Login do navegador");
  await page.goto("/teach");
  const card = page.locator("article.overview-class-card").filter({ hasText: classroomName });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.click();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
}

test.describe.serial("R-07 pedidos de ingresso em Gerenciar turma e Alunos", () => {
  test.use({ serviceWorkers: "block" });
  let api: APIRequestContext;
  let headers: Record<string, string>;
  let classroom: { id: string; name: string };
  let studentId: string;

  test.beforeAll(async () => {
    ({ api, headers } = await teacherApi());
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const created = await api.post("/api/classrooms", { data: { name: `Pedidos inline ${suffix}`, code: `PI-${suffix.slice(-6)}` }, headers });
    await expectOk(created, "Turma");
    classroom = (await created.json()) as typeof classroom;
    const student = await api.post("/api/students", { data: { registration: `PI-${suffix}`, name: "Ana Fictícia", nickname: "Ana" }, headers });
    await expectOk(student, "Aluno");
    studentId = ((await student.json()) as { id: string }).id;
    await expectOk(await api.post(`/api/classrooms/${classroom.id}/students/${studentId}`, { headers }), "Matrícula");
  });

  test.afterAll(async () => {
    await api.delete(`/api/classrooms/${classroom.id}`, { data: { confirmationName: classroom.name }, headers });
    await api.dispose();
  });

  test("Gerenciar turma: aprovar como novo, vincular por e-mail e recusar, sem inferir por nome", async ({ page }) => {
    const candidates = [{ studentId, name: "Ana Fictícia", registration: "PI-1", preferredName: null, hasEmail: true }];
    const queue = { requests: [
      // Same name as the enrolled student but no e-mail match: must default to a NEW record.
      { requestId: "r-name", reason: "POSSIBLE_DUPLICATE", displayName: "Ana Fictícia", verifiedEmail: "ana.nova@example.test",
        createdAt: "2026-11-23T10:00:00Z", accountAlreadyLinked: false, emailMatchStudentId: null },
      { requestId: "r-mail", reason: "EMAIL_REVIEW", displayName: "Ana (Google)", verifiedEmail: "ana@example.test",
        createdAt: "2026-11-23T10:01:00Z", accountAlreadyLinked: false, emailMatchStudentId: studentId },
      { requestId: "r-visitor", reason: "APPROVAL_REQUIRED", displayName: "Visitante", verifiedEmail: null,
        createdAt: "2026-11-23T10:02:00Z", accountAlreadyLinked: false, emailMatchStudentId: null },
    ] as Pending[] };
    const mocked = await mockJoinEndpoints(page, queue, candidates);
    await openClassroom(page, classroom.name);
    const summary = page.getByTestId("classroom-join-quick-card");
    await expect(summary.getByText("3 pedidos pendentes")).toBeVisible();
    await expect(page.getByTestId("classroom-home-join-requests")).toHaveCount(0);
    await summary.getByRole("button", { name: "Gerenciar ingresso" }).click();

    const home = page.getByTestId("classroom-join-requests-manage");
    await expect(home.getByRole("heading", { name: "Pedidos de ingresso (3)" })).toBeVisible();
    const items = home.getByTestId("join-request-item");
    await expect(items).toHaveCount(3);

    const sameName = items.filter({ hasText: "ana.nova@example.test" });
    await expect(sameName.getByRole("combobox", { name: "Vincular a" })).toHaveValue("");
    const byMail = items.filter({ hasText: "ana@example.test" });
    await expect(byMail.getByRole("combobox", { name: "Vincular a" })).toHaveValue(studentId);

    await byMail.getByRole("button", { name: "Vincular ao cadastro: Ana (Google)" }).click();
    await expect(items).toHaveCount(2);
    await sameName.getByRole("button", { name: "Aprovar como novo: Ana Fictícia" }).click();
    await expect(items).toHaveCount(1);

    const visitor = items.filter({ hasText: "Visitante" });
    await visitor.getByRole("button", { name: "Recusar: Visitante" }).click();
    expect(mocked.decisions.filter(item => item.action === "reject")).toHaveLength(0); // confirmation first
    await visitor.getByRole("button", { name: "Confirmar recusa: Visitante" }).click();
    await expect(home.getByText("Nenhum pedido aguardando.")).toBeVisible();

    expect(mocked.decisions.map(({ requestId, action, body }) => ({ requestId, action, body }))).toEqual([
      { requestId: "r-mail", action: "approve", body: { mode: "LINK_EXISTING", studentId } },
      { requestId: "r-name", action: "approve", body: { mode: "CREATE_NEW" } },
      { requestId: "r-visitor", action: "reject", body: {} },
    ]);
    for (const decision of mocked.decisions) expect(decision.csrf).toBeTruthy();
    await expect(page.getByRole("heading", { name: "Link de ingresso da turma" })).toBeVisible();
  });

  test("Alunos: erro com nova tentativa, vínculo escolhido pelo professor e estado vazio", async ({ page }) => {
    const candidates = [{ studentId, name: "Ana Fictícia", registration: "PI-1", preferredName: null, hasEmail: false }];
    const queue = { failNextList: false, requests: [
      { requestId: "r-1", reason: "POSSIBLE_DUPLICATE", displayName: "Daniel Novo", verifiedEmail: "daniel@example.test",
        createdAt: "2026-11-23T10:00:00Z", accountAlreadyLinked: false, emailMatchStudentId: null },
    ] as Pending[] };
    const mocked = await mockJoinEndpoints(page, queue, candidates);
    await openClassroom(page, classroom.name);
    // Home only queries status; the pending queue belongs to the Alunos tab.
    await expect(page.getByTestId("classroom-join-quick-card").getByText("1 pedido pendente")).toBeVisible();
    queue.failNextList = true;
    await page.locator(".classroom-section-tab").filter({ hasText: "Alunos" }).click();

    const tab = page.getByTestId("classroom-students-join-requests");
    await expect(tab.getByRole("alert")).toHaveText("Muitas consultas. Tente novamente em instantes.");
    await tab.getByRole("button", { name: "Atualizar pedidos" }).click();
    await expect(tab.getByRole("heading", { name: "Pedidos aguardando (1)" })).toBeVisible();

    const item = tab.getByTestId("join-request-item");
    await item.getByRole("combobox", { name: "Vincular a" }).selectOption(studentId);
    await item.getByRole("button", { name: "Vincular ao cadastro: Daniel Novo" }).click();
    await expect(tab.getByText("Nenhum pedido aguardando.")).toBeVisible();
    expect(mocked.decisions).toEqual([
      expect.objectContaining({ requestId: "r-1", action: "approve", body: { mode: "LINK_EXISTING", studentId } }),
    ]);
    expect(mocked.decisions[0].csrf).toBeTruthy();
    // Keyboard: the refresh control is reachable and operable.
    await tab.getByRole("button", { name: "Atualizar pedidos" }).focus();
    const before = mocked.listCalls();
    await page.keyboard.press("Enter");
    await expect.poll(() => mocked.listCalls()).toBe(before + 1);
  });
  test("R-21: Central da Turma mantém ingresso junto da aula, sem overflow de 320 a 1920 px", async ({ page }) => {
    const queue = { requests: [] as Pending[] };
    await mockJoinEndpoints(page, queue, []);
    await openClassroom(page, classroom.name);

    const operations = page.getByTestId("classroom-home-operations");
    // The default CI/legacy profile keeps the v0.12.2 hub OFF; the ON layout is
    // exercised in the isolated hub-enabled profile instead of asserting it exists while disabled.
    test.skip((await operations.count()) === 0,
      "Central da Turma desabilitada neste perfil; homologar R-21 com APP_CLASSROOM_HUB_ENABLED=true");
    await expect(operations).toBeVisible();
    for (const width of [320, 390, 430, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 850 });
      await expect(page.getByTestId("classroom-join-quick-card")).toBeVisible();
      const layout = await operations.evaluate((element) => {
        const [classes, join] = Array.from(element.children);
        const a = classes.getBoundingClientRect();
        const b = join.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          sameRow: Math.abs(a.top - b.top) < 5,
          gapHorizontal: b.left - a.right,
          gapVertical: b.top - a.bottom,
        };
      });
      expect(layout.overflow, `overflow horizontal no modo hub em ${width}px`).toBeLessThanOrEqual(1);
      if (width >= 1180) {
        expect(layout.sameRow, `cards lado a lado em ${width}px`).toBe(true);
        expect(layout.gapHorizontal, `separação entre cards em ${width}px`).toBeGreaterThanOrEqual(0);
      } else {
        expect(layout.sameRow, `cards empilhados em ${width}px`).toBe(false);
        expect(layout.gapVertical, `separação vertical em ${width}px`).toBeGreaterThanOrEqual(0);
      }
    }
  });

});
