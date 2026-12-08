import { expect, test, type Page } from "./fixtures";

test.use({ serviceWorkers: "block" });

const session = (accountId: string) => ({
  accountId, studentId: "00000000-0000-4000-8000-0000000000a1", role: "STUDENT",
  displayName: "Aluno Sintético", email: null, emailVerified: false, provider: "google",
});
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mockAccount(page: Page, options: {
  methods: { status: number; body?: unknown };
  sessions?: string[]; // account id returned by each successive /session call (last repeats)
}) {
  let sessionCalls = 0;
  const ids = options.sessions ?? ["00000000-0000-4000-8000-0000000000b1"];
  await page.route("**/api/**", route => route.fulfill({ status: 404 }));
  await page.route("**/api/student-account/session", route => {
    const id = ids[Math.min(sessionCalls++, ids.length - 1)];
    return route.fulfill(json(session(id)));
  });
  await page.route("**/api/student-account/classrooms", route => route.fulfill(json([])));
  await page.route("**/api/student-account/access-methods", route =>
    route.fulfill(options.methods.body === undefined
      ? { status: options.methods.status }
      : json(options.methods.body, options.methods.status)));
}

const twoIdentities = {
  accountId: "00000000-0000-4000-8000-0000000000b1",
  methods: [
    { provider: "microsoft", active: false, current: false, linkedAt: "2026-01-10T12:00:00Z" },
    { provider: "google", active: true, current: true, linkedAt: "2026-02-11T12:00:00Z" },
  ],
  canLink: false, canRemove: false,
};

test("lista duas identidades (revogada e atual) sem CTA de vínculo/remoção nem IDs", async ({ page }) => {
  await mockAccount(page, { methods: { status: 200, body: twoIdentities } });
  await page.goto("/learn/conta");
  const panel = page.getByTestId("access-methods");
  await expect(panel.getByRole("list", { name: "Formas de acesso vinculadas" }).getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByText("Em uso agora")).toBeVisible();
  await expect(panel.getByText("Revogada")).toBeVisible();
  await expect(panel.getByRole("button")).toHaveCount(0);
  await expect(panel.getByRole("link")).toHaveCount(0);
  await expect(panel.getByText(/ainda não está disponível/)).toBeVisible();
  await expect(panel).not.toContainText(/issuer|subject|institucional|pessoal/i);
});

test("backend antigo (404) mostra indisponível compatível, sem erro nem CTA", async ({ page }) => {
  await mockAccount(page, { methods: { status: 404 } });
  await page.goto("/learn/conta");
  const panel = page.getByTestId("access-methods");
  await expect(panel.getByText("A lista de formas de acesso ainda não está disponível nesta instalação.")).toBeVisible();
  await expect(panel.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Minhas turmas" })).toBeVisible();
});

test("401 e 403 falham fechado: sessão revogada e nenhuma lista", async ({ page }) => {
  for (const status of [401, 403]) {
    await mockAccount(page, { methods: { status } });
    await page.goto("/learn/conta");
    await expect(page.getByText("Sua sessão de conta foi encerrada ou revogada.")).toBeVisible();
    await expect(page.getByTestId("access-methods")).toHaveCount(0);
  }
});

test("payload inválido ou sem identidade atual ativa mostra erro e não renderiza itens", async ({ page }) => {
  await mockAccount(page, { methods: { status: 200, body: { accountId: twoIdentities.accountId, methods: [{ provider: "x", active: true, current: true, linkedAt: "2026-01-01T00:00:00Z" }] } } });
  await page.goto("/learn/conta");
  const panel = page.getByTestId("access-methods");
  await expect(panel.getByText("Não foi possível consultar as formas de acesso.")).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
});

test("sessão trocada durante a consulta descarta a lista da conta anterior", async ({ page }) => {
  // 1st /session = account A; the post-response revalidation returns account B.
  await mockAccount(page, {
    methods: { status: 200, body: twoIdentities },
    sessions: ["00000000-0000-4000-8000-0000000000b1", "00000000-0000-4000-8000-0000000000b2"],
  });
  await page.goto("/learn/conta");
  await expect(page.getByText("Sua sessão de conta foi encerrada ou revogada.")).toBeVisible();
  await expect(page.getByTestId("access-methods")).toHaveCount(0);
  await expect(page.getByText("Em uso agora")).toHaveCount(0);
});


test("resposta de outra conta é descartada mesmo se a sessão retornou à conta anterior", async ({ page }) => {
  await mockAccount(page, { methods: { status: 200, body: { ...twoIdentities, accountId: "00000000-0000-4000-8000-0000000000b2" } } });
  await page.goto("/learn/conta");
  await expect(page.getByText("Sua sessão de conta foi encerrada ou revogada.")).toBeVisible();
  await expect(page.getByTestId("access-methods")).toHaveCount(0);
});


const enabledMethods = { ...twoIdentities, canLink: true };
const confirmation = {
  accountId: twoIdentities.accountId, intentId: "00000000-0000-4000-8000-0000000000c1",
  operation: "LINK", phase: "CONFIRM", targetProvider: "microsoft", targetName: "Identidade sintética",
  expiresAt: "2099-01-01T00:00:00Z",
};
async function mockLink(page: Page, pending: unknown = confirmation) {
  await mockAccount(page, { methods: { status: 200, body: enabledMethods } });
  await page.route("**/api/student-account/providers", route => route.fulfill(json([
    { id: "google", name: "Google", path: "/api/student-oidc/authorization/google" },
    { id: "microsoft", name: "Microsoft", path: "/api/student-oidc/authorization/microsoft" },
  ])));
  await page.route("**/api/auth/csrf", route => route.fulfill(json({ token: "synthetic-csrf" })));
  await page.route("**/api/student-account/link/status", route => pending ? route.fulfill(json(pending)) : route.fulfill({ status: 404 }));
}

test("vinculação habilitada exige confirmação do intent exato", async ({ page }) => {
  await mockLink(page);
  let sent: unknown = null;
  await page.route("**/api/student-account/link/confirm", route => {
    sent = route.request().postDataJSON();
    expect(route.request().headers()["x-xsrf-token"]).toBe("synthetic-csrf");
    return route.fulfill({ status: 204 });
  });
  await page.goto("/learn/conta?link=confirm");
  const panel = page.getByTestId("identity-link-controls");
  await expect(panel.getByText("Identidade sintética")).toBeVisible();
  expect(sent).toBeNull();
  await panel.getByRole("button", { name: "Confirmar vinculação" }).click();
  await expect(panel.getByText("Forma de acesso vinculada à sua conta.")).toBeVisible();
  expect(sent).toEqual({ intentId: confirmation.intentId });
  await expect(page).toHaveURL(/\/learn\/conta$/);
  await expect(panel.getByRole("button", { name: /Remover/ })).toHaveCount(0);
});

test("cancelamento usa intent exato e não confirma", async ({ page }) => {
  await mockLink(page);
  let cancelled: unknown = null, confirmed = 0;
  await page.route("**/api/student-account/link/cancel", route => { cancelled = route.request().postDataJSON(); return route.fulfill({ status: 204 }); });
  await page.route("**/api/student-account/link/confirm", route => { confirmed++; return route.fulfill({ status: 204 }); });
  await page.goto("/learn/conta?link=confirm");
  const panel = page.getByTestId("identity-link-controls");
  await panel.getByRole("button", { name: "Cancelar vinculação" }).click();
  await expect(panel.getByText("Vinculação cancelada.")).toBeVisible();
  expect(cancelled).toEqual({ intentId: confirmation.intentId });
  expect(confirmed).toBe(0);
});

test("vinculação recusa redirecionamento fora dos provedores", async ({ page }) => {
  await mockLink(page, null);
  let requested: unknown = null;
  await page.route("**/api/student-account/link/start", route => {
    requested = route.request().postDataJSON();
    return route.fulfill(json({ authorizationUrl: "https://example.invalid/authorize" }));
  });
  await page.goto("/learn/conta");
  const panel = page.getByTestId("identity-link-controls");
  await panel.getByRole("button", { name: "Vincular com Microsoft" }).click();
  await expect(panel.getByText("Não foi possível iniciar a vinculação. Nenhuma conta foi alterada.")).toBeVisible();
  expect(requested).toEqual({ accountId: twoIdentities.accountId, provider: "microsoft", operation: "LINK" });
  await expect(page).toHaveURL(/\/learn\/conta$/);
});

test("intent de outra conta nunca aparece nem oferece confirmação", async ({ page }) => {
  await mockLink(page, { ...confirmation, accountId: "00000000-0000-4000-8000-0000000000b2" });
  await page.goto("/learn/conta?link=confirm");
  await expect(page.getByText("Sua sessão de conta foi encerrada ou revogada.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar vinculação" })).toHaveCount(0);
  await expect(page.getByText("Identidade sintética")).toHaveCount(0);
});


test("remoção apresenta ação explícita e confirma somente o intent recebido", async ({ page }) => {
  await mockLink(page, { ...confirmation, operation: "REMOVE" });
  let sent: unknown = null;
  await page.route("**/api/student-account/link/confirm", route => { sent = route.request().postDataJSON(); return route.fulfill({ status: 204 }); });
  await page.goto("/learn/conta?link=confirm");
  const panel = page.getByTestId("identity-link-controls");
  await expect(panel.getByText(/prestes a revogar/)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Confirmar vinculação" })).toHaveCount(0);
  expect(sent).toBeNull();
  await panel.getByRole("button", { name: "Confirmar remoção" }).click();
  await expect(panel.getByText("Forma de acesso revogada. Sua conta atual permanece ativa.")).toBeVisible();
  expect(sent).toEqual({ intentId: confirmation.intentId });
});

test("remoção só oferece provedor de identidade ativa diferente da atual", async ({ page }) => {
  await mockLink(page, null);
  await page.route("**/api/student-account/access-methods", route => route.fulfill(json({ ...enabledMethods, canRemove: true,
    methods: enabledMethods.methods.map(method => ({ ...method, active: true })) })));
  let sent: unknown = null;
  await page.route("**/api/student-account/link/start", route => { sent = route.request().postDataJSON(); return route.fulfill({ status: 409 }); });
  await page.goto("/learn/conta");
  const panel = page.getByTestId("identity-link-controls");
  await expect(panel.getByRole("button", { name: "Remover acesso com Google" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Remover acesso com Microsoft" }).click();
  await expect(panel.getByText("Não foi possível iniciar a vinculação. Nenhuma conta foi alterada.")).toBeVisible();
  expect(sent).toEqual({ accountId: twoIdentities.accountId, provider: "microsoft", operation: "REMOVE" });
});
