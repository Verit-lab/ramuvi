import { expect, request, test, type APIRequestContext, type APIResponse, type Page } from "./fixtures";

/**
 * v0.12.4 PR C (R-08). Teacher login and classroom are real; the ADR-0074 join endpoints are
 * mocked (security, crypto and persistence are covered by ClassroomJoinLinkRecoveryHttpIT on
 * PostgreSQL). The test checks the UI contract: recovery only by an explicit click in
 * Gerenciar turma, POST + CSRF without the secret in any URL or browser storage, the Home
 * shortcuts reuse the in-memory link, and legacy links guide the teacher to a new link.
 */
const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";
const TOKEN = "RECOVERABLEAAAAAAAAAAAAAAAAAAAA2";
const EXPIRES_AT = "2099-12-01T12:00:00Z";

async function expectOk(response: APIResponse, operation: string) {
  if (!response.ok()) throw new Error(`${operation} falhou (${response.status()}): ${await response.text()}`);
}

async function mockJoinLink(page: Page, recoverable: boolean) {
  const reveals: { method: string; csrf: string | undefined; url: string }[] = [];
  const requestUrls: string[] = [];
  page.on("request", (item) => requestUrls.push(item.url()));
  await page.route("**/api/student-account-invitations/capabilities", route => route.fulfill({
    status: 200, json: { classroomJoinLinksEnabled: true, autoEmailLinkEnabled: false },
  }));
  await page.route(/\/api\/classrooms\/[^/]+\/join-link$/, route => route.fulfill({
    status: 200, headers: { "Cache-Control": "no-store" }, json: {
      active: true, linkId: "l-1", createdAt: "2026-11-24T10:00:00Z", expiresAt: EXPIRES_AT, expired: false,
      requiresApproval: false, acceptedCount: 0, lastAcceptedAt: null, pendingRequests: 0, recoverable,
    },
  }));
  await page.route(/\/api\/classrooms\/[^/]+\/join-requests$/, route => route.fulfill({
    status: 200, json: { requests: [], candidates: [] },
  }));
  await page.route(/\/api\/classrooms\/[^/]+\/join-link\/reveal$/, route => {
    reveals.push({ method: route.request().method(), csrf: route.request().headers()["x-xsrf-token"], url: route.request().url() });
    return route.fulfill({
      status: 200, headers: { "Cache-Control": "no-store" },
      json: { linkId: "l-1", token: TOKEN, path: `/learn?account=1#ingresso=${TOKEN}`, expiresAt: EXPIRES_AT, requiresApproval: false },
    });
  });
  return { reveals, requestUrls };
}

async function openManagement(page: Page, classroomName: string) {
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
  // After a reload nothing is in memory: Home has no share shortcuts until an explicit recovery.
  await expect(page.getByTestId("classroom-home-share-actions")).toHaveCount(0);
  await page.getByRole("button", { name: "Gerenciar turma" }).click();
      await page.getByRole("button", { name: "Ingresso", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Link de ingresso da turma" })).toBeVisible();
}

async function browserStorage(page: Page) {
  return page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie }));
}

test.describe.serial("R-08 recuperação segura do link de ingresso", () => {
  test.use({ serviceWorkers: "block" });
  let api: APIRequestContext;
  let headers: Record<string, string>;
  let classroom: { id: string; name: string };

  test.beforeAll(async () => {
    api = await request.newContext({ baseURL: apiBaseUrl });
    const csrf = await api.get("/api/auth/csrf");
    await expectOk(csrf, "CSRF");
    headers = { "X-XSRF-TOKEN": ((await csrf.json()) as { token: string }).token };
    await expectOk(await api.post("/api/auth/login", { data: { username: teacherUsername, password: teacherPassword }, headers }), "Login");
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const created = await api.post("/api/classrooms", { data: { name: `Recuperar link ${suffix}`, code: `RL-${suffix.slice(-6)}` }, headers });
    await expectOk(created, "Turma");
    classroom = (await created.json()) as typeof classroom;
  });

  test.afterAll(async () => {
    await api.delete(`/api/classrooms/${classroom.id}`, { data: { confirmationName: classroom.name }, headers });
    await api.dispose();
  });

  test("professor recupera só por clique; segredo fica em memória e volta aos atalhos da Home", async ({ page }) => {
    const mocked = await mockJoinLink(page, true);
    await openManagement(page, classroom.name);
    expect(mocked.reveals).toHaveLength(0); // never on mount

    await page.getByTestId("join-link-recover").click();
    const field = page.locator("#fresh-join-link");
    await expect(field).toHaveValue(new RegExp(`/learn\\?account=1#ingresso=${TOKEN}$`));
    await expect(page.getByText("Link atual (visível só nesta aba)")).toBeVisible();
    expect(mocked.reveals).toHaveLength(1);
    expect(mocked.reveals[0].method).toBe("POST");
    expect(mocked.reveals[0].csrf).toBeTruthy();
    for (const url of mocked.requestUrls) expect(url).not.toContain(TOKEN);
    expect(page.url()).not.toContain(TOKEN);
    expect(await browserStorage(page)).not.toContain(TOKEN);

    // QR generated locally (no third-party request carries the token).
    await page.getByRole("button", { name: "Mostrar QR Code" }).click();
    await expect(page.locator("#manage-classroom-join-qr img")).toHaveAttribute("src", /^data:image\/png;base64,/);
    for (const url of mocked.requestUrls) expect(new URL(url).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);

    await page.getByRole("button", { name: "Voltar ao gerenciamento" }).click();
    await page.getByRole("button", { name: "Voltar para a turma" }).click();
    const shortcuts = page.getByTestId("classroom-home-share-actions");
    await expect(shortcuts.getByRole("button", { name: "Copiar link" })).toBeVisible();
    await expect(shortcuts.getByRole("button", { name: "QR Code" })).toBeVisible();
    expect(mocked.reveals).toHaveLength(1); // Home reuses memory; no second reveal

    // A reload drops the secret: Home shows no shortcuts again.
    await page.reload();
    await expect(page.getByTestId("classroom-home-share-actions")).toHaveCount(0);
    expect(await browserStorage(page)).not.toContain(TOKEN);
  });

  test("link legado (sem segredo recuperável) orienta gerar novo link e não chama reveal", async ({ page }) => {
    const mocked = await mockJoinLink(page, false);
    await openManagement(page, classroom.name);
    await expect(page.getByTestId("join-link-not-recoverable")).toContainText("gere um novo link");
    await expect(page.getByTestId("join-link-recover")).toHaveCount(0);
    expect(mocked.reveals).toHaveLength(0);
  });
});
