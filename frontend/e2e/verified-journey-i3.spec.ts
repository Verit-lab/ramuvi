import { expect, test, type BrowserContext } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const journeyId = "11111111-1111-4111-8111-111111111111";
const contentId = "22222222-2222-4222-8222-222222222222";
const classroomId = "33333333-3333-4333-8333-333333333333";

const session = {
  accountId: "44444444-4444-4444-8444-444444444444",
  studentId: "55555555-5555-4555-8555-555555555555",
  role: "STUDENT",
};

function journeyView(completed: boolean) {
  return {
    id: journeyId,
    title: "Jornada entre dispositivos",
    description: "Mesma matrícula e histórico.",
    progress: { completedContents: completed ? 1 : 0, totalContents: 1, percent: completed ? 100 : 0 },
    releasedChapterCount: null,
    newlyUnlockedAchievements: [],
    modules: [{
      id: null, title: "Módulo 01", description: null,
      contents: [{
        id: contentId, title: "Conteúdo único", description: null,
        state: completed ? "COMPLETED" : "CURRENT",
        resourceId: null, hasExternalSource: false,
      }],
    }],
  };
}

function summary(completed: boolean) {
  return {
    id: journeyId, title: "Jornada entre dispositivos", description: null,
    progress: { completedContents: completed ? 1 : 0, totalContents: 1, percent: completed ? 100 : 0 },
    currentContentId: completed ? null : contentId,
    currentContentTitle: completed ? null : "Conteúdo único",
    started: completed, lastStudiedAt: null,
    classroomId, classroomName: "Turma autenticada", classroomCode: "I3-TURMA",
  };
}

async function mockAccount(context: BrowserContext, state: { completed: boolean; writes: number; legacy: number }) {
  await context.route("**/api/student-account/session", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
  });
  await context.route("**/api/student-account/study/journeys", async (route) => {
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify([summary(state.completed)]),
    });
  });
  await context.route(`**/api/student-account/study/journeys/${journeyId}`, async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(journeyView(state.completed)) });
  });
  await context.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}`, async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      id: contentId, title: "Conteúdo único", description: null,
      state: state.completed ? "COMPLETED" : "CURRENT", resourceId: null,
      body: "# Material da turma", format: "MARKDOWN",
      sourceUrl: null, sourceLabel: null, hasExternalSource: false, copyProtected: false,
    }) });
  });
  await context.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}/start`, async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers()["x-study-token"]).toBeUndefined();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(journeyView(state.completed)) });
  });
  await context.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}/complete`, async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers()["x-study-token"]).toBeUndefined();
    expect(route.request().headers()["x-xsrf-token"]).toBe("csrf-for-i3");
    state.completed = true;
    state.writes += 1;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(journeyView(true)) });
  });
  await context.route("**/api/auth/csrf", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "csrf-for-i3" }) });
  });
  await context.route("**/api/learn/journeys**", async (route) => {
    state.legacy += 1;
    await route.fulfill({ status: 401 });
  });
}

test("I3: conta verificada lista a matrícula sem ler token de dispositivo", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  await page.addInitScript(() => {
    window.localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333", "legacy-token");
  });
  await page.goto("/learn/journeys");
  await expect(page.getByText("Jornada entre dispositivos")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Turma autenticada" })).toBeVisible();
  await expect(page.getByText("Acesso pela sua conta verificada.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Adicionar com código/ })).toHaveCount(0);
  expect(state.legacy).toBe(0);
});

test("I3: com feature desligada, a conta não usa tokens locais de outro aluno (v0.12.7)", async ({ page }) => {
  // Shared browser: the device claim may belong to another student. A signed-in
  // account must fail closed and explain the explicit way back (sign out).
  let legacy = 0;
  await page.route("**/api/student-account/session", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) }));
  await page.route("**/api/student-account/study/journeys", (route) =>
    route.fulfill({ status: 404 }));
  await page.route("**/api/learn/journeys**", async (route) => {
    legacy += 1;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([summary(false)]) });
  });
  await page.addInitScript(() => {
    window.localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333", "legacy-token");
  });
  await page.goto("/learn/journeys");
  await expect(page.getByRole("alert").filter({ hasText: "As Jornadas pela conta ainda não estão disponíveis" })).toBeVisible();
  await page.goto(`/learn/journeys/${journeyId}`);
  await expect(page.getByText("As Jornadas pela conta ainda não estão disponíveis")).toBeVisible();
  expect(legacy).toBe(0);
});

test("I3: sem conta, o ingresso legado por código continua funcional", async ({ page }) => {
  await page.route("**/api/student-account/session", (route) => route.fulfill({ status: 401 }));
  await page.route("**/api/learn/journeys", async (route) => {
    expect(route.request().headers()["x-study-token"]).toBe("legacy-token");
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([summary(false)]) });
  });
  await page.addInitScript(() => {
    window.localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333", "legacy-token");
  });
  await page.goto("/learn/journeys");
  await expect(page.getByText("Jornada entre dispositivos")).toBeVisible();
  await expect(page.getByRole("button", { name: /Adicionar com código/ })).toBeVisible();
});

test("I3: resposta 404 na conta não recorre ao token local", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  await page.route(`**/api/student-account/study/journeys/${journeyId}`, (route) => route.fulfill({ status: 404 }));
  await page.addInitScript(() => {
    window.localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333", "legacy-token");
  });
  await page.goto(`/learn/journeys/${journeyId}`);
  await expect(page.getByText("Jornada não encontrada ou não autorizada para esta matrícula.")).toBeVisible();
  expect(state.legacy).toBe(0);
});

test("I3: conclusão por OIDC é recuperada em segundo navegador sem token local", async ({ browser }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  const first = await browser.newContext({ serviceWorkers: "block" });
  const second = await browser.newContext({ serviceWorkers: "block" });
  try {
    await mockAccount(first, state);
    await mockAccount(second, state);
    const a = await first.newPage();
    await a.goto(`/learn/journeys/${journeyId}/content/${contentId}`);
    await expect(a.getByRole("button", { name: /Concluir/ })).toBeVisible();
    await a.getByRole("button", { name: /Concluir/ }).click();
    await expect(a).toHaveURL(new RegExp(`/learn/journeys/${journeyId}$`));
    const b = await second.newPage();
    await b.goto(`/learn/journeys/${journeyId}`);
    await expect(b.getByText("Você concluiu todos os conteúdos.")).toBeVisible();
    expect(state.writes).toBe(1);
    expect(state.legacy).toBe(0);
  } finally {
    await first.close();
    await second.close();
  }
});

test("I3: sessão OIDC revogada não assume o token lembrado de outro aluno", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  await page.addInitScript(() => {
    window.localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333", "another-student-token");
  });
  await page.goto("/learn/journeys");
  await expect(page.getByText("Jornada entre dispositivos")).toBeVisible();
  // The first successful OIDC response established the verified identity boundary.
  expect(await page.evaluate(() => localStorage.getItem("ramuvi:student-account-observed"))).toBe("1");
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 401 }));
  await page.reload();
  await expect(page.getByText("Não foi possível carregar suas Jornadas.")).toBeVisible();
  expect(state.legacy).toBe(0);
});

test("I3: aluno pode escolher explicitamente voltar ao fluxo legado", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  await page.addInitScript(() => {
    window.localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333", "legacy-token");
  });
  await page.goto("/learn/journeys");
  await expect(page.getByText("Jornada entre dispositivos")).toBeVisible();
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 401 }));
  await page.route("**/api/student-account/providers", route =>
    route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify([{ id: "google", name: "Google", path: "/api/student-oidc/authorization/google" }]) }));
  await page.goto("/learn/login");
  await expect(page.getByRole("alert").filter({ hasText: "Sua sessão de conta" })).toContainText("encerrada ou revogada");
  await expect(page.getByRole("link", { name: "Continuar com Google" })).toBeVisible();
  await page.getByRole("button", { name: "Continuar explicitamente com acesso por código" }).click();
  await expect(page).toHaveURL(/\/learn\/journeys$/);
  // No silent fallback: the device identity was selected through an explicit user action.
  expect(await page.evaluate(() => localStorage.getItem("ramuvi:student-account-observed"))).toBeNull();
  await expect.poll(() => state.legacy).toBeGreaterThan(0);
});

test("I3: logout mantém barreira de conta até escolha explícita do modo por código", async ({ page }) => {
  await page.route("**/api/student-account/access-methods", route => route.fulfill({ status: 404 }));
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  await page.route("**/api/student-account/providers", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/api/student-account/classrooms", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/api/student-account/logout", route => {
    expect(route.request().method()).toBe("POST");
    return route.fulfill({ status: 204 });
  });
  await page.addInitScript(() => {
    window.localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333", "other-student-token");
  });
  await page.goto("/learn/login");
  await expect(page.getByRole("button", { name: "Sair desta conta" })).toBeVisible();
  await page.getByRole("button", { name: "Sair desta conta" }).click();
  await expect(page.getByRole("button", { name: "Continuar explicitamente com acesso por código" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ramuvi:student-account-observed"))).toBe("1");
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 401 }));
  await page.goto("/learn/journeys");
  await expect(page.getByText("Não foi possível carregar suas Jornadas.")).toBeVisible();
  expect(state.legacy).toBe(0);
});


test("I4b.1: percurso distingue estados, recolhe módulo sem ID correto e mantém o bloqueio", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  const item = (id: string, title: string, state: string) => ({ id, title, state, description: null, resourceId: null, hasExternalSource: false });
  const view = { ...journeyView(false), title: "Fundamentos de Banco de Dados",
    progress: { completedContents: 1, totalContents: 4, percent: 25 },
    releasedChapterCount: 2,
    modules: [
      { id: null, title: "Modelo relacional", description: null, contents: [item("a", "Entidades e atributos", "CURRENT"), item("b", "Chaves", "AVAILABLE")] },
      { id: null, title: "Consultas", description: null, contents: [item("c", "SELECT", "COMPLETED")] },
      { id: "m3", title: "Consultas avançadas", description: null, contents: [item("d", "JOIN", "LOCKED")] },
    ],
  };
  await page.route("**/api/student-account/study/journeys/" + journeyId, route => route.fulfill({ json: view }));
  await page.goto("/learn/journeys/" + journeyId);
  await expect(page.getByRole("heading", { name: view.title })).toBeVisible();
  const progress = page.getByRole("progressbar", { name: "Progresso da jornada" });
  await expect(progress).toHaveAttribute("aria-valuenow", "25");
  const active = page.getByRole("button", { name: /Modelo relacional/ });
  const completed = page.getByRole("region", { name: "Consultas", exact: true }).getByRole("button");
  await expect(active).toHaveAttribute("aria-expanded", "true");
  await expect(completed).toHaveAttribute("aria-expanded", "false");
  const collapsedId = await completed.getAttribute("aria-controls");
  expect(collapsedId).not.toBeNull();
  await expect(page.locator("#" + collapsedId)).toBeHidden();
  await expect(page.getByRole("link", { name: /Entidades e atributos/ })).toHaveCount(2);
  await expect(page.getByRole("link", { name: /Chaves/ })).toBeVisible();
  await expect(page.getByText("Bloqueado · Aguarde a liberação deste capítulo pelo professor.")).toBeVisible();
  await expect(page.getByRole("link", { name: /JOIN/ })).toHaveCount(0);
  await completed.click();
  await expect(page.getByRole("link", { name: /SELECT.*Concluído.*Revisar/ })).toBeVisible();
  await page.getByRole("button", { name: "Recolher tudo" }).click();
  await expect(active).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Expandir tudo" }).click();
  await expect(active).toHaveAttribute("aria-expanded", "true");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await expect(page.getByRole("link", { name: /Voltar para Jornadas/ })).toHaveAttribute("href", "/learn/journeys");
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("I4b.1: erro na consulta do percurso permite tentativa explícita sem trocar identidade", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  let attempts = 0;
  await page.route("**/api/student-account/study/journeys/" + journeyId, route => {
    attempts += 1;
    return attempts === 1 ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: journeyView(false) });
  });
  await page.goto("/learn/journeys/" + journeyId);
  await expect(page.getByRole("alert").filter({ hasText: "Falha ao carregar Jornada (503)" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(attempts).toBe(1);
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByRole("heading", { name: "Jornada entre dispositivos" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  expect(attempts).toBe(2);
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("I4b.2: conclusão com resposta perdida exige consultar o progresso, sem reenviar POST", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  let starts = 0;
  const startPath = "**/api/student-account/study/journeys/" + journeyId + "/contents/" + contentId + "/start";
  const completePath = startPath.replace("/start", "/complete");
  await page.route(startPath, async route => {
    starts++;
    await route.fulfill({ json: journeyView(false) });
  });
  await page.route(completePath, async route => {
    state.writes++;
    state.completed = true;
    await route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/learn/journeys/" + journeyId + "/content/" + contentId);
  const complete = page.getByRole("button", { name: "Concluir conteúdo" });
  await expect(complete).toBeEnabled();
  await complete.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível confirmar a conclusão." })).toBeVisible();
  await expect(complete).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Conteúdo único" })).toBeVisible();
  expect(state.writes).toBe(1);
  await page.getByRole("button", { name: "Verificar progresso" }).click();
  await expect(page.getByRole("button", { name: /Concluir/ })).toHaveCount(0);
  await expect(page.locator('footer[aria-label="Navegação entre conteúdos"]').getByRole("link", { name: "Voltar à Jornada" })).toBeVisible();
  expect(state.writes).toBe(1);
  expect(starts).toBe(1);
  expect(state.legacy).toBe(0);
});

test("I4b.2: acesso revogado durante recuperação remove material anterior", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  await page.route("**/api/student-account/study/journeys/" + journeyId + "/contents/" + contentId + "/complete", route => {
    state.writes++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/learn/journeys/" + journeyId + "/content/" + contentId);
  await page.getByRole("button", { name: "Concluir conteúdo" }).click();
  await expect(page.getByRole("button", { name: "Verificar progresso" })).toBeVisible();
  await page.route("**/api/student-account/study/journeys/" + journeyId + "/contents/" + contentId, route => route.fulfill({ status: 403, json: {} }));
  await page.getByRole("button", { name: "Verificar progresso" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Esta conta não está autorizada" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Material da turma" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Concluir/ })).toHaveCount(0);
  expect(state.writes).toBe(1);
  expect(state.legacy).toBe(0);
});

test("I4b.2: falha de início não repete POST na tentativa explícita de leitura", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  let starts = 0;
  await page.route("**/api/student-account/study/journeys/" + journeyId + "/contents/" + contentId + "/start", route => {
    starts++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/learn/journeys/" + journeyId + "/content/" + contentId);
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível iniciar este conteúdo." })).toBeVisible();
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByRole("button", { name: "Concluir conteúdo" })).toBeEnabled();
  expect(starts).toBe(1);
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("I4b.2: conteúdo anterior bloqueado não oferece link nem atalho", async ({ page }) => {
  const state = { completed: true, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  const view = journeyView(true);
  view.modules[0].contents.unshift({ ...view.modules[0].contents[0], id: "previous", title: "Conteúdo bloqueado", state: "LOCKED" });
  view.progress = { completedContents: 1, totalContents: 2, percent: 50 };
  await page.route("**/api/student-account/study/journeys/" + journeyId, route => route.fulfill({ json: view }));
  const path = "/learn/journeys/" + journeyId + "/content/" + contentId;
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Conteúdo único" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Conteúdo anterior/ })).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(new RegExp(path + "$"));
  await expect(page.getByRole("button", { name: /Concluir/ })).toHaveCount(0);
  expect(state.writes).toBe(0);
});

test("I4b.2: sair durante uma conclusão pendente não redireciona após resposta tardia", async ({ page }) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  let release!: () => void;
  let delivered!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const settled = new Promise<void>(resolve => { delivered = resolve; });
  const view = journeyView(true);
  view.modules[0].contents.push({ ...view.modules[0].contents[0], id: "next", title: "Conteúdo seguinte", state: "CURRENT" });
  view.progress = { completedContents: 1, totalContents: 2, percent: 50 };
  await page.route("**/api/student-account/study/journeys/" + journeyId + "/contents/" + contentId + "/complete", async route => {
    state.writes++;
    await pending;
    state.completed = true;
    try { await route.fulfill({ json: view }); } finally { delivered(); }
  });
  try {
    await page.goto("/learn/journeys/" + journeyId + "/content/" + contentId);
    await page.getByRole("button", { name: "Concluir conteúdo" }).click();
    await expect.poll(() => state.writes).toBe(1);
    await page.locator('header[aria-label="Navegação do conteúdo"]').getByRole("link", { name: /Voltar à Jornada/ }).click();
    await expect(page.getByRole("heading", { name: "Jornada entre dispositivos" })).toBeVisible();
    release();
    await settled;
    await expect(page).toHaveURL(new RegExp("/learn/journeys/" + journeyId + "$"));
    await expect(page.getByRole("heading", { name: "Jornada entre dispositivos" })).toBeVisible();
    expect(state.writes).toBe(1);
  } finally { release(); }
});

test("I4b.T: Lista e Trilha compartilham estados, links, progresso e preferência", async ({ page }, testInfo) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  const item = (id: string, title: string, state: string) => ({ id, title, state, description: null, resourceId: null, hasExternalSource: false });
  const view = { ...journeyView(false), title: "Fundamentos de Banco de Dados",
    progress: { completedContents: 2, totalContents: 5, percent: 40 }, releasedChapterCount: 2,
    modules: [
      { id: "m1", title: "Modelagem relacional", description: null, contents: [item("a", "Entidades", "COMPLETED"), item("b", "Chaves", "COMPLETED")] },
      { id: "m2", title: "Consultas SQL", description: null, contents: [item(contentId, "Consultas com SELECT", "CURRENT"), item("available", "Filtros e condições de uma consulta relacional", "AVAILABLE")] },
      { id: "m3", title: "Prática integradora", description: null, contents: [item("blocked", "Relacionamentos com JOIN", "LOCKED")] },
    ],
  };
  let reads = 0;
  await page.route("**/api/student-account/study/journeys/" + journeyId, route => { reads++; return route.fulfill({ json: view }); });
  await page.goto("/learn/journeys/" + journeyId);
  const picker = page.getByRole("group", { name: "Apresentação da jornada" });
  await expect(picker.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
  const completed = page.getByRole("region", { name: "Modelagem relacional", exact: true }).getByRole("button");
  await expect(completed).toHaveAttribute("aria-expanded", "false");
  const initialReads = reads;
  await picker.getByRole("button", { name: "Trilha" }).click();
  await expect(picker.getByRole("button", { name: "Trilha" })).toHaveAttribute("aria-pressed", "true");
  const trail = page.getByRole("list", { name: "Trilha da jornada" });
  await expect(trail).toBeVisible();
  await expect(page.getByRole("button", { name: "Recolher tudo" })).toHaveCount(0);
  await expect(trail.getByRole("link", { name: /Entidades.*Concluído.*Revisar/ })).toBeVisible();
  await expect(trail.getByRole("link", { name: /Consultas com SELECT/ })).toHaveAttribute("href", "/learn/journeys/" + journeyId + "/content/" + contentId);
  await expect(trail.getByRole("link", { name: /Filtros e condições/ })).toBeVisible();
  await expect(trail.getByRole("link", { name: /Relacionamentos com JOIN/ })).toHaveCount(0);
  await expect(trail.getByText("Bloqueado · Aguarde a liberação deste capítulo pelo professor.")).toBeVisible();
  await expect(trail.getByText("1 conteúdo · Bloqueado")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Progresso da jornada" })).toHaveAttribute("aria-valuenow", "40");
  expect(reads).toBe(initialReads);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
      const geometry = await trail.getByRole("link", { name: /Consultas com SELECT/ }).evaluate(el => {
        const r = el.getBoundingClientRect();
        return { height: r.height, right: r.right, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(geometry.height).toBeGreaterThanOrEqual(44);
      expect(geometry.right).toBeLessThanOrEqual(width + 1);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.documentElement.dataset.theme = "light");
  await expect(page.getByText("2 de 5 conteúdos concluídos", { exact: true })).toBeVisible();
  await expect(page.getByText("40%", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("trail-mobile.png"), fullPage: true });
  await picker.getByRole("button", { name: "Lista" }).click();
  await expect(completed).toHaveAttribute("aria-expanded", "false");
  await expect(trail).toHaveCount(0);
  await picker.getByRole("button", { name: "Trilha" }).click();
  await page.reload();
  await expect(picker.getByRole("button", { name: "Trilha" })).toHaveAttribute("aria-pressed", "true");
  await expect(trail).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ramuvi.learn.journeyView"))).toBe("trail");
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("I7 homologation: compact trail centers one or two contents, keeps longer chapters zigzag and handles empty journeys", async ({page}) => {
  const state = { completed:false, writes:0, legacy:0 };
  await mockAccount(page.context(), state);
  const item = (id:string,title:string,status:string) => ({...journeyView(false).modules[0].contents[0],id,title,state:status});
  let view = {...journeyView(false), modules:[] as {id:string,title:string,description:null,contents:ReturnType<typeof item>[] }[] };
  await page.route("**/api/student-account/study/journeys/"+journeyId, route => route.fulfill({json:view}));
  await page.addInitScript(()=>localStorage.setItem("ramuvi.learn.journeyView","trail"));
  await page.goto("/learn/journeys/"+journeyId);
  await expect(page.getByText("Nenhum capítulo disponível nesta jornada.")).toBeVisible();
  for(const count of [0,1,2,3,5]){
    const contents = Array.from({length:count},(_,i)=>item(i===0?contentId:"step-"+i,"Conteúdo "+(i+1),i===0?"CURRENT":i===1?"AVAILABLE":"LOCKED"));
    view = {...view,progress:{completedContents:0,totalContents:count,percent:0},modules:[{id:"chapter",title:"Capítulo único",description:null,contents}]};
    await page.reload();
    const trail=page.getByRole("list",{name:"Trilha da jornada"});
    await expect(trail).toBeVisible();
    if(count===0){
      await expect(trail.getByText("Nenhum conteúdo neste capítulo.")).toBeVisible();
      continue;
    }
    const steps=trail.getByRole("list",{name:"Conteúdos de Capítulo único"});
    await expect(steps).toHaveAttribute("data-trail-layout",count===1?"single":count===2?"vertical":"zigzag");
    await expect(steps.locator(":scope > li")).toHaveCount(count);
    await expect(steps.locator(":scope > li > svg")).toHaveCount(count-1);
    await expect(steps.getByRole("link",{name:/Conteúdo 1/})).toHaveAttribute("href","/learn/journeys/"+journeyId+"/content/"+contentId);
    for(const width of [320,360,390,430,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      for(const theme of ["light","dark"]){
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        const geometry=await steps.evaluate(el=>{
          const r=el.getBoundingClientRect();
          const nodes=Array.from(el.querySelectorAll(":scope > li > :first-child > span:first-child")).map(n=>{const b=n.getBoundingClientRect();return (b.left+b.width/2-r.left)/r.width;});
          return {nodes,overflow:document.documentElement.scrollWidth-innerWidth};
        });
        expect(geometry.nodes).toHaveLength(count);
        expect(geometry.overflow).toBeLessThanOrEqual(1);
        if(count<=2) for(const x of geometry.nodes) expect(x).toBeCloseTo(.5,1);
        else {expect(geometry.nodes[0]).toBeCloseTo(.25,1);expect(geometry.nodes[1]).toBeCloseTo(.75,1);}
      }
    }
  }
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("I7 reader: two-column reference fits mobile and opens a full-size native table", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  const body="| Objetivo | Comando |\n| --- | --- |\n| Salvar alterações | `git add . && git commit -m mensagem && git push` |\n| Consultar | `"+ "identificador".repeat(16)+"` |";
  await page.route("**/api/student-account/study/journeys/"+journeyId+"/contents/"+contentId,route=>route.fulfill({json:{id:contentId,title:"Consulta rápida",description:null,state:"CURRENT",resourceId:null,body,format:"MARKDOWN",sourceUrl:null,sourceLabel:null,hasExternalSource:false,copyProtected:true}}));
  await page.goto("/learn/journeys/"+journeyId+"/content/"+contentId);
  const region=page.getByRole("region",{name:"Tabela do material com rolagem horizontal"});
  await expect(region.getByRole("table")).toBeVisible();
  for(const width of [320,360,390,430,768]){
    await page.setViewportSize({width,height:844});
    expect(await region.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({width:390,height:844});
  const trigger=page.getByRole("button",{name:"Ampliar tabela"});
  await trigger.click();
  const dialog=page.getByRole("dialog",{name:"Tabela ampliada"});
  await expect(dialog.getByRole("table")).toContainText("git add .");
  await dialog.getByRole("button",{name:"Fechar"}).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("I4b.3: leitura responsiva preserva código, tabela, mídias e política de conteúdo", async ({ page }, testInfo) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(), state);
  const asset = "66666666-6666-4666-8666-666666666666";
  const longCode = "SELECT " + "nome_da_coluna, ".repeat(24) + "id FROM alunos;";
  const prose = "A consulta relacional permite selecionar os dados de uma tabela, aplicar filtros e revisar os resultados. ".repeat(12);
  const body = [
    "## Consultas SQL", "", prose, "", "### Código", "",
    "~~~sql", longCode, "~~~", "", "### Tabela", "",
    "| Coluna A | Coluna B | Coluna C | Coluna D | Coluna E |",
    "| --- | --- | --- | --- | --- |",
    "| ID | Nome | Matrícula | " + "identificador".repeat(12) + " | Resultado |",
    "", "### Recursos", "",
    "<aside>", "⚡ Consulta importada do Notion.", "</aside>", "",
    "~~~mermaid", "%% alt: Fluxo de consulta", "flowchart TD", "A[Início] --> B[Fim]", "~~~", "",
    "~~~html-static", "<details><summary>Ver resposta</summary><p>Resposta estática</p></details>", "~~~", "",
    "![Diagrama autorizado](ramuvi-asset:" + asset + ' "Modelo relacional")',
    "", "![Imagem não importada](https://example.invalid/image.png)",
    "", "[Documentação SQL](https://example.com/sql)",
    "", "<script>window.unsafeReaderExecuted = true;</script>",
    "", "[Link inválido](javascript:alert(1))",
  ].join("\n");
  let assetReads = 0;
  let externalReads = 0;
  await page.route("https://example.invalid/**", route => { externalReads++; return route.abort(); });
  await page.route("**/api/student-account/study/journeys/" + journeyId + "/contents/" + contentId + "/assets/" + asset, route => {
    assetReads++;
    return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="240" viewBox="0 0 1200 240"><rect width="1200" height="240" fill="#075f60"/></svg>' });
  });
  await page.route("**/api/student-account/study/journeys/" + journeyId + "/contents/" + contentId, route => route.fulfill({ json: {
    id: contentId, title: "Material de Banco de Dados", description: null,
    state: "CURRENT", resourceId: null, body, format: "MARKDOWN",
    sourceUrl: "https://example.com/material", sourceLabel: "Material complementar de SQL",
    hasExternalSource: true, copyProtected: true,
  } }));
  await page.goto("/learn/journeys/" + journeyId + "/content/" + contentId);
  const article = page.locator("article[data-copy-protected=true]");
  const code = article.getByRole("region", { name: "Bloco de código" });
  const table = article.getByRole("region", { name: "Tabela do material com rolagem horizontal" });
  await expect(code).toHaveText(longCode);
  await expect(article.getByRole("complementary",{name:"Destaque do conteúdo"})).toContainText("Consulta importada do Notion.");
  const diagram = article.getByRole("img",{name:"Fluxo de consulta"});
  await article.getByRole("figure",{name:"Fluxo de consulta"}).scrollIntoViewIfNeeded();
  await expect(diagram).toBeVisible({timeout:20000});
  await expect(article.getByText("Código do diagrama",{exact:true})).toHaveCount(0);
  await article.getByRole("button",{name:"Ampliar Fluxo de consulta"}).click();
  const diagramDialog=page.getByRole("dialog",{name:"Fluxo de consulta"});
  await expect(diagramDialog).toBeVisible();
  await diagramDialog.getByRole("button",{name:"Aumentar zoom"}).click();
  await expect(diagramDialog.getByRole("button",{name:"Ajustar à tela"})).toContainText("150%");
  await expect.poll(()=>diagramDialog.getByRole("region",{name:"Imagem ampliada com rolagem"}).evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await diagramDialog.getByRole("button",{name:"Fechar",exact:true}).click();
  await expect(diagramDialog).toBeHidden();
  await expect(article.getByRole("button",{name:"Ampliar Fluxo de consulta"})).toBeFocused();
  await article.getByRole("button",{name:"Ampliar tabela",exact:true}).click();
  const tableDialog=page.getByRole("dialog",{name:"Tabela ampliada"});
  await expect(tableDialog.getByRole("table")).toBeVisible();
  await tableDialog.getByRole("button",{name:"Fechar",exact:true}).click();
  await expect(tableDialog).toBeHidden();
  await expect(article.getByRole("button",{name:"Ampliar tabela",exact:true})).toBeFocused();
  await article.getByText("Ver resposta",{exact:true}).click();
  await expect(article.getByText("Resposta estática",{exact:true})).toBeVisible();
  await expect(table.getByRole("table")).toBeVisible();
  await expect(article.getByText("O professor desativou a cópia deste conteúdo.")).toBeVisible();
  await expect(article.getByRole("link", { name: "Documentação SQL" })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(article.getByRole("link", { name: "Link inválido" })).toHaveCount(0);
  await expect(article.getByText(/Imagem externa não importada/)).toBeVisible();
  expect(await page.evaluate(() => Object.hasOwn(window, "unsafeReaderExecuted"))).toBe(false);
  const image = article.getByRole("button", { name: "Ampliar Diagrama autorizado" });
  await article.getByRole("figure", { name: "Modelo relacional" }).scrollIntoViewIfNeeded();
  await expect(image).toBeVisible();
  expect(assetReads).toBe(1);
  expect(externalReads).toBe(0);
  await image.click();
  const imageDialog = page.getByRole("dialog", { name: "Modelo relacional" });
  await expect(imageDialog).toBeVisible();
  await imageDialog.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(imageDialog).toBeHidden();
  await expect(image).toBeFocused();
  await page.setViewportSize({ width: 320, height: 844 });
  // A queued native close event can arrive after the student moves to another
  // region. Replay it against the already-closed viewer to ensure it cannot
  // steal focus; keep the real keyboard and horizontal-scroll checks below.
  await code.focus();
  await expect(code).toBeFocused();
  await page.locator('dialog[aria-label="Modelo relacional"]').dispatchEvent("close");
  await expect(code).toBeFocused();
  for (const region of [code, table]) {
    await region.focus();
    await expect(region).toBeFocused();
    const dimensions = await region.evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    expect(dimensions.scroll).toBeGreaterThan(dimensions.width);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => region.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  }
  const paragraph = article.getByText(prose.trim(), { exact: true });
  const originalFont = await paragraph.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  for (const scale of [1, 2]) {
    await page.evaluate(value => {
      localStorage.setItem("arena-dev:study-text-scale", String(value));
      window.dispatchEvent(new Event("arena:student-preferences"));
    }, scale);
    for (const width of [320, 390, 768, 1440, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      for (const theme of ["light", "dark"]) {
        await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
        const overflow = await page.evaluate(() => ({
          excess: document.documentElement.scrollWidth - innerWidth,
          offenders: Array.from(document.querySelectorAll("body *")).filter(el => {
            const r = el.getBoundingClientRect();
            return r.right > innerWidth + 2 && !el.closest("pre, table, dialog") && !el.closest("[role=region][tabindex]");
          }).slice(0, 12).map(el => ({ tag: el.tagName, class: el.className, right: el.getBoundingClientRect().right })),
        }));
        expect(overflow.excess, JSON.stringify({scale,width,theme,...overflow})).toBeLessThanOrEqual(2);
      }
    }
  }
  expect(await paragraph.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(originalFont * 1.9);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    localStorage.setItem("arena-dev:study-text-scale", "1");
    window.dispatchEvent(new Event("arena:student-preferences"));
    document.documentElement.dataset.theme = "light";
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: testInfo.outputPath("reader-mobile.png"), fullPage: true });
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("LEARN01: retry recovers catalog and revoked identity never falls back", async ({page}) => {
  const state = { completed: false, writes: 0, legacy: 0 };
  await mockAccount(page.context(),state);
  await page.addInitScript(() => localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333","other-student-token"));
  let status=503;
  await page.route("**/api/student-account/study/journeys", route => route.fulfill(status===200?{json:[summary(false)]}:{status}));
  await page.goto("/learn/journeys");
  await expect(page.getByText("Confira sua conexão e tente novamente.")).toBeVisible();
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toHaveCount(0);
  status=200;
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByText("Jornada entre dispositivos")).toBeVisible();
  await page.route("**/api/student-account/session",route=>route.fulfill({status:403}));
  await page.reload();
  await expect(page.getByText(/sessão de conta foi encerrada ou revogada/)).toBeVisible();
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toHaveAttribute("href","/learn?account=1");
  await expect(page.getByText("Jornada entre dispositivos")).toHaveCount(0);
  expect(state.legacy).toBe(0);
});

test("LEARN01: device catalog distinguishes unavailable credentials from empty results", async ({page}) => {
  await page.route("**/api/student-account/session",route=>route.fulfill({status:401}));
  await page.addInitScript(()=>localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333","synthetic-claim"));
  let status=503;
  await page.route("**/api/learn/journeys**",route=>route.fulfill(status===200?{json:[]}:{status}));
  await page.goto("/learn/journeys");
  await expect(page.getByText("Confira sua conexão e tente novamente.")).toBeVisible();
  status=401;
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByText("O acesso de estudo salvo não está mais autorizado.")).toBeVisible();
  status=200;
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByText("Nenhuma Jornada disponível neste dispositivo.")).toBeVisible();
});

test("I4.R2: preview Lista/Trilha is presentation-only and cleans imported descriptions", async ({page}) => {
  const description = "Git e GitHub !972efa96-1a1a-4c99-bc3e-108135b83103.webp <aside> ⚡ Consulta rápida sem perder profundidade.</aside>";
  const view = {...journeyView(false), title:"Git e GitHub", releasedChapterCount:0,
    modules:[{id:"m1", title:"Conteúdo", description:null,
      contents:[{...journeyView(false).modules[0].contents[0], title:"Git e GitHub", description, state:"CURRENT"}]}]};
  let reads=0, writes=0;
  await page.addInitScript(()=>localStorage.setItem("ramuvi.learn.journeyView","trail"));
  await page.route("**/api/journeys/"+journeyId+"/study-preview",route=>{reads++;return route.fulfill({json:view});});
  await page.route("**/api/**/contents/**",route=>{if(route.request().method()==="POST")writes++;return route.fulfill({status:403});});
  await page.goto("/learn/journeys/"+journeyId+"?preview=teacher");
  const picker=page.getByRole("group",{name:"Apresentação da jornada"});
  await expect(picker.getByRole("button",{name:"Lista"})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByText("1 conteúdo",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Recolher tudo"})).toHaveCount(0);
  await expect(page.getByText("⚡ Consulta rápida sem perder profundidade.",{exact:true})).toBeVisible();
  const initial=reads;
  const row=page.getByRole("link",{name:/Git e GitHub.*Consulta rápida/});
  const expected="/learn/journeys/"+journeyId+"/content/"+contentId+"?preview=teacher";
  await expect(row).toHaveAttribute("href",expected);
  await page.setViewportSize({width:390,height:844});
  for(const theme of ["light","dark"]){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    const listLayout=await row.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const heading=el.closest("section")!.getBoundingClientRect();
      const header=el.ownerDocument.querySelector("header:has(a[aria-label='Ramuvi Learn — início dos estudos'])")!;
      const brand=header.querySelector("a[aria-label='Ramuvi Learn — início dos estudos']")!;
      const account=header.querySelector("a[aria-label='Minha conta']")!;
      const svg=brand.querySelector("svg")!;
      const reference=document.createElement("span");
      reference.style.color="var(--ds-text-primary)";
      brand.append(reference);
      const color=getComputedStyle(reference).color;
      reference.remove();
      const b=brand.getBoundingClientRect(),a=account.getBoundingClientRect();
      return {indent:r.left-heading.left, widthDifference:heading.width-r.width,
        brandColor:getComputedStyle(svg).color,expectedColor:color,
        verticalDelta:Math.abs(b.top+b.height/2-a.top-a.height/2)};
    });
    expect(Math.abs(listLayout.indent)).toBeLessThanOrEqual(1);
    expect(Math.abs(listLayout.widthDifference)).toBeLessThanOrEqual(1);
    expect(listLayout.brandColor).toBe(listLayout.expectedColor);
    expect(listLayout.verticalDelta).toBeLessThanOrEqual(1);
  }
  await picker.getByRole("button",{name:"Trilha"}).click();
  const trail=page.getByRole("list",{name:"Trilha da jornada"});
  await expect(trail).toBeVisible();
  await expect(trail.getByRole("link",{name:/Git e GitHub/})).toHaveAttribute("href",expected);
  await expect(trail.getByText(/Consulta rápida/)).toHaveCount(0);
  const node=trail.getByRole("link",{name:/Git e GitHub/});
  const visual=await node.evaluate(el=>{
    const marker=el.firstElementChild!.getBoundingClientRect();
    const title=el.querySelector("strong")!.getBoundingClientRect();
    const css=getComputedStyle(el);
    return {background:css.backgroundColor,border:css.borderTopWidth,
      markerSize:marker.width,markerHeight:marker.height,vertical:marker.bottom<=title.top,
      aligned:Math.abs(marker.left+marker.width/2-title.left-title.width/2)};
  });
  expect(visual.background).toBe("rgba(0, 0, 0, 0)");
  expect(visual.border).toBe("0px");
  expect(visual.markerSize).toBeGreaterThanOrEqual(44);
  expect(visual.markerSize).toBe(visual.markerHeight);
  expect(visual.vertical).toBe(true);
  expect(visual.aligned).toBeLessThanOrEqual(1);
  await expect(trail.getByText("Capítulo ainda não liberado")).toBeVisible();
  await expect(page.getByRole("progressbar",{name:"Progresso da jornada"})).toHaveCount(0);
  for(const width of [320,390,768,1024,1440,1920]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      const rect=await trail.getByRole("link",{name:/Git e GitHub/}).boundingBox();
      expect(rect!.height).toBeGreaterThanOrEqual(44);
    }
  }
  await picker.getByRole("button",{name:"Lista"}).click();
  expect(reads).toBe(initial);
  expect(writes).toBe(0);
  expect(await page.evaluate(()=>localStorage.getItem("ramuvi.learn.journeyView"))).toBe("trail");
});

test("I4.R5: achievements follow verified identity with no legacy fallback", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  await page.addInitScript(()=>localStorage.setItem("arena-dev-device:33333333-3333-4333-8333-333333333333","other-student"));
  let legacy=0, status=200;
  const milestones=[
    {code:"FIRST_CONTENT_COMPLETED",title:"Primeiro Passo",description:"Conclua seu primeiro conteúdo.",unlocked:true,unlockedAt:"2026-12-03T12:00:00Z"},
    {code:"FIRST_MODULE_COMPLETED",title:"Primeiro Capítulo",description:"Conclua seu primeiro capítulo.",unlocked:false,unlockedAt:null},
    {code:"FIRST_JOURNEY_COMPLETED",title:"Primeira Jornada",description:"Conclua sua primeira Jornada.",unlocked:false,unlockedAt:null},
  ];
  await page.route("**/api/learn/achievements",route=>{legacy++;return route.fulfill({status:403});});
  await page.route("**/api/student-account/study/achievements",route=>{
    expect(route.request().headers()["x-study-token"]).toBeUndefined();
    expect(route.request().method()).toBe("GET");
    return route.fulfill(status===200?{json:{unlocked:1,total:3,items:milestones}}:{status});
  });
  await page.goto("/learn/achievements");
  await expect(page.getByRole("heading",{name:"Conquistas",exact:true})).toBeVisible();
  await expect(page.getByRole("progressbar",{name:"Progresso das conquistas"})).toHaveAttribute("aria-valuenow","1");
  await expect(page.getByText("Ainda não conquistada",{exact:true})).toHaveCount(2);
  for(const width of [320,390,768,1440,1920]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  status=503; await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível carregar suas conquistas");
  await expect(page.getByRole("heading",{name:"Primeiro Passo"})).toHaveCount(0);
  status=200; await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByRole("heading",{name:"Primeiro Passo"})).toBeVisible();
  status=404; await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("As conquistas pela conta ainda não estão disponíveis");
  await page.route("**/api/student-account/session",route=>route.fulfill({status:403}));
  await page.reload();
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Primeiro Passo"})).toHaveCount(0);
  expect(legacy).toBe(0);
  expect(state.writes).toBe(0);
});

test("I4.R5: submission history is account-only, paginated and published feedback is read-only", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  await page.route("**/api/student-account/capabilities",route=>route.fulfill({json:{liveMemberJoin:false,personalLibrary:false,submissionHistory:true}}));
  let status=200, calls=0, legacy=0;
  await page.route("**/api/join/**",route=>{legacy++;return route.fulfill({status:403});});
  const base={classroomName:"Turma autenticada",attemptNumber:1,submittedAt:"2026-12-03T12:00:00Z"};
  await page.route("**/api/student-account/study/submissions?*",route=>{
    calls++;
    expect(route.request().method()).toBe("GET");
    expect(route.request().headers()["x-study-token"]).toBeUndefined();
    expect(route.request().headers()["x-participant-token"]).toBeUndefined();
    const n=Number(new URL(route.request().url()).searchParams.get("page"));
    return route.fulfill(status===200?{json:{page:n,hasNext:n===0,items:n===0?[
      {...base,id:"s1",title:"Entrega corrigida",submissionStatus:"GRADED",publishedFeedback:"Revise a função main.",feedbackPublishedAt:"2026-12-03T13:00:00Z",publishedScore:{awardedPoints:8,maxPoints:10}},
      {...base,id:"s2",title:"Entrega em correção",submissionStatus:"UNDER_REVIEW",publishedFeedback:null,feedbackPublishedAt:null,publishedScore:null}
    ]:[{...base,id:"s3",title:"Entrega anterior",submissionStatus:"SUBMITTED",publishedFeedback:null,feedbackPublishedAt:null,publishedScore:null}]}}:{status});
  });
  await page.goto("/learn");
  await page.getByRole("link",{name:/Minhas entregas/}).click();
  await expect(page.getByRole("heading",{name:"Minhas entregas"})).toBeVisible();
  await expect(page.getByText("Entrega corrigida",{exact:true})).toBeVisible();
  await expect(page.getByText("O professor está avaliando sua entrega.")).toBeVisible();
  await page.getByText("Ver devolutiva",{exact:true}).click();
  await expect(page.getByText("Revise a função main.")).toBeVisible();
  await expect(page.getByText("8 / 10",{exact:true})).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  for(const width of [320,390,768,1440,1920]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button",{name:"Próxima",exact:true}).click();
  await expect(page.getByText("Entrega anterior",{exact:true})).toBeVisible();
  await expect(page.getByText("Entrega corrigida",{exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Anterior",exact:true}).click();
  await expect(page.getByText("Entrega corrigida",{exact:true})).toBeVisible();
  status=503;
  await page.getByRole("button",{name:"Atualizar entregas"}).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível consultar suas entregas");
  await expect(page.getByText("Entrega corrigida",{exact:true})).toHaveCount(0);
  status=200;
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByText("Entrega corrigida",{exact:true})).toBeVisible();
  await page.route("**/api/student-account/session",route=>route.fulfill({status:403}));
  const before=calls;
  await page.reload();
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toBeVisible();
  await expect(page.getByText("Entrega corrigida",{exact:true})).toHaveCount(0);
  expect(calls).toBe(before);
  expect(legacy).toBe(0);
});

test("I4.R5e: activity catalog is feature-gated, account-only and does not start attempts on read", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  let enabled=false, status=200, calls=0;
  await page.route("**/api/student-account/capabilities",route=>route.fulfill({json:{
    liveMemberJoin:false,personalLibrary:false,submissionHistory:true,asyncActivityCatalog:enabled
  }}));
  await page.route("**/api/join/**",route=>{state.legacy++;return route.fulfill({status:403});});
  await page.route("**/api/student-account/study/activities?*",route=>{
    calls++;
    expect(route.request().method()).toBe("GET");
    expect(route.request().headers()["x-study-token"]).toBeUndefined();
    expect(route.request().headers()["x-participant-token"]).toBeUndefined();
    const n=Number(new URL(route.request().url()).searchParams.get("page"));
    return route.fulfill(status===200?{json:{page:n,hasNext:n===0,serverNow:"2026-12-03T12:00:00Z",items:n===0?[
      {id:"a1",title:"Prática de SQL",topic:"Consultas",classroomName:"Turma autenticada",timeLimitMinutes:30,closesAt:"2026-12-10T21:00:00Z",deadlineAt:null,submissionStatus:"NOT_STARTED"},
      {id:"a2",title:"Prática anterior",topic:null,classroomName:"Turma autenticada",timeLimitMinutes:15,closesAt:null,deadlineAt:"2026-12-03T11:00:00Z",submissionStatus:"IN_PROGRESS"},
    ]:[]}}:{status});
  });
  await page.goto("/learn/activities");
  await expect(page.getByText("O catálogo de atividades ainda não está disponível para este acesso.")).toBeVisible();
  expect(calls).toBe(0);
  enabled=true;
  await page.goto("/learn");
  await page.getByRole("link",{name:/Atividades disponíveis/}).click();
  await expect(page.getByRole("heading",{name:"Prática de SQL"})).toBeVisible();
  await expect(page.getByText("Prazo individual encerrado",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Abrir atividade",exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Enviar atividade",exact:true})).toHaveCount(0);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button",{name:"Próxima",exact:true}).click();
  await expect(page.getByText("Nenhuma atividade nesta página.")).toBeVisible();
  await page.getByRole("button",{name:"Anterior",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Prática de SQL"})).toBeVisible();
  status=503;
  await page.getByRole("button",{name:"Atualizar atividades"}).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível consultar suas atividades");
  await expect(page.getByRole("heading",{name:"Prática de SQL"})).toHaveCount(0);
  status=200;
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByRole("heading",{name:"Prática de SQL"})).toBeVisible();
  status=401;
  await page.getByRole("button",{name:"Atualizar atividades"}).click();
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Prática de SQL"})).toHaveCount(0);
  expect(state.legacy).toBe(0);
  expect(state.writes).toBe(0);
});

test("I4.R5e: account runner starts explicitly, restores saved answers, and recovers a lost submit response", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  const id="activity-qa", question="question-qa", attempt="attempt-qa";
  const now=new Date().toISOString();
  let starts=0,saves=0,submits=0;
  let item:Record<string,unknown>|null=null;
  let status="NOT_STARTED";
  let submittedAt:string|null=null;
  let feedback:string|null=null;
  const card=()=>({id,title:"Prática de programação",topic:"Python",points:10,onTimeBonus:0,
    questions:status==="NOT_STARTED"?[]:[{id:question,type:"OPEN",statement:"Explique a função.",points:10,position:0,options:null,code:null,language:null}],
    submissionId:status==="NOT_STARTED"?null:attempt,submissionStatus:status,startedAt:status==="NOT_STARTED"?null:now,
    submittedAt,activityUpdatedAt:now,items:item?[item]:[],publishedFeedback:feedback,
    feedbackPublishedAt:feedback?now:null,publishedScore:feedback?{awardedPoints:8,maxPoints:10}:null,timeLimitMinutes:null,deadlineAt:null,serverNow:now});
  await page.route("**/api/student-account/capabilities",r=>r.fulfill({json:{liveMemberJoin:false,personalLibrary:false,submissionHistory:true,asyncActivityCatalog:true}}));
  await page.route("**/api/join/**",r=>{state.legacy++;return r.fulfill({status:403});});
  await page.route("**/api/student-account/study/activities?*",r=>r.fulfill({json:{page:0,hasNext:false,serverNow:now,items:[{id,title:"Prática de programação",topic:"Python",classroomName:"Turma autenticada",timeLimitMinutes:null,closesAt:null,deadlineAt:null,submissionStatus:status}]}}));
  await page.route("**/api/student-account/study/activities/"+id+"**",async r=>{
    const path=new URL(r.request().url()).pathname, method=r.request().method();
    expect(r.request().headers()["x-expected-student-account"]).toBe(session.accountId);
    expect(r.request().headers()["x-participant-token"]).toBeUndefined();
    if(method!=="GET") expect(r.request().headers()["x-xsrf-token"]).toBe("csrf-for-i3");
    if(path.endsWith("/start")){starts++;status="IN_PROGRESS";}
    else if(path.includes("/items/")&&method==="PUT"){
      saves++;item={...r.request().postDataJSON(),id:path.split("/").at(-1),updatedAt:now};
    } else if(path.endsWith("/submit")){
      submits++;status="SUBMITTED";submittedAt=now;
      // Server committed; browser did not receive the response.
      return r.abort("failed");
    }
    return r.fulfill({json:card()});
  });
  await page.goto("/learn/activities");
  await page.getByRole("button",{name:"Abrir atividade",exact:true}).click();
  await expect(page.getByRole("button",{name:"Iniciar atividade",exact:true})).toBeVisible();
  expect(starts).toBe(0);
  await page.getByRole("button",{name:"Iniciar atividade",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Atividade Prática de programação"});
  await expect(dialog.getByText("Explique a função.")).toBeVisible();
  await dialog.getByRole("textbox",{name:"Sua resposta"}).fill("Uma função encapsula comportamento.");
  await dialog.getByRole("textbox",{name:"Sua resposta"}).blur();
  await expect.poll(()=>saves).toBe(1);
  await expect(dialog.getByRole("status")).toContainText("Salvo");
  await dialog.getByRole("button",{name:"Fechar atividade"}).click();
  await page.getByRole("button",{name:"Continuar",exact:true}).click();
  await page.getByRole("button",{name:"Continuar atividade",exact:true}).click();
  await expect(dialog.getByRole("textbox",{name:"Sua resposta"})).toHaveValue("Uma função encapsula comportamento.");
  expect(starts).toBe(1);
  page.once("dialog",d=>d.accept());
  await dialog.getByRole("button",{name:"Enviar atividade"}).click();
  await expect(dialog.getByRole("button",{name:"Consultar situação"})).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Enviar atividade"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"Consultar situação"}).click();
  await expect(dialog.getByText("Suas respostas foram registradas", {exact:false})).toBeVisible();
  expect(submits).toBe(1);
  feedback="Bom trabalho. Continue praticando.";status="GRADED";
  await dialog.getByRole("button",{name:"Atualizar devolutiva"}).click();
  await expect(dialog.getByText(feedback)).toBeVisible();
  await expect(dialog.getByRole("textbox",{name:"Sua resposta"})).toBeDisabled();
  expect(state.legacy).toBe(0);
});

test("I7.2d: runner modal keeps focus, inerts the background and every exit shares the draft contract", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  const id="activity-modal", question="question-modal", attempt="attempt-modal";
  const now=new Date().toISOString();
  let saveAttempts=0,submits=0,failSaves=false;
  let item:Record<string,unknown>|null=null;
  let status="NOT_STARTED";
  const card=()=>({id,title:"Prática de programação",topic:"Python",points:10,onTimeBonus:0,
    questions:status==="NOT_STARTED"?[]:[{id:question,type:"OPEN",statement:"Explique a função.",points:10,position:0,options:null,code:null,language:null}],
    submissionId:status==="NOT_STARTED"?null:attempt,submissionStatus:status,startedAt:status==="NOT_STARTED"?null:now,
    submittedAt:null,activityUpdatedAt:now,items:item?[item]:[],publishedFeedback:null,
    feedbackPublishedAt:null,publishedScore:null,timeLimitMinutes:null,deadlineAt:null,serverNow:now});
  const saved=()=>(item?.content as {value?:string}|undefined)?.value;
  await page.route("**/api/student-account/capabilities",r=>r.fulfill({json:{liveMemberJoin:false,personalLibrary:false,submissionHistory:true,asyncActivityCatalog:true}}));
  await page.route("**/api/join/**",r=>{state.legacy++;return r.fulfill({status:403});});
  await page.route("**/api/student-account/study/activities?*",r=>r.fulfill({json:{page:0,hasNext:false,serverNow:now,items:[{id,title:"Prática de programação",topic:"Python",classroomName:"Turma autenticada",timeLimitMinutes:null,closesAt:null,deadlineAt:null,submissionStatus:status}]}}));
  await page.route("**/api/student-account/study/activities/"+id+"**",async r=>{
    const path=new URL(r.request().url()).pathname, method=r.request().method();
    if(path.endsWith("/start")) status="IN_PROGRESS";
    else if(path.includes("/items/")&&method==="PUT"){
      saveAttempts++;
      if(failSaves) return r.fulfill({status:422,json:{message:"Não foi possível validar a resposta."}});
      item={...r.request().postDataJSON(),id:path.split("/").at(-1),updatedAt:now};
    } else if(path.endsWith("/submit")) submits++;
    return r.fulfill({json:card()});
  });
  // Every native confirmation is recorded; nothing is accepted unless the test says so.
  const prompts:string[]=[];
  let decision:"accept"|"dismiss"="dismiss";
  page.on("dialog",d=>{prompts.push(d.message());void(decision==="accept"?d.accept():d.dismiss());});
  const insideRunner=()=>page.evaluate(()=>!!document.activeElement?.closest('[role="dialog"][aria-modal="true"]'));

  await page.goto("/learn/activities");
  const inertBefore=await page.locator("[inert]").count();
  await page.getByRole("button",{name:"Abrir atividade",exact:true}).click();
  const start=page.getByRole("button",{name:"Iniciar atividade",exact:true});
  await start.focus();
  await page.keyboard.press("Enter");
  const dialog=page.getByRole("dialog",{name:"Atividade Prática de programação"});
  const answer=dialog.getByRole("textbox",{name:"Sua resposta"});
  await expect(answer).toBeVisible();
  // Initial focus is the runner itself, not a control that a stray Enter would trigger.
  await expect(dialog).toBeFocused();

  // Background: the catalog exit and the shell links leave the tab order and the a11y tree.
  const back=page.locator("button",{hasText:"Voltar ao catálogo"});
  expect(await back.evaluate(el=>!!el.closest("[inert]"))).toBe(true);
  expect(await page.locator('a[href="/learn"]').first().evaluate(el=>!!el.closest("[inert]"))).toBe(true);
  expect(await dialog.evaluate(el=>!!el.closest("[inert]"))).toBe(false);

  // Containment in both directions; the native accessibility summary stays reachable.
  const reached=new Set<string>();
  for(const key of ["Tab","Shift+Tab"]){
    for(let i=0;i<10;i++){
      await page.keyboard.press(key);
      expect(await insideRunner(),`${key} #${i+1} must stay in the runner`).toBe(true);
      reached.add(await page.evaluate(()=>{const el=document.activeElement as HTMLElement|null;return el?.getAttribute("aria-label")??el?.textContent?.trim()??"";}));
    }
  }
  for(const name of ["Acessibilidade","Fechar atividade","Enviar atividade"]) expect([...reached]).toContain(name);

  // Escape with the accessibility menu open closes only the menu.
  const toggle=dialog.locator('summary[aria-label="Acessibilidade"]');
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("group",{name:"Opções de acessibilidade da atividade"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("group",{name:"Opções de acessibilidade da atividade"})).not.toBeVisible();
  await expect(toggle).toBeFocused();
  await expect(dialog).toBeVisible();
  expect(prompts).toEqual([]);

  // A draft the server rejected: Escape and the close button ask the same explicit question,
  // and cancelling keeps the runner open with the draft intact.
  failSaves=true;
  await answer.fill("Rascunho ainda não confirmado");
  await page.keyboard.press("Escape");
  await expect.poll(()=>prompts.length).toBe(1);
  await expect(dialog).toBeVisible();
  await expect(answer).toHaveValue("Rascunho ainda não confirmado");
  await dialog.getByRole("button",{name:"Fechar atividade"}).click();
  await expect.poll(()=>prompts.length).toBe(2);
  expect(prompts[0]).toBe("Não foi possível salvar. Fechar e descartar os rascunhos não salvos?");
  expect(prompts[1]).toBe(prompts[0]);
  await expect(dialog).toBeVisible();
  await expect(answer).toHaveValue("Rascunho ainda não confirmado");
  expect(saved()).toBeUndefined();

  // Once saving works, Escape persists the draft and closes without any prompt.
  failSaves=false;
  await answer.focus();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(saved()).toBe("Rascunho ainda não confirmado");
  expect(prompts).toHaveLength(2);
  await expect(page.getByRole("button",{name:"Continuar",exact:true})).toBeFocused();
  await expect(page.locator("[inert]")).toHaveCount(inertBefore);

  // Explicitly accepted discard: nothing is silently saved or submitted.
  await page.getByRole("button",{name:"Continuar",exact:true}).click();
  await page.getByRole("button",{name:"Continuar atividade",exact:true}).click();
  await expect(answer).toHaveValue("Rascunho ainda não confirmado");
  failSaves=true; decision="accept";
  const attemptsBefore=saveAttempts;
  await answer.fill("Alteração descartada");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(prompts).toHaveLength(3);
  expect(prompts[2]).toBe(prompts[0]);
  expect(saveAttempts).toBeGreaterThan(attemptsBefore);
  expect(saved()).toBe("Rascunho ainda não confirmado");
  expect(submits).toBe(0);
  failSaves=false;
  await page.getByRole("button",{name:"Continuar",exact:true}).click();
  await page.getByRole("button",{name:"Continuar atividade",exact:true}).click();
  await expect(answer).toHaveValue("Rascunho ainda não confirmado");
  expect(submits).toBe(0);
  expect(state.legacy).toBe(0);
});


test("I4.R5f: automatic stage offers no manual completion and refreshes real server state",async({page})=>{
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  let rule="ACTIVITY_SUBMITTED";
  await page.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}`,route=>route.fulfill({json:{
    id:contentId,title:"Conteúdo único",description:null,state:state.completed?"COMPLETED":"CURRENT",resourceId:null,
    body:"# Material da turma",format:"MARKDOWN",sourceUrl:null,sourceLabel:null,copyProtected:false,
    completionRule:rule,
  }}));
  await page.goto("/learn/journeys/"+journeyId+"/content/"+contentId);
  await expect(page.getByText("Esta etapa será concluída após a entrega da atividade.")).toBeVisible();
  await expect(page.getByRole("button",{name:/Concluir/})).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Consultar atividades disponíveis"})).toHaveAttribute("href","/learn/activities");
  rule="ACTIVITY_GRADED";
  await page.getByRole("button",{name:"Verificar progresso",exact:true}).click();
  await expect(page.getByText("Esta etapa será concluída após a avaliação da atividade.")).toBeVisible();
  state.completed=true;
  await page.getByRole("button",{name:"Verificar progresso",exact:true}).click();
  await expect(page.getByRole("button",{name:"Verificar progresso",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:/Concluir/})).toHaveCount(0);
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("I4.R5h: academic work navigation, accessible list and published revision", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  let enabled=true, activityReads=0, historyReads=0;
  await page.route("**/api/student-account/capabilities",route=>route.fulfill({json:{
    liveMemberJoin:false,personalLibrary:false,submissionHistory:true,asyncActivityCatalog:enabled,
  }}));
  await page.route("**/api/student-account/study/activities?*",route=>{
    activityReads++;
    expect(route.request().method()).toBe("GET");
    return route.fulfill({json:{page:0,hasNext:false,serverNow:"2026-12-04T13:00:00Z",items:[
      {id:"a1",title:"Prática de SQL",topic:"Consultas relacionais",classroomName:"Turma de Desenvolvimento de Sistemas",timeLimitMinutes:30,closesAt:"2026-12-10T21:00:00Z",deadlineAt:null,submissionStatus:"NOT_STARTED"},
      {id:"a2",title:"Prática de revisão",topic:null,classroomName:"Outra turma",timeLimitMinutes:15,closesAt:null,deadlineAt:"2026-12-04T12:00:00Z",submissionStatus:"IN_PROGRESS"},
    ]}});
  });
  await page.route("**/api/student-account/study/submissions?*",route=>{
    historyReads++;
    expect(route.request().method()).toBe("GET");
    return route.fulfill({json:{page:0,hasNext:false,items:[
      {id:"s1",title:"Entrega corrigida",classroomName:"Turma de Desenvolvimento de Sistemas",attemptNumber:1,submittedAt:"2026-12-03T12:00:00Z",submissionStatus:"GRADED",publishedFeedback:"Revise a função main.",feedbackPublishedAt:"2026-12-03T13:00:00Z",publishedScore:{awardedPoints:8,maxPoints:10,revisedAt:"2026-12-04T12:00:00Z"}},
      {id:"s2",title:"Entrega privada",classroomName:"Outra turma",attemptNumber:1,submittedAt:"2026-12-03T12:00:00Z",submissionStatus:"UNDER_REVIEW",publishedFeedback:"PRIVADO",feedbackPublishedAt:null,publishedScore:{awardedPoints:9,maxPoints:10}},
    ]}});
  });
  await page.goto("/learn/activities");
  const nav=page.getByRole("navigation",{name:"Atividades e entregas"});
  await expect(nav.getByRole("link",{name:"Atividades disponíveis"})).toHaveAttribute("aria-current","page");
  await expect(page.getByRole("heading",{name:"Prática de SQL"})).toBeVisible();
  await expect(page.getByRole("navigation",{name:"Paginação das atividades"})).toHaveCount(0);
  await expect(page.getByText("Prazo individual encerrado",{exact:true})).toBeVisible();
  expect(historyReads).toBe(0);
  const {readFileSync}=await import("node:fs");
  await page.addScriptTag({content:readFileSync("node_modules/axe-core/axe.min.js","utf8")});
  async function checkSurface(){
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:900});
      for(const theme of ["light","dark"]){
        await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
        await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        const targets=await page.getByRole("main").locator("a:visible,button:visible,summary:visible").evaluateAll(nodes=>nodes.map(n=>({height:n.getBoundingClientRect().height,text:n.textContent})));
        expect(targets.filter(t=>t.height<43.5)).toEqual([]);
      }
    }
    for(const theme of ["light","dark"]){
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
      const violations=await page.evaluate(async()=>{
        const axe=(window as unknown as {axe:{run:(s:string,o:object)=>Promise<{violations:Array<{id:string;nodes:Array<{target:string[];failureSummary:string}>}>}>}}).axe;
        const result=await axe.run("main",{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});
        return result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));
      });
      expect(violations).toEqual([]);
    }
  }
  await checkSurface();
  await nav.getByRole("link",{name:"Minhas entregas"}).click();
  await expect(nav.getByRole("link",{name:"Minhas entregas"})).toHaveAttribute("aria-current","page");
  await expect(page.getByRole("heading",{name:"Entrega corrigida"})).toBeVisible();
  await page.getByText("Ver devolutiva",{exact:true}).click();
  await expect(page.getByText(/Nota atualizada após revisão do gabarito/)).toBeVisible();
  await expect(page.getByText("PRIVADO",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("navigation",{name:"Paginação das entregas"})).toHaveCount(0);
  // A client navigation may create a new document; always install axe for that document.
  if(!await page.evaluate(()=>Boolean((window as unknown as {axe?:unknown}).axe)))
    await page.addScriptTag({content:readFileSync("node_modules/axe-core/axe.min.js","utf8")});
  await checkSurface();
  expect(activityReads).toBeGreaterThan(0);
  expect(historyReads).toBeGreaterThan(0);
  await nav.getByRole("link",{name:"Atividades disponíveis"}).click();
  await expect(page.getByRole("heading",{name:"Prática de SQL"})).toBeVisible();
  enabled=false;
  await page.reload();
  await expect(page.getByText("O catálogo de atividades ainda não está disponível para este acesso.")).toBeVisible();
  await expect(nav).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Minhas entregas"})).toBeVisible();
  expect(state.writes).toBe(0);
  expect(state.legacy).toBe(0);
});

test("I4.R5h: history rejects a response after the authenticated identity changes", async ({page}) => {
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  let current=session, reads=0;
  await page.route("**/api/student-account/capabilities",route=>route.fulfill({json:{submissionHistory:true,asyncActivityCatalog:true}}));
  await page.route("**/api/student-account/session",route=>route.fulfill({json:current}));
  await page.route("**/api/student-account/study/submissions?*",route=>{
    reads++;
    current={...session,accountId:"66666666-6666-4666-8666-666666666666",studentId:"77777777-7777-4777-8777-777777777777"};
    return route.fulfill({json:{page:0,hasNext:false,items:[
      {id:"s1",title:"ENTREGA CONTA ANTERIOR",classroomName:"Turma antiga",attemptNumber:1,submittedAt:"2026-12-03T12:00:00Z",submissionStatus:"GRADED",publishedFeedback:"DADO DA CONTA ANTERIOR",feedbackPublishedAt:"2026-12-03T13:00:00Z",publishedScore:{awardedPoints:8,maxPoints:10}},
    ]}});
  });
  await page.goto("/learn/submissions");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByText("ENTREGA CONTA ANTERIOR")).toHaveCount(0);
  await expect(page.getByText("DADO DA CONTA ANTERIOR")).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Verificar minha conta"})).toBeVisible();
  expect(reads).toBe(1);
  expect(state.legacy).toBe(0);
});

test("Learn I05.5: completion requires confirmed content and recovery never replays the command", async ({page})=>{
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  let starts=0;
  await page.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}/start`,r=>{starts++;return r.fulfill({json:journeyView(false)});});
  await page.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}/complete`,r=>{
    state.writes++;
    return r.fulfill({json:{...journeyView(false),newlyUnlockedAchievements:[{code:"FIRST_CONTENT_COMPLETED",title:"Não confirmado",description:"Não exibir"}]}});
  });
  const path=`/learn/journeys/${journeyId}/content/${contentId}`;
  await page.goto(path);
  await page.getByRole("button",{name:"Concluir conteúdo",exact:true}).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("O servidor ainda não confirmou este conteúdo como concluído.");
  await expect(page.getByRole("button",{name:"Concluir conteúdo",exact:true})).toBeDisabled();
  await expect(page.getByRole("heading",{name:"Material da turma"})).toBeVisible();
  await expect(page.getByText("Não confirmado",{exact:true})).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(path+"$"));
  state.completed=true;
  await page.getByRole("button",{name:"Verificar progresso"}).click();
  await expect(page.getByRole("button",{name:"Concluir conteúdo",exact:true})).toHaveCount(0);
  expect(starts).toBe(1);expect(state.writes).toBe(1);expect(state.legacy).toBe(0);
  await page.route(`**/api/student-account/study/journeys/${journeyId}`,r=>r.fulfill({json:{...journeyView(true),id:"outra-jornada",title:"Material de outra Jornada"}}));
  await page.goto(`/learn/journeys/${journeyId}`);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("A resposta não corresponde a esta Jornada.");
  await expect(page.getByText("Material de outra Jornada",{exact:true})).toHaveCount(0);
});

test("Learn I05.5: modal reader arrows do not navigate and achievements keep their order",async({page})=>{
  const state={completed:true,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  const nextId="77777777-7777-4777-8777-777777777777";
  const view=journeyView(true);
  view.modules[0].contents.push({...view.modules[0].contents[0],id:nextId,title:"Próxima leitura",state:"CURRENT"});
  view.progress={completedContents:1,totalContents:2,percent:50};
  await page.route(`**/api/student-account/study/journeys/${journeyId}`,r=>r.fulfill({json:view}));
  await page.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}`,r=>r.fulfill({json:{id:contentId,title:"Consulta QA",description:null,state:"COMPLETED",resourceId:null,body:"| A | B |\n| --- | --- |\n| 1 | 2 |",format:"MARKDOWN",sourceUrl:null,sourceLabel:null,copyProtected:false}}));
  const path=`/learn/journeys/${journeyId}/content/${contentId}`;
  await page.setViewportSize({width:390,height:844});
  await page.goto(path);
  await expect(page.getByRole("link",{name:"Próximo conteúdo"})).toBeVisible();
  const trigger=page.getByRole("button",{name:"Ampliar tabela"});
  await trigger.click();
  const dialog=page.getByRole("dialog",{name:"Tabela ampliada"});
  await dialog.getByRole("button",{name:"Fechar",exact:true}).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(new RegExp(path+"$"));
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.evaluate(()=>{
    for(const title of ["Conquista A","Conquista B"]){window.dispatchEvent(new CustomEvent("arena:achievement-unlocked",{detail:{title,description:"Marco confirmado"}}));}
  });
  await expect(page.getByText("Conquista A",{exact:true})).toBeVisible();
  await expect(page.getByText("Conquista B",{exact:true})).toHaveCount(0);
  await expect(page.getByText("Conquista B",{exact:true})).toBeVisible({timeout:7000});
  await expect(page.getByText("Conquista A",{exact:true})).toHaveCount(0);
  expect(state.writes).toBe(0);
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(new RegExp(`/content/${nextId}$`));
});

test("Learn I05.5: offline downloads require explicit v3 capability, local reading stays reachable",async({page})=>{
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  let reads=0,capabilities:unknown={enabled:false,schemaVersions:[3]};
  await page.route("**/api/student-account/study/journeys",r=>r.fulfill({json:[{...summary(false),offlineAllowed:true}]}));
  await page.route("**/api/student-account/study/offline/capabilities",r=>{reads++;return r.fulfill({json:capabilities});});
  for(const [index,value] of [{enabled:false,schemaVersions:[3]},{enabled:true,schemaVersions:[2]},{enabled:true,schemaVersions:[2,3]}].entries()){
    capabilities=value;
    await page.goto("/learn/journeys");
    await expect(page.getByText("Jornada entre dispositivos",{exact:true})).toBeVisible();
    await expect.poll(()=>reads).toBe(index+1);
    const download=page.getByRole("link",{name:"Disponibilizar offline"});
    if(index===2) await expect(download).toBeVisible(); else await expect(download).toHaveCount(0);
    await expect(page.getByRole("link",{name:"Jornadas baixadas neste dispositivo"})).toHaveAttribute("href","/learn/offline");
  }
});

test("Learn I05.5: activity deadline advances from server time without a new catalog request",async({page})=>{
  const state={completed:false,writes:0,legacy:0};
  await mockAccount(page.context(),state);
  let reads=0;
  await page.route("**/api/student-account/capabilities",r=>r.fulfill({json:{asyncActivityCatalog:true,submissionHistory:true}}));
  await page.route("**/api/student-account/study/activities?*",r=>{reads++;return r.fulfill({json:{page:0,hasNext:false,serverNow:"2026-12-01T12:00:00Z",items:[{id:"a1",title:"Prazo QA",topic:null,classroomName:"Turma QA",timeLimitMinutes:15,closesAt:null,deadlineAt:"2026-12-01T12:00:03Z",submissionStatus:"IN_PROGRESS"}]}});});
  await page.goto("/learn/activities");
  await expect(page.getByRole("button",{name:"Continuar",exact:true})).toBeVisible();
  await expect(page.getByText("Prazo individual encerrado",{exact:true})).toBeVisible({timeout:8000});
  await expect(page.getByRole("button",{name:"Visualizar",exact:true})).toBeVisible();
  expect(reads).toBe(1);expect(state.writes).toBe(0);
});

test("Learn I05.5: offline storage read failure is not an empty list and can be retried",async({page})=>{
  await page.addInitScript(()=>{
    const open=IDBFactory.prototype.open;
    const flags=window as Window & {qaFailOfflineStorage?:boolean};
    flags.qaFailOfflineStorage=true;
    IDBFactory.prototype.open=function(name:string,version?:number){
      if(name==="ramuvi-offline-v1"&&flags.qaFailOfflineStorage)throw new DOMException("Armazenamento temporariamente indisponível","UnknownError");
      return version===undefined?open.call(this,name):open.call(this,name,version);
    };
  });
  await page.goto("/learn/offline");
  await expect(page.getByRole("alert").filter({hasText:"Não foi possível consultar os pacotes locais."})).toBeVisible();
  await expect(page.getByText("Nenhuma Jornada foi baixada neste dispositivo.",{exact:true})).toHaveCount(0);
  await page.evaluate(()=>{(window as Window & {qaFailOfflineStorage?:boolean}).qaFailOfflineStorage=false;});
  await page.getByRole("button",{name:"Atualizar lista"}).click();
  await expect(page.getByText("Nenhuma Jornada foi baixada neste dispositivo.",{exact:true})).toBeVisible();
  await expect(page.getByRole("alert").filter({hasText:"Não foi possível consultar os pacotes locais."})).toHaveCount(0);
});
