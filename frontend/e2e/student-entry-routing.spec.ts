import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("anonymous learner lands on authentication at /learn without the study sidebar", async ({ page }) => {
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 401 }));
  await page.route("**/api/student-account/providers", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify([{ id: "google", name: "Google", path: "/api/student-oidc/authorization/google" }]),
  }));
  await page.goto("/learn");

  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Acesse sua conta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continuar com Google" }))
    .toHaveAttribute("href", "/api/student-oidc/authorization/google");
  await expect(page.locator("aside")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Participar de uma sessão com código" }))
    .toHaveAttribute("href", "/join");
});

test("verified learner sees their study dashboard and manages the account at /learn/conta inside the shell", async ({ page }) => {
  await page.route("**/api/student-account/session", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ accountId: "11111111-1111-4111-8111-111111111111",
      studentId: "22222222-2222-4222-8222-222222222222", role: "STUDENT" }),
  }));
  await page.route("**/api/student-account/study/journeys", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));
  await page.route("**/api/student-account/classrooms", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));
  await page.route("**/api/student-account/providers", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));

  await page.goto("/learn");
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
  const sidebar = page.locator("aside");
  if (await sidebar.isVisible()) {
    const accountLink = sidebar.getByRole("link", { name: "Minha conta" });
    await expect(accountLink).toHaveAttribute("href", "/learn/conta");
    await accountLink.click();
  } else {
    const primary = page.getByRole("navigation", { name: "Navegação principal" });
    for (const name of ["Início", "Jornadas", "Arena", "Conquistas"]) {
      await expect(primary.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(primary.getByRole("link", { name: "Início" })).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
    await expect(primary.getByRole("link")).toHaveCount(4);
    const accountLink = page.getByRole("banner").getByRole("link", { name: "Minha conta", exact: true });
    await expect(accountLink).toHaveAttribute("href", "/learn/conta");
    await accountLink.click();
  }
  await expect(page).toHaveURL(/\/learn\/conta$/);
  await expect(page.getByRole("heading", { name: "Minha conta", level: 1 })).toBeVisible();
  // The account page lives in the study shell: going back to studies is the normal navigation.
  if (await sidebar.isVisible()) {
    await sidebar.getByRole("link", { name: "Início", exact: true }).click();
  } else {
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Início", exact: true }).click();
  }
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
});

test("legacy login links redirect to canonical /learn and retain OAuth failure feedback", async ({ page }) => {
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 401 }));
  await page.route("**/api/student-account/providers", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));
  await page.goto("/learn/login?error=oidc");
  await expect(page).toHaveURL(/\/learn\?account=1&error=oidc$/);
  await expect(page.getByRole("alert").filter({ hasText: "O provedor não concluiu" })).toBeVisible();
});

test("live experiences remain available at /join without a student account", async ({ page }) => {
  await page.goto("/join");
  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByRole("heading", { name: "Acesse sua conta" })).toHaveCount(0);
});

test("login Google com matrícula existente abre o Learn sem ficar em Minha conta", async ({ page }) => {
  await page.route("**/api/student-account/session", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      accountId: "11111111-1111-4111-8111-111111111111",
      studentId: "22222222-2222-4222-8222-222222222222", role: "STUDENT",
    }),
  }));
  await page.route("**/api/student-account/study/journeys", route => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));
  await page.route("**/api/student-account/capabilities", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ liveMemberJoin: false, personalLibrary: false }),
  }));
  await page.goto("/learn?connected=1");
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Minha conta" })).toHaveCount(0);
});

test("login Google com convite de outra turma mantém a confirmação explícita", async ({ page }) => {
  const token = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  await page.addInitScript((value) => sessionStorage.setItem("ramuvi:pending-join-link", value), token);
  await page.route("**/api/student-account/session", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      accountId: "11111111-1111-4111-8111-111111111111",
      studentId: "22222222-2222-4222-8222-222222222222", role: "STUDENT",
    }),
  }));
  await page.route("**/api/student-account/classrooms", route => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/student-account/classroom-links/requests", route => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/auth/csrf", route => route.fulfill({ status: 200, json: { token: "csrf-test" } }));
  await page.route("**/api/student-account/providers", route => route.fulfill({ status: 200, json: [] }));
  await page.route("**/api/student-account/classroom-links/preview", route => route.fulfill({
    status: 200, json: { classroomName: "Nova turma", expiresAt: "2026-12-30T00:00:00Z", requiresApproval: true, alreadyMember: false, pendingRequest: false },
  }));
  await page.goto("/learn?connected=1");
  await expect(page.getByRole("heading", { name: "Confirme sua turma" })).toBeVisible();
  await expect(page.getByText("Entrar na turma Nova turma com esta conta?")).toBeVisible();
  await expect(page).toHaveURL(/\/learn\?connected=1$/);
});


for (const entry of ["direct", "oauth-return", "pasted"] as const) {
  test("existing member reentry skips confirmation: " + entry, async ({ page }) => {
    const token = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    if (entry !== "direct") await page.addInitScript(value => {
      if (!sessionStorage.getItem("reentry-fixture-initialized")) {
        sessionStorage.setItem("ramuvi:pending-join-link", value);
        sessionStorage.setItem("reentry-fixture-initialized", "1");
      }
    }, token);
    await page.route("**/api/student-account/session", route => route.fulfill({ status: 200, json: {
      accountId: "11111111-1111-4111-8111-111111111111",
      studentId: "22222222-2222-4222-8222-222222222222", role: "STUDENT",
    }}));
    await page.route("**/api/student-account/classrooms", route => route.fulfill({ status: 200, json: [] }));
    await page.route("**/api/student-account/classroom-links/requests", route => route.fulfill({ status: 200, json: [] }));
    await page.route("**/api/student-account/study/journeys", route => route.fulfill({ status: 200, json: [] }));
    await page.route("**/api/student-account/capabilities", route => route.fulfill({ status: 200, json: { liveMemberJoin: false, personalLibrary: false } }));
    await page.route("**/api/auth/csrf", route => route.fulfill({ status: 200, json: { token: "csrf-test" } }));
    let previews = 0, accepts = 0;
    await page.route("**/api/student-account/classroom-links/preview", route => {
      previews++;
      return route.fulfill({ status: 200, json: { classroomName: "Turma existente", expiresAt: "2026-12-30T00:00:00Z", requiresApproval: true, alreadyMember: true, pendingRequest: false } });
    });
    await page.route("**/api/student-account/classroom-links/accept", route => {
      accepts++;
      return route.fulfill({ status: 500 });
    });
    await page.goto(entry === "direct" ? "/learn#ingresso=" + token : entry === "oauth-return" ? "/learn?connected=1" : "/learn?account=1");
    await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.getByRole("heading", { name: "Confirme sua turma" })).toHaveCount(0);
    expect(previews).toBeGreaterThan(0);
    expect(accepts).toBe(0);
    expect(await page.evaluate(() => sessionStorage.getItem("ramuvi:pending-join-link"))).toBeNull();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
    expect(accepts).toBe(0);
  });
}

test("I4.R1: mobile Learn keeps four destinations and only shows contextual Library when enabled", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  let personalLibrary = true;
  await page.route("**/api/student-account/session", route => route.fulfill({ json: {
    accountId: "11111111-1111-4111-8111-111111111111",
    studentId: "22222222-2222-4222-8222-222222222222", role: "STUDENT",
  } }));
  await page.route("**/api/student-account/study/journeys", route => route.fulfill({ json: [] }));
  await page.route("**/api/student-account/classrooms", route => route.fulfill({ json: [] }));
  await page.route("**/api/student-account/providers", route => route.fulfill({ json: [] }));
  await page.route("**/api/student-account/capabilities", route => route.fulfill({ json: { liveMemberJoin: false, personalLibrary } }));
  await page.route("**/api/student-account/library/items", route => route.fulfill({ json: [] }));
  await page.goto("/learn");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav.getByRole("link")).toHaveCount(4);
  await expect(nav.getByRole("link", { name: "Início", exact: true })).toHaveAttribute("aria-current", "page");
  const library = page.getByRole("main").getByRole("link", { name: /Minha Biblioteca/ });
  await expect(library).toBeVisible();
  await nav.getByRole("link", { name: "Jornadas", exact: true }).click();
  await expect(page).toHaveURL(/\/learn\/journeys$/);
  await expect(nav.getByRole("link", { name: "Jornadas", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(library).toBeVisible();
  await library.click();
  await expect(page).toHaveURL(/\/learn\/library$/);
  await expect(page.getByTestId("my-library-empty")).toBeVisible();
  await expect(nav.getByRole("link")).toHaveCount(4);
  const layout = await nav.evaluate(el => ({
    bottom: el.getBoundingClientRect().bottom,
    viewport: window.innerHeight,
    horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    paddingBottom: parseFloat(getComputedStyle(el.parentElement!).paddingBottom),
    height: el.getBoundingClientRect().height,
    widths: Array.from(el.querySelectorAll("a"), link => link.getBoundingClientRect().width),
  }));
  expect(Math.abs(layout.bottom - layout.viewport)).toBeLessThanOrEqual(2);
  expect(layout.horizontalOverflow).toBeLessThanOrEqual(2);
  expect(layout.paddingBottom).toBeGreaterThanOrEqual(layout.height - 1);
  expect(Math.min(...layout.widths)).toBeGreaterThanOrEqual(48);
  await nav.getByRole("link", { name: "Arena", exact: true }).click();
  await expect(page).toHaveURL(/\/learn\/live$/);
  await expect(nav.getByRole("link", { name: "Arena", exact: true })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Conquistas", exact: true }).click();
  await expect(page).toHaveURL(/\/learn\/achievements$/);
  await expect(nav.getByRole("link", { name: "Conquistas", exact: true })).toHaveAttribute("aria-current", "page");
  personalLibrary = false;
  await page.goto("/learn");
  await expect(page.getByRole("heading", { name: "Seu espaço de estudo" })).toBeVisible();
  await expect(library).toHaveCount(0);
  await nav.getByRole("link", { name: "Jornadas", exact: true }).click();
  await expect(page).toHaveURL(/\/learn\/journeys$/);
  await expect(library).toHaveCount(0);
});
