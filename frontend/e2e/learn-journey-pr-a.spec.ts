import { expect, test, type Page } from "@playwright/test";

/**
 * v0.12.4 PR A: focused student journey on /learn and account page /learn/conta.
 * API mocked at the browser network layer (backend contracts: ClassroomJoinLinkHttpIT).
 */
test.use({ serviceWorkers: "block" });

const token = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const accountId = "11111111-1111-4111-8111-111111111111";
const studentId = "22222222-2222-4222-8222-222222222222";
type Status = "PENDING" | "APPROVED" | "REJECTED";

type Server = {
  linked: boolean;
  journeys?: unknown[];
  classrooms: unknown[];
  classroomsStatus?: number;
  requests: { requestId: string; status: Status; classroomName: string }[];
  preview?: { status: number; body?: unknown };
  accept?: { status: number; body?: unknown };
};

async function mockApi(page: Page, server: Server) {
  const calls: Record<string, number> = {};
  const count = (key: string) => { calls[key] = (calls[key] ?? 0) + 1; };
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    count(path);
    switch (path) {
      case "/api/auth/csrf": return route.fulfill(json({ token: "csrf-mock" }));
      case "/api/student-account/providers":
        return route.fulfill(json([{ id: "google", name: "Google", path: "/api/student-oidc/authorization/google" }]));
      case "/api/student-account/session":
        return route.fulfill(json({ accountId, studentId: server.linked ? studentId : null, role: "STUDENT",
          displayName: "Ana Google", email: "ana@example.test", emailVerified: true, provider: "google" }));
      case "/api/student-account/classrooms": return route.fulfill(json(server.classrooms, server.classroomsStatus ?? 200));
      case "/api/student-account/classroom-links/requests":
        return route.fulfill(json(server.requests.map((item) => ({ ...item, createdAt: "2026-11-23T10:00:00Z", decidedAt: null }))));
      case "/api/student-account/classroom-links/preview": {
        expect(route.request().postDataJSON()).toEqual({ token });
        const preview = server.preview ?? { status: 200, body: { classroomName: "Turma Nova", expiresAt: "2026-12-30T00:00:00Z",
          requiresApproval: false, alreadyMember: false, pendingRequest: false, previouslyRejected: false } };
        return route.fulfill(json(preview.body ?? {}, preview.status));
      }
      case "/api/student-account/classroom-links/accept": {
        const accept = server.accept ?? { status: 200, body: { status: "JOINED_NEW_STUDENT", classroomName: "Turma Nova", journeysAvailable: true } };
        const outcome = (accept.body as { status?: string } | undefined)?.status;
        if (accept.status === 200 && outcome !== "PENDING_APPROVAL") server.linked = true;
        return route.fulfill(json(accept.body ?? {}, accept.status));
      }
      case "/api/student-account/study/journeys": return route.fulfill(json(server.journeys ?? []));
      case "/api/student-account/capabilities": return route.fulfill(json({ liveMemberJoin: false, personalLibrary: false }));
      case "/api/student-account/logout": return route.fulfill({ status: 204 });
      default: return route.fulfill({ status: 404 });
    }
  });
  return calls;
}

const classroom = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  enrollmentId: "e-" + id, classroomId: "c-" + id, classroomName: name, studentStudyAccessEnabled: true, ...extra,
});

test("R-25: caminho feliz convite → confirmar → painel sem consultas duplicadas", async ({ page }) => {
  const calls = await mockApi(page, { linked: false, classrooms: [], requests: [] });
  await page.goto("/learn?account=1#ingresso=" + token);
  await expect(page.getByRole("heading", { name: "Confirme sua turma" })).toBeVisible();
  await expect(page.getByText("Entrar na turma Turma Nova com esta conta?")).toBeVisible();
  // R-12: generic honest copy, no promise of immediate entry.
  await expect(page.getByText("Em alguns casos o professor precisa conferir seu cadastro")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar e entrar na turma" }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Você entrou na turma Turma Nova" })).toBeVisible();
  // Settled: the empty dashboard explained itself from the classroom list (R-03).
  await expect(page.getByText("Você ainda não participa de nenhuma turma.")).toBeVisible();
  expect(calls["/api/student-account/providers"] ?? 0).toBe(0); // authenticated: no provider lookup
  // initial + refreshed after accept + the Journey catalog's own fail-closed check
  // (verifiedStudyAccess never trusts a cached session before choosing ACCOUNT vs DEVICE).
  expect(calls["/api/student-account/session"]).toBe(3);
  expect(calls["/api/student-account/classroom-links/preview"]).toBe(1);
  expect(calls["/api/student-account/classroom-links/accept"]).toBe(1);
  expect(calls["/api/student-account/classroom-links/requests"]).toBe(2); // initial + after accept
  expect(calls["/api/student-account/classrooms"]).toBe(3); // entry, after accept, empty dashboard
});

test("R-17: link inválido/expirado/revogado pede novo link, não oferece confirmar e devolve o foco", async ({ page }) => {
  const calls = await mockApi(page, { linked: false, classrooms: [], requests: [],
    preview: { status: 400, body: { message: "Link de ingresso inválido, expirado ou revogado." } } });
  await page.goto("/learn?account=1#ingresso=" + token);
  const alert = page.getByRole("alert").filter({ hasText: "Peça um novo link ao professor" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Este link de ingresso não pode ser usado");
  await expect(page.getByRole("button", { name: /Confirmar/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tentar novamente" })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("ramuvi:pending-join-link"))).toBeNull();
  await page.getByRole("button", { name: "Usar outro link" }).click();
  const heading = page.getByRole("heading", { name: "Entre na sua turma" });
  await expect(heading).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Link ou código de ingresso da turma" })).toBeVisible();
  expect(calls["/api/student-account/classroom-links/accept"] ?? 0).toBe(0);
});

test("R-16: prévia avisa recusa anterior deste link antes de confirmar", async ({ page }) => {
  await mockApi(page, { linked: false, classrooms: [], requests: [],
    preview: { status: 200, body: { classroomName: "Turma Nova", expiresAt: "2026-12-30T00:00:00Z", requiresApproval: true,
      alreadyMember: false, pendingRequest: false, previouslyRejected: true } } });
  await page.goto("/learn?account=1#ingresso=" + token);
  await expect(page.getByText("O professor já recusou um pedido seu para a turma Turma Nova por este link.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tentar entrar mesmo assim" })).toHaveCount(0);
  await expect(page.getByText("Este link exige aprovação e seu pedido anterior já foi recusado.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar e entrar na turma" })).toHaveCount(0);
});

test("aceite confirmado não pode ser reenviado quando apenas a atualização da conta falha", async ({ page }) => {
  const server: Server = { linked: false, classrooms: [], requests: [] };
  const calls = await mockApi(page, server);
  await page.goto("/learn?account=1#ingresso=" + token);
  await expect(page.getByRole("heading", { name: "Confirme sua turma" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar e entrar na turma" })).toBeVisible();
  server.classroomsStatus = 503;
  await page.getByRole("button", { name: "Confirmar e entrar na turma" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Seu ingresso foi registrado" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tentar novamente" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Confirmar e entrar na turma" })).toHaveCount(0);
  expect(calls["/api/student-account/classroom-links/accept"]).toBe(1);
});

test("erro de validação de cadastro não é falsamente classificado como link expirado", async ({ page }) => {
  await mockApi(page, { linked: false, classrooms: [], requests: [],
    preview: { status: 400, body: { message: "Violação de unicidade de cadastro." } } });
  await page.goto("/learn?account=1#ingresso=" + token);
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível concluir o ingresso com estes dados" })).toBeVisible();
  await expect(page.getByText("Este link de ingresso não pode ser usado")).toHaveCount(0);
});

test("pedido pendente vira tela própria, com aviso de atualização automática e teclado", async ({ page }) => {
  const server: Server = { linked: false, classrooms: [], requests: [],
    preview: { status: 200, body: { classroomName: "Turma Nova", expiresAt: "2026-12-30T00:00:00Z", requiresApproval: true,
      alreadyMember: false, pendingRequest: false, previouslyRejected: false } },
    accept: { status: 200, body: { status: "PENDING_APPROVAL", classroomName: "Turma Nova", journeysAvailable: false } } };
  await mockApi(page, server);
  await page.goto("/learn?account=1#ingresso=" + token);
  await expect(page.getByText("O professor precisará aprovar seu ingresso.")).toBeVisible();
  server.accept = { status: 200, body: { status: "PENDING_APPROVAL", classroomName: "Turma Nova", journeysAvailable: false } };
  server.requests = [{ requestId: "r1", status: "PENDING", classroomName: "Turma Nova" }];
  const confirm = page.getByRole("button", { name: "Confirmar e entrar na turma" });
  await confirm.focus();
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { name: "Pedido enviado ao professor" });
  await expect(heading).toBeFocused();
  await expect(page.getByRole("list", { name: "Pedidos aguardando o professor" })).toContainText("Turma Nova");
  await expect(page.getByText("confere a resposta do professor automaticamente")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "foi enviado ao professor" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Etapas do primeiro acesso" }).locator("[aria-current=step]"))
    .toHaveText("Aprovação do professor");
});

test("R-19/R-20: Minha conta separa conta Google do nome acadêmico em várias turmas e pedidos", async ({ page }) => {
  await mockApi(page, { linked: true, requests: [
    { requestId: "r1", status: "PENDING", classroomName: "Física" },
    { requestId: "r2", status: "REJECTED", classroomName: "Química" },
  ], classrooms: [
    classroom("1", "Banco de Dados", { academicName: "Ana Paula Souza", preferredName: null }),
    classroom("2", "Redes", { academicName: "Ana Paula Souza", preferredName: "Aninha", studentStudyAccessEnabled: false }),
    classroom("3", "Algoritmos", { academicName: null }),
  ] });
  await page.goto("/learn?account=1"); // historical entry for a linked student
  await expect(page).toHaveURL(/\/learn\/conta$/);
  const identity = page.getByRole("region", { name: "Conta de acesso" });
  await expect(identity).toContainText("Ana Google");
  await expect(identity).toContainText("Forma de acesso atual: Google");
  await expect(identity).toContainText("ana@example.test");
  const classes = page.getByRole("region", { name: "Minhas turmas" });
  await expect(classes.getByRole("listitem").filter({ hasText: "Banco de Dados" })).toContainText("Nome na turma: Ana Paula Souza");
  await expect(classes.getByRole("listitem").filter({ hasText: "Redes" })).toContainText("Nome na turma: Aninha");
  await expect(classes.getByRole("listitem").filter({ hasText: "Redes" })).toContainText("Estudos ainda não liberados");
  // No inference from the Google name when the academic name is not available.
  await expect(classes.getByRole("listitem").filter({ hasText: "Algoritmos" })).toContainText("Nome na turma definido pelo professor");
  await expect(classes).not.toContainText("Ana Google");
  await expect(classes.getByRole("listitem").filter({ hasText: "Física" })).toContainText("Aguardando o professor");
  await expect(classes.getByRole("listitem").filter({ hasText: "Química" })).toContainText("Recusado pelo professor");
  await expect(page.getByText("confere a resposta do professor automaticamente")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Aparência e acessibilidade" })).toBeVisible();
});

test("Minha conta identifica Microsoft e orienta sobre continuidade institucional", async ({ page }) => {
  await mockApi(page, { linked: true, classrooms: [classroom("1", "Banco de Dados")], requests: [] });
  await page.route("**/api/student-account/session", route => route.fulfill({ json: {
    accountId, studentId, role: "STUDENT", displayName: "Ana Institucional", email: null, emailVerified: false, provider: "microsoft",
  } }));
  await page.goto("/learn/conta");
  const identity = page.getByRole("region", { name: "Conta de acesso" });
  await expect(identity).toContainText("Forma de acesso atual: Microsoft");
  await expect(identity).toContainText("Se sua conta institucional for desativada");
  await expect(identity).toContainText("Não crie outro cadastro");
  await expect(page.getByRole("region", { name: "Minhas turmas" })).toContainText("Banco de Dados");
});

test("colar link em Minha conta abre a confirmação sem token na URL nem no localStorage", async ({ page }) => {
  const calls = await mockApi(page, { linked: true, classrooms: [classroom("1", "Banco de Dados")], requests: [] });
  await page.goto("/learn/conta");
  await page.getByRole("textbox", { name: "Link ou código de ingresso da turma" })
    .fill("https://ramuvi.example/learn?account=1#ingresso=" + token.toLowerCase());
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Confirme sua turma" })).toBeVisible();
  await expect(page.getByText("Entrar na turma Turma Nova com esta conta?")).toBeVisible();
  expect(page.url()).not.toContain(token);
  expect(await page.evaluate((code) => JSON.stringify({ ...localStorage }).includes(code), token)).toBe(false);
  await page.getByRole("button", { name: "Cancelar" }).click();
  // c91e763: dismissing a new invitation with an existing membership
  // returns directly to studies; no confirmation or enrollment is repeated.
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
  expect(calls["/api/student-account/classroom-links/accept"] ?? 0).toBe(0);
  expect(await page.evaluate(() => sessionStorage.getItem("ramuvi:pending-join-link"))).toBeNull();
  expect(await page.evaluate((code) => JSON.stringify({ ...localStorage }).includes(code), token)).toBe(false);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
  expect(calls["/api/student-account/classroom-links/accept"] ?? 0).toBe(0);
});

test("sair em Minha conta encerra a sessão e mantém o bloqueio do token de dispositivo", async ({ page }) => {
  await page.route("**/api/student-account/access-methods", route => route.fulfill({ status: 404 }));
  let signedOut = false;
  await page.route("**/api/student-account/session", (route) => route.fulfill(signedOut ? { status: 401 }
    : { status: 200, contentType: "application/json", body: JSON.stringify({ accountId, studentId, role: "STUDENT" }) }));
  await page.route("**/api/student-account/logout", (route) => { signedOut = true; return route.fulfill({ status: 204 }); });
  await page.route("**/api/student-account/{classrooms,classroom-links/requests,providers}", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/api/auth/csrf", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"token":"c"}' }));
  await page.goto("/learn/conta");
  await page.getByRole("button", { name: "Sair desta conta" }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByText("Você saiu da sua conta com segurança.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar explicitamente com acesso por código" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ramuvi:student-account-signed-out"))).toBe("1");
  await page.goto("/learn/conta");
  await expect(page.getByRole("alert").filter({ hasText: "encerrada ou revogada" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Minhas turmas" })).toHaveCount(0);
});

for (const width of [320, 390, 430]) {
  test(`layout ${width}px: entrada focada e Minha conta sem overflow horizontal`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApi(page, { linked: true, requests: [{ requestId: "r1", status: "PENDING", classroomName: "Turma com um nome muito longo para telas pequenas" }],
      classrooms: [classroom("1", "Banco de Dados Avançado e Sistemas Distribuídos", { academicName: "Ana Paula de Souza Albuquerque" })] });
    for (const path of ["/learn?account=1#ingresso=" + token, "/learn/conta"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBeLessThanOrEqual(1);
    }
  });
}

for (const width of [1440, 1920]) {
  test(`layout ${width}px: Minha conta usa largura útil em duas colunas`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockApi(page, { linked: true, requests: [], classrooms: [classroom("1", "Banco de Dados")] });
    await page.goto("/learn/conta");
    await expect(page.getByRole("region", { name: "Minhas turmas" })).toBeVisible();
    const boxes = await Promise.all(["Conta de acesso", "Formas de acesso desta conta", "Minhas turmas"].map((name) =>
      page.getByRole("region", { name }).boundingBox()));
    for (const box of boxes) {
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(480);
    }
    // The new access-methods panel occupies the second column of the first row.
    expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(2);
    expect(boxes[1]!.x).toBeGreaterThanOrEqual(boxes[0]!.x + boxes[0]!.width);
    expect(Math.abs(boxes[0]!.x - boxes[2]!.x)).toBeLessThan(2);
    expect(boxes[2]!.y).toBeGreaterThanOrEqual(Math.max(boxes[0]!.y + boxes[0]!.height, boxes[1]!.y + boxes[1]!.height));
    const page_ = await page.locator("main > div").first().boundingBox();
    expect(page_!.width).toBeLessThanOrEqual(1320 + 1); // never stretched edge to edge
    // The focused entry step is wider than the old 460px card but stays a readable column.
    await page.goto("/learn?account=1#ingresso=" + token);
    const card = await page.getByRole("region", { name: "Confirme sua turma" }).first().boundingBox();
    expect(card!.width).toBeGreaterThan(500);
    expect(card!.width).toBeLessThanOrEqual(560 + 1);
  });
}

// R-28 guard only: the reported gap was NOT reproduced in Chromium (see PR_A_HANDOFF.md).
test("R-28 (guarda): menu lateral cobre a altura da janela no fim de página longa e com texto ampliado", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.addInitScript(() => localStorage.setItem("arena-dev:study-text-scale", "1.5"));
  await mockApi(page, { linked: true, requests: [],
    classrooms: Array.from({ length: 40 }, (_, index) => classroom(String(index), `Turma ${index + 1}`)) });
  await page.goto("/learn/conta");
  await expect(page.getByRole("region", { name: "Minhas turmas" })).toContainText("Turma 40");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const metrics = await page.evaluate(() => {
    const aside = document.querySelector("aside")!;
    const rect = aside.getBoundingClientRect();
    const atBottom = document.elementFromPoint(8, window.innerHeight - 4);
    return { top: rect.top, bottom: rect.bottom, viewport: window.innerHeight,
      bottomIsSidebar: Boolean(atBottom?.closest("aside")),
      contained: aside.scrollHeight <= aside.clientHeight };
  });
  expect(metrics.top).toBeLessThanOrEqual(0.5);
  expect(metrics.bottom).toBeGreaterThanOrEqual(metrics.viewport - 0.5);
  expect(metrics.bottomIsSidebar).toBe(true);
  expect(metrics.contained).toBe(true);
});

test("I4a: Home retoma a jornada iniciada com 0% e catálogo classifica o mesmo estado", async ({ page }) => {
  const journey = (id: string, title: string, started: boolean, percent: number, contentId: string | null) => ({
    id, title, started, progress: { completedContents: percent / 25, totalContents: 4, percent },
    description: null, currentContentId: contentId, currentContentTitle: contentId ? "Conteúdo inicial" : null,
    classroomId: "c1", classroomName: "Turma de estudo", lastStudiedAt: started ? "2026-11-30T10:00:00Z" : null,
  });
  const server: Server = { linked: true, classrooms: [], requests: [], journeys: [
    journey("nova", "Jornada nova", false, 0, "n1"),
    journey("retomar", "Jornada iniciada", true, 0, "r1"),
    journey("concluida", "Jornada concluída", true, 100, null),
  ] };
  const calls = await mockApi(page, server);
  await page.goto("/learn");
  const hero = page.getByRole("region", { name: "Jornada iniciada" });
  await expect(hero).toBeVisible();
  await expect(hero.getByText("Em andamento · Turma de estudo")).toBeVisible();
  await expect(hero.getByRole("link", { name: "Continuar", exact: true })).toHaveAttribute("href", "/learn/journeys/retomar/content/r1");
  await expect(hero.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByRole("heading", { name: "Jornada concluída", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Não iniciada.*Jornada nova/ })).toBeVisible();
  expect(calls["/api/student-account/classrooms"] ?? 0).toBe(0);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole("link", { name: "Ver todas as Jornadas" }).click();
  const status = page.getByRole("combobox", { name: "Filtrar por estado" });
  await status.selectOption("ACTIVE");
  await expect(page.getByRole("heading", { name: "Jornada iniciada" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Jornada nova" })).toHaveCount(0);
  await status.selectOption("NEW");
  await expect(page.getByRole("heading", { name: "Jornada nova" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Jornada iniciada" })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Buscar jornadas" }).fill("sem correspondência");
  await expect(page.getByText("Nenhuma jornada corresponde aos filtros atuais.")).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(status).toHaveValue("ALL");
  await expect(page.getByRole("heading", { name: "Jornada concluída" })).toBeVisible();
});

test("I4a: jornada sem conteúdo atual não promete acesso direto e conclusão não sugere retomada", async ({ page }) => {
  const server: Server = { linked: true, classrooms: [], requests: [], journeys: [{
    id: "bloqueada", title: "Jornada sem conteúdo atual", description: null, started: true,
    progress: { completedContents: 0, totalContents: 4, percent: 0 },
    currentContentId: null, currentContentTitle: null, classroomId: "c1", classroomName: "Turma A", lastStudiedAt: null,
  }] };
  await mockApi(page, server);
  await page.goto("/learn");
  const hero = page.getByRole("region", { name: "Jornada sem conteúdo atual" });
  await expect(hero.getByRole("link", { name: "Ver jornada" })).toHaveAttribute("href", "/learn/journeys/bloqueada");
  await expect(hero.getByRole("link", { name: "Continuar", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
  server.journeys = [{ ...(server.journeys![0] as object), started: true, progress: { completedContents: 4, totalContents: 4, percent: 100 } }];
  await page.reload();
  await expect(page.getByText("Você está em dia.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Continue de onde parou." })).toHaveCount(0);
});

test("I4.R3: Home and catalog share empty states and account recovery", async ({page}) => {
  const server: Server = {linked:true,classrooms:[classroom("a","Turma A",{studentStudyAccessEnabled:false})],requests:[],journeys:[]};
  await mockApi(page,server);
  await page.goto("/learn");
  await expect(page.getByText("Acesso aos estudos ainda não liberado.")).toBeVisible();
  await page.goto("/learn/journeys");
  await expect(page.getByText("Acesso aos estudos ainda não liberado.")).toBeVisible();
  server.classroomsStatus=503;
  await page.reload();
  await expect(page.getByText("Não foi possível verificar suas turmas.")).toBeVisible();
  server.classroomsStatus=200;
  server.classrooms=[classroom("a","Turma A")];
  await page.getByRole("button",{name:"Verificar turmas novamente"}).click();
  await expect(page.getByText("Nenhuma Jornada disponível no momento.")).toBeVisible();
  await page.route("**/api/student-account/study/journeys",route=>route.fulfill({status:403}));
  await page.reload();
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toBeVisible();
  await page.goto("/learn");
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toBeVisible();
  await expect(page.getByText("Nenhuma Jornada disponível no momento.")).toHaveCount(0);
});
test("I4.R3: Home prioritizes actual sessions and entry failure clears stale sessions", async ({page}) => {
  const server: Server = {linked:true,classrooms:[],requests:[],journeys:[{id:"j",title:"Git",description:null,started:true,progress:{completedContents:1,totalContents:2,percent:50},currentContentId:"c",currentContentTitle:"Commits",classroomId:"a",classroomName:"Turma A"}]};
  await mockApi(page,server);
  await page.route("**/api/student-account/capabilities",route=>route.fulfill({json:{liveMemberJoin:true,personalLibrary:false}}));
  let available=true;
  await page.route("**/api/student-account/live-sessions",route=>route.fulfill({json:available?[{sessionId:"s1",classroomId:"a",classroomName:"Turma A",sessionTitle:"Sessão disponível",startedAt:"2026-12-03T12:00:00Z"}]:[]}));
  await page.route("**/api/student-account/live-sessions/s1/join",route=>route.fulfill({status:404}));
  await page.goto("/learn");
  const live=page.getByTestId("member-live");
  const hero=page.getByRole("region",{name:"Git",exact:true});
  await expect(live).toBeVisible();
  await expect(hero).toBeVisible();
  expect(await live.evaluate(el=>el.getBoundingClientRect().top)).toBeLessThan(await hero.evaluate(el=>el.getBoundingClientRect().top));
  await expect(page.getByRole("main").getByRole("link",{name:/Participar da sessão da Arena/})).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link",{name:"Ver todas as Jornadas"})).toHaveCount(1);
  for(const width of [320,390,768,1440,1920]){
    await page.setViewportSize({width,height:900});
    const geometry=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth, nodes:[...document.querySelectorAll("main, main *")].map(el=>({tag:el.tagName,cls:el.getAttribute("class"),right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width,minWidth:getComputedStyle(el).minWidth})).filter(el=>el.right>innerWidth+1).slice(0,12)}));
    expect(geometry.overflow, JSON.stringify({width,...geometry})).toBeLessThanOrEqual(1);
  }
  await live.getByTestId("member-live-enter").click();
  await expect(page.getByTestId("member-live-error")).toContainText("Esta sessão foi encerrada");
  await expect(live).toHaveCount(0);
  available=false;
  await page.getByTestId("member-live-error").getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByTestId("member-live-error")).toHaveCount(0);
  await expect(live).toHaveCount(0);
  await expect(hero).toBeVisible();
});

test("I6.1: account lookup retry, classroom loading and mobile hierarchy", async ({page}) => {
  const server: Server = {linked:true, classrooms:[classroom("1","Turma de Sistemas")],requests:[]};
  await mockApi(page,server);
  let available=false;
  await page.route("**/api/student-account/session",route=>route.fulfill(available?{json:{
    accountId,studentId,role:"STUDENT",displayName:"Ana Google",email:"ana@example.test",emailVerified:true,provider:"google"
  }}:{status:503}));
  await page.goto("/learn/conta");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível verificar sua conta.");
  available=true;
  await page.getByRole("button",{name:"Tentar novamente",exact:true}).click();
  await expect(page.getByRole("region",{name:"Conta de acesso"})).toContainText("ana@example.test");
  await expect(page.getByRole("region",{name:"Minhas turmas"})).toContainText("Turma de Sistemas");
  await expect(page.getByRole("main").getByText("Minha conta",{exact:true})).toHaveCount(1);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({width:390,height:844});
  const panel=page.getByRole("region",{name:"Conta de acesso"});
  expect(await panel.evaluate(el=>getComputedStyle(el).borderLeftWidth)).toBe("0px");
});

test("I6.1: account rejects classroom response belonging to a different identity", async ({page}) => {
  await mockApi(page,{linked:true,classrooms:[],requests:[]});
  let owner=accountId;
  await page.route("**/api/student-account/session",route=>route.fulfill({json:{accountId:owner,studentId,role:"STUDENT",displayName:"Ana Google"}}));
  await page.route("**/api/student-account/classrooms",route=>{
    owner="66666666-6666-4666-8666-666666666666";
    return route.fulfill({json:[classroom("other","TURMA DA CONTA ANTERIOR")]});
  });
  await page.goto("/learn/conta");
  await expect(page.getByRole("alert").filter({hasText:"encerrada ou revogada"})).toBeVisible();
  await expect(page.getByRole("region",{name:"Minhas turmas"})).toHaveCount(0);
  await expect(page.getByText("TURMA DA CONTA ANTERIOR",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("region",{name:"Entrar em outra turma"})).toHaveCount(0);
});
