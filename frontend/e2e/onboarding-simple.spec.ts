import { expect, test, type Page } from "@playwright/test";

/**
 * ADR-0074 student UI with mocked API (backend security is covered by
 * ClassroomJoinLinkHttpIT). The token travels only in the URL fragment and POST bodies.
 */
test.use({ serviceWorkers: "block" });
const token = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const classroomName = "Turma Desenvolvimento";
const accountId = "11111111-1111-4111-8111-111111111111";
const studentId = "22222222-2222-4222-8222-222222222222";

async function mockAccount(page: Page, state: { authenticated: boolean; linked: boolean }) {
  await page.route("**/api/student-account/providers", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify([{ id: "google", name: "Google", path: "/api/student-oidc/authorization/google" }]),
  }));
  await page.route("**/api/student-account/session", route => route.fulfill(
    state.authenticated ? { status: 200, contentType: "application/json",
      body: JSON.stringify({ accountId, studentId: state.linked ? studentId : null, role: "STUDENT" }) }
      : { status: 401 },
  ));
  await page.route("**/api/student-account/classrooms", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify(state.linked ? [{ enrollmentId: "e1", classroomId: "c1",
      classroomName, studentStudyAccessEnabled: false }] : []),
  }));
  await page.route("**/api/student-account/classroom-links/requests", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));
  await page.route("**/api/auth/csrf", route => route.fulfill({
    status: 200, contentType: "application/json", body: '{"token":"csrf-mock"}',
  }));
  await page.route("**/api/student-account/study/journeys", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));
}

test("link de ingresso sobrevive ao login, pede confirmação e só então ingressa", async ({ page }) => {
  const state = { authenticated: false, linked: false };
  await mockAccount(page, state);
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url()));
  let previews = 0;
  const accepted: unknown[] = [];
  await page.route("**/api/student-account/classroom-links/preview", route => {
    previews++;
    expect(route.request().postDataJSON()).toEqual({ token });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      classroomName, expiresAt: "2026-12-01T00:00:00Z", requiresApproval: false,
      alreadyMember: false, pendingRequest: false }) });
  });
  await page.route("**/api/student-account/classroom-links/accept", route => {
    accepted.push(route.request().postDataJSON());
    state.linked = true;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      status: "JOINED_NEW_STUDENT", classroomName, journeysAvailable: false }) });
  });

  await page.goto("/learn?account=1#ingresso=" + token.toLowerCase());
  await expect(page.getByRole("link", { name: "Continuar com Google" })).toBeVisible();
  // R-18: short notice before login, with no classroom name or token revealed.
  const invite = page.getByRole("status").filter({ hasText: "Você recebeu um convite" });
  await expect(invite).toHaveText("Você recebeu um convite. Entre com sua conta para continuar.");
  await expect(page.getByText(classroomName)).toHaveCount(0);
  await expect(page.getByText(token, { exact: false })).toHaveCount(0);
  expect(previews).toBe(0);
  expect(new URL(page.url()).hash).toBe("");
  expect(await page.evaluate(() => sessionStorage.getItem("ramuvi:pending-join-link"))).toBe(token);

  state.authenticated = true;
  await page.goto("/learn?connected=1"); // Simula retorno do provedor OIDC.
  await expect(page.getByText("Entrar na turma " + classroomName + " com esta conta?")).toBeVisible();
  expect(previews).toBe(1);
  expect(accepted).toHaveLength(0); // Nada é efetivado sem confirmação.

  await page.getByRole("button", { name: "Confirmar e entrar na turma" }).click();
  const status = page.getByRole("status").filter({ hasText: "Você entrou na turma" });
  await expect(status).toContainText("quando o professor liberar o acesso a estudos");
  await expect(status).not.toContainText("pontuações");
  await expect(status).not.toContainText("unir o histórico");
  // R-11: effective membership opens the study dashboard on a clean /learn.
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Minha conta" })).toHaveCount(0);
  // R-03: the blocked classroom is named instead of claiming there are no Journeys.
  await expect(page.getByText("Acesso aos estudos ainda não liberado.")).toBeVisible();
  await expect(page.getByText(`liberou o acesso a estudos da turma ${classroomName}`)).toBeVisible();
  await expect(page.getByText("Seu espaço de estudo ainda está vazio.")).toHaveCount(0);
  expect(accepted).toEqual([{ token }]);
  expect(await page.evaluate(() => sessionStorage.getItem("ramuvi:pending-join-link"))).toBeNull();
  expect(requests.filter(url => url.includes(token) || url.includes(token.toLowerCase()))).toEqual([]);
  await page.reload();
  expect(accepted).toHaveLength(1);
});

test("falha de rede mantém o link para nova tentativa; pedido pendente é explicado", async ({ page }) => {
  await mockAccount(page, { authenticated: true, linked: false });
  await page.route("**/api/student-account/classroom-links/preview", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      classroomName, expiresAt: "2026-12-01T00:00:00Z", requiresApproval: true,
      alreadyMember: false, pendingRequest: false }) }));
  let attempts = 0;
  await page.route("**/api/student-account/classroom-links/accept", route => {
    attempts++;
    if (attempts === 1) return route.abort("internetdisconnected");
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      status: "PENDING_APPROVAL", classroomName, journeysAvailable: false }) });
  });

  await page.goto("/learn?account=1#ingresso=" + token);
  await expect(page.getByText("O professor precisará aprovar seu ingresso.")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar e entrar na turma" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Sem conexão" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("ramuvi:pending-join-link"))).toBe(token);
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByRole("status").filter({ hasText: "foi enviado ao professor" }))
    .toContainText("Nenhum cadastro foi criado ou vinculado");
  expect(attempts).toBe(2);
});

test("código administrativo da turma é recusado no cliente e convite individual segue como exceção", async ({ page }) => {
  await mockAccount(page, { authenticated: true, linked: false });
  let calls = 0;
  for (const path of ["preview", "accept"]) {
    await page.route("**/api/student-account/classroom-links/" + path, route => { calls++; return route.abort(); });
  }
  await page.goto("/learn?account=1");
  await page.getByRole("textbox", { name: "Link ou código de ingresso da turma" }).fill("TURMA2026");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "32 caracteres" })).toBeVisible();
  expect(calls).toBe(0);
  await expect(page.getByText("Tenho um convite individual do professor")).toBeVisible();
});

type RequestStatus = "PENDING" | "APPROVED" | "REJECTED";

/** R-06 helper: simulate the tab being hidden/shown without a real window switch. */
async function setTabVisible(page: Page, visible: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (value ? "visible" : "hidden") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => !value });
    document.dispatchEvent(new Event("visibilitychange"));
    if (value) window.dispatchEvent(new Event("focus")); // browsers fire both together
  }, visible);
}

async function mockOwnRequests(page: Page, server: { status: RequestStatus; offline: boolean }) {
  const calls = { count: 0 };
  await page.route("**/api/student-account/classroom-links/requests", route => {
    calls.count++;
    if (server.offline) return route.abort("internetdisconnected");
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{
      requestId: "req-1", status: server.status, classroomName,
      createdAt: "2026-11-23T10:00:00Z", decidedAt: server.status === "PENDING" ? null : "2026-11-23T10:05:00Z",
    }]) });
  });
  return calls;
}

test("R-06: pedido pendente se atualiza sozinho, não consulta com aba oculta e abre o painel quando aprovado", async ({ page }) => {
  const state = { authenticated: true, linked: false };
  await mockAccount(page, state);
  const server: { status: RequestStatus; offline: boolean } = { status: "PENDING", offline: false };
  const calls = await mockOwnRequests(page, server);
  await page.clock.install();
  await page.goto("/learn?account=1");

  await expect(page.getByText("Aguardando o professor. Nada foi vinculado ainda.")).toBeVisible();
  await expect(page.getByText("confere a resposta do professor automaticamente")).toBeVisible();
  await page.clock.runFor(1_000);
  const initial = calls.count;

  // Hidden tab: no requests at all, however long it stays hidden.
  await setTabVisible(page, false);
  await page.clock.runFor(120_000);
  expect(calls.count).toBe(initial);

  // Back to the tab (visibilitychange + focus together): exactly one immediate refresh.
  await setTabVisible(page, true);
  await expect.poll(() => calls.count).toBe(initial + 1);
  await page.clock.runFor(1_000);
  expect(calls.count).toBe(initial + 1);

  // A network failure is not a decision: still pending, nothing announced.
  server.offline = true;
  await page.clock.runFor(30_000);
  await expect.poll(() => calls.count).toBe(initial + 2);
  await expect(page.getByText("Aguardando o professor. Nada foi vinculado ainda.")).toBeVisible();
  await expect(page.getByTestId("join-request-notice")).toHaveText("");

  // Teacher approves elsewhere: the next tick loads the linked session and opens the dashboard.
  server.offline = false;
  server.status = "APPROVED";
  state.linked = true;
  await page.clock.runFor(30_000);
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByText(`Seu pedido para a turma ${classroomName} foi aprovado.`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Minha conta" })).toHaveCount(0);
  const afterApproval = calls.count;
  await page.clock.runFor(90_000);
  expect(calls.count).toBe(afterApproval); // polling stopped with the account card
});

test("R-06: recusa aparece como estado explícito e o polling para", async ({ page }) => {
  await mockAccount(page, { authenticated: true, linked: false });
  const server: { status: RequestStatus; offline: boolean } = { status: "PENDING", offline: false };
  const calls = await mockOwnRequests(page, server);
  await page.clock.install();
  await page.goto("/learn?account=1");
  await expect(page.getByText("Aguardando o professor. Nada foi vinculado ainda.")).toBeVisible();

  server.status = "REJECTED";
  await page.clock.runFor(30_000);
  const notice = page.getByTestId("join-request-notice");
  await expect(notice).toHaveAttribute("aria-live", "polite");
  await expect(notice).toContainText(`O professor recusou seu pedido para a turma ${classroomName}`);
  await expect(page.getByText("Recusado pelo professor. Fale com ele ou peça um novo link.")).toBeVisible();
  // R-10: the refused request returns the student to the focused "join a classroom" step.
  await expect(page.getByRole("heading", { name: "Entre na sua turma" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Link ou código de ingresso da turma" })).toBeVisible();
  await expect(page.getByText("confere a resposta do professor automaticamente")).toHaveCount(0);
  const afterRejection = calls.count;
  await page.clock.runFor(90_000);
  expect(calls.count).toBe(afterRejection);
});
