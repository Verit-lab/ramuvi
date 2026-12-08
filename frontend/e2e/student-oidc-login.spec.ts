import { expect, test } from "@playwright/test";

// API responses in these focused browser tests are mocked at the page network
// layer. PWA service workers may intercept requests before Playwright routes.
test.use({ serviceWorkers: "block" });

test("v0.12 / I1: aluno mantém ingresso por código quando OIDC está desligado", async ({ page }) => {
  await page.route("**/api/student-account/providers", async (route) => {
    await route.fulfill({ status: 404 });
  });
  await page.route("**/api/student-account/session", async (route) => {
    await route.fulfill({ status: 401 });
  });
  await page.goto("/learn");
  await expect(page.getByRole("heading", { name: "Acesse sua conta" })).toBeVisible();
  await expect(page.getByText("O acesso por conta ainda não foi habilitado")).toBeVisible();
  await expect(page.getByRole("link", { name: "Participar de uma sessão com código" }))
    .toHaveAttribute("href", "/join");
});

test("v0.12 / I1: login OIDC usa apenas links de provedores conhecidos", async ({ page }) => {
  await page.route("**/api/student-account/providers", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        { id: "google", name: "Google", path: "/api/student-oidc/authorization/google" },
        { id: "microsoft", name: "Microsoft", path: "https://phish.example/steal" },
      ]),
    });
  });
  await page.route("**/api/student-account/session", async (route) => {
    await route.fulfill({ status: 401 });
  });
  await page.goto("/learn");
  await expect(page.getByRole("link", { name: "Continuar com Google" }))
    .toHaveAttribute("href", "/api/student-oidc/authorization/google");
  await expect(page.getByRole("link", { name: "Continuar com Microsoft" })).toHaveCount(0);
});

test("Microsoft institucional: exibe somente o provedor configurado e mantém ingresso por código", async ({ page }) => {
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 401 }));
  await page.route("**/api/student-account/providers", route => route.fulfill({
    status: 200, json: [{ id: "microsoft", name: "Microsoft", path: "/api/student-oidc/authorization/microsoft" }],
  }));
  await page.goto("/learn");
  await expect(page.getByRole("link", { name: "Continuar com Microsoft" }))
    .toHaveAttribute("href", "/api/student-oidc/authorization/microsoft");
  await expect(page.getByRole("link", { name: "Continuar com Google" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Participar de uma sessão com código" }))
    .toHaveAttribute("href", "/join");
});

test("v0.12 / I1: conta verificada não libera matrícula sem convite", async ({ page }) => {
  await page.route("**/api/student-account/providers", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
  await page.route("**/api/student-account/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        accountId: "11111111-1111-4111-8111-111111111111",
        studentId: null,
        role: "STUDENT",
      }),
    });
  });
  await page.goto("/learn");
  await expect(page.getByText("Conta verificada. Abra o link de ingresso da turma")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair desta conta" })).toBeVisible();
});

test("v0.12 / I2: resgate usa POST, limpa token e revela apenas as turmas ativas", async ({ page }) => {
  const token = "A".repeat(43);
  let claimed = false;
  await page.route("**/api/student-account/providers", async (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/api/student-account/session", async (route) =>
    route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ accountId: "11111111-1111-4111-8111-111111111111",
        studentId: claimed ? "22222222-2222-4222-8222-222222222222" : null, role: "STUDENT" }),
    }));
  await page.route("**/api/student-account/classrooms", async (route) =>
    route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify(claimed ? [
        { enrollmentId: "a", classroomId: "c", classroomName: "Banco de Dados", studentStudyAccessEnabled: true },
        { enrollmentId: "b", classroomId: "d", classroomName: "Redes", studentStudyAccessEnabled: false },
      ] : []),
    }));
  await page.route("**/api/auth/csrf", async (route) =>
    route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ token: "csrf-for-test" }) }));
  await page.route("**/api/student-account/enrollments/claim", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().url()).not.toContain(token);
    expect(route.request().postDataJSON()).toEqual({ token });
    expect(route.request().headers()["x-xsrf-token"]).toBe("csrf-for-test");
    claimed = true;
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ studentId: "22222222-2222-4222-8222-222222222222",
        enrollmentId: "a", classroomId: "c", classroomName: "Banco de Dados" }),
    });
  });

  await page.goto("/learn");
  await page.getByText("Tenho um convite individual do professor").click(); // exceção, recolhida
  const input = page.getByRole("textbox", { name: "Código individual do convite" });
  await expect(input).toBeVisible();
  await input.fill(token);
  await page.getByRole("button", { name: "Vincular matrícula" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Convite confirmado" })).toBeVisible();
  await expect(page.getByText("Banco de Dados", { exact: true })).toBeVisible();
  await expect(page.getByText("Redes", { exact: true })).toBeVisible();
  await expect(input).toHaveCount(0); // the redeemed invitation form is gone, not just cleared
  expect(page.url()).not.toContain(token);
  expect(await page.evaluate((code) =>
    JSON.stringify({ session: { ...sessionStorage }, local: { ...localStorage } }).includes(code),
    token)).toBe(false);
});

test("v0.12 / I2: flag desligada não oferece resgate nem oculta a entrada por código", async ({ page }) => {
  await page.route("**/api/student-account/providers", async (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/api/student-account/session", async (route) =>
    route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ accountId: "11111111-1111-4111-8111-111111111111",
        studentId: null, role: "STUDENT" }) }));
  await page.route("**/api/student-account/classrooms", async (route) =>
    route.fulfill({ status: 404 }));
  await page.goto("/learn");
  await expect(page.getByText("O vínculo de matrícula ainda não foi habilitado")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Código individual do convite" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Participar de uma sessão com código" }))
    .toHaveAttribute("href", "/join");
});

test("a conta Google apresenta nome e e-mail verificado sem inventar matrícula", async ({ page }) => {
  await page.route("**/api/student-account/access-methods", route => route.fulfill({ status: 404 }));
  await page.route("**/api/student-account/session", route => route.fulfill({
    status: 200, json: {
      accountId: "11111111-1111-4111-8111-111111111111", studentId: null,
      role: "STUDENT", displayName: "Ana Costa", email: "ana@example.test",
      emailVerified: true, provider: "google",
    },
  }));
  await page.route("**/api/student-account/providers", route => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/student-account/classrooms", route => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/student-account/classroom-links/requests", route => route.fulfill({ status: 200, json: [] }));
  await page.goto("/learn/conta");
  await expect(page.getByRole("region", { name: "Conta de acesso" })).toContainText("Ana Costa");
  await expect(page.getByRole("region", { name: "Conta de acesso" })).toContainText("ana@example.test");
  await expect(page.getByRole("heading", { name: "Minhas turmas" })).toBeVisible();
  await expect(page.getByText("Nenhuma turma ativa foi encontrada para esta conta.")).toBeVisible();
});

test("e-mail sem confirmação no provedor não aparece como verificado", async ({ page }) => {
  // An authenticated fixture must include the account-scoped identity read model.
  await page.route("**/api/student-account/access-methods", route => route.fulfill({ json: {
    accountId: "11111111-1111-4111-8111-111111111111",
    methods: [{ provider: "google", active: true, current: true, linkedAt: "2026-01-01T00:00:00Z" }],
    canLink: false, canRemove: false,
  } }));
  await page.route("**/api/student-account/session", route => route.fulfill({
    status: 200, json: {
      accountId: "11111111-1111-4111-8111-111111111111", studentId: null,
      role: "STUDENT", displayName: "Ana Costa", email: null,
      emailVerified: false, provider: "google",
    },
  }));
  await page.route("**/api/student-account/providers", route => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/student-account/classrooms", route => route.fulfill({ status: 200, json: [] }));
  await page.goto("/learn/conta");
  await expect(page.getByRole("region", { name: "Conta de acesso" })).toContainText("Não disponibilizado como verificado");
  await expect(page.getByRole("region", { name: "Conta de acesso" })).not.toContainText("ana@example.test");
});

test("painel Learn dá boas-vindas à identidade vinculada sem revelar dados de outra conta", async ({ page }) => {
  await page.route("**/api/student-account/session", route => route.fulfill({
    status: 200, json: {
      accountId: "11111111-1111-4111-8111-111111111111",
      studentId: "22222222-2222-4222-8222-222222222222", role: "STUDENT",
      displayName: "Ana Costa", email: "ana@example.test", emailVerified: true, provider: "google",
    },
  }));
  await page.route("**/api/student-account/study/journeys", route => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/student-account/capabilities", route => route.fulfill({ status: 200, json: {} }));
  await page.goto("/learn?connected=1");
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByText("Olá, Ana Costa.")).toBeVisible();
  await expect(page.getByText("ana@example.test")).toHaveCount(0); // account detail only
});
