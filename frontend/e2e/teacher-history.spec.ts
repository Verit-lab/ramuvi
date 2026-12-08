import { expect, request, test, type APIResponse, type Page } from "./fixtures";

// rc.8: the teacher area is one page; the open screen is mirrored in the URL so
// the browser (and installed PWA) "back" returns to the previous screen.

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function expectOk(response: APIResponse, operation: string) {
  if (!response.ok()) {
    throw new Error(`${operation} falhou (${response.status()}): ${await response.text()}`);
  }
}

async function createClassroom() {
  const api = await request.newContext({ baseURL: apiBaseUrl });
  const csrf = await api.get("/api/auth/csrf");
  await expectOk(csrf, "Token CSRF E2E");
  const { token } = (await csrf.json()) as { token: string };
  const headers = { "X-XSRF-TOKEN": token };
  await expectOk(
    await api.post("/api/auth/login", {
      headers,
      data: { username: teacherUsername, password: teacherPassword },
    }),
    "Login E2E",
  );
  const suffix = Date.now().toString(36);
  const response = await api.post("/api/classrooms", {
    headers,
    data: { name: `Histórico ${suffix}`, code: `HIS-${suffix.slice(-5)}` },
  });
  await expectOk(response, "Criação da turma");
  const classroom = (await response.json()) as { id: string; name: string };
  return {
    classroom,
    dispose: async () => {
      await api.delete(`/api/classrooms/${classroom.id}`, { headers, data: { confirmationName: classroom.name } });
      await api.dispose();
    },
  };
}

// `targetPath` lets a test land directly on its screen, avoiding an
// intermediate dashboard load whose async work would race the next goto.
async function login(page: Page, targetPath = "/teach") {
  const csrf = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
  await expectOk(csrf, "Token CSRF navegador");
  const { token } = (await csrf.json()) as { token: string };
  await expectOk(
    await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
      headers: { "X-XSRF-TOKEN": token },
      data: { username: teacherUsername, password: teacherPassword },
    }),
    "Login navegador",
  );
  await page.goto(targetPath);
  if (targetPath === "/teach") {
    await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible({ timeout: 10_000 });
  }
}

test("back and reload follow the teacher's screens instead of leaving the app", async ({ page }) => {
  const fixture = await createClassroom();
  try {
    await login(page);
    const nav = page.getByRole("navigation", { name: "Navegação global" });

    await nav.getByRole("button", { name: "Biblioteca" }).click();
    await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
    await expect(page).toHaveURL(/\?tela=biblioteca$/);

    await page.goBack();
    await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/teach$/);

    await page.locator("article.overview-class-card").filter({ hasText: fixture.classroom.name }).click();
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
    // Require the home history entry before navigation to another tab.
    await expect(page).toHaveURL(new RegExp(`tela=turma&turma=${fixture.classroom.id}$`));
    await page.locator(".classroom-section-tab").filter({ hasText: "Jornadas" }).click();
    await expect(page).toHaveURL(new RegExp(`tela=turma&turma=${fixture.classroom.id}&aba=jornadas`));

    const historyLengthBeforeReload = await page.evaluate(() => window.history.length);
    await page.reload();
    await expect(page.locator('.classroom-section-tab[aria-selected="true"]')).toContainText("Jornadas");
    // Reloading an existing screen is not a new navigation.
    expect(await page.evaluate(() => window.history.length)).toBe(historyLengthBeforeReload);
    const documentTimeOrigin=await page.evaluate(()=>performance.timeOrigin);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`tela=turma&turma=${fixture.classroom.id}$`));
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();

    await page.goForward();
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
    // Traversals must restore screens in the same document, not race a full reload.
    expect(await page.evaluate(()=>performance.timeOrigin)).toBe(documentTimeOrigin);
  } finally {
    await fixture.dispose();
  }
});

test("Journey creation is a screen of its own that back and reload respect", async ({ page }) => {
  const fixture = await createClassroom();
  try {
    await login(page, `/teach?tela=turma&turma=${fixture.classroom.id}&aba=jornadas`);
    const newJourney = page.getByRole("button", { name: "+ Nova jornada" });
    await expect(newJourney).toBeVisible({ timeout: 10_000 });
    await newJourney.click();
    const heading = page.getByRole("heading", { name: "Como você quer começar?" });
    await expect(heading).toBeVisible();
    await expect(page).toHaveURL(/aba=jornadas&jornada=nova$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Esc no longer throws the screen away.
    await page.keyboard.press("Escape");
    await expect(heading).toBeVisible();

    await page.reload();
    await expect(heading).toBeVisible();

    await page.goBack();
    await expect(page.getByRole("button", { name: "+ Nova jornada" })).toBeVisible();
    await expect(page).toHaveURL(/aba=jornadas$/);
    await page.goForward();
    await expect(heading).toBeVisible();

    await page.getByRole("button", { name: /Criar jornada/ }).click();
    await expect(page.getByRole("heading", { name: "Nova jornada" })).toBeVisible();
    await expect(page).toHaveURL(/aba=jornadas$/);
  } finally {
    await fixture.dispose();
  }
});

test.describe("Journey catalogue failure", () => {
  // Only the deliberate 503 below is an expected browser error, and only here.
  test.use({ allowedBrowserErrors: [/Failed to load resource: the server responded with a status of 503/] });

  test("a failed catalogue load shows an error and recovers on retry", async ({ page }) => {
    const fixture = await createClassroom();
    try {
      let unavailable = true;
      let failedRequests = 0;
      await page.route(
        (url) => url.pathname === "/api/journeys" && url.searchParams.get("classroomId") === fixture.classroom.id,
        async (route) => {
          if (unavailable && route.request().method() === "GET") {
            failedRequests += 1;
            await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Indisponível" }) });
            return;
          }
          await route.continue();
        },
      );
      await login(page, `/teach?tela=turma&turma=${fixture.classroom.id}&aba=jornadas`);
      const catalog = page.getByRole("complementary", { name: "Jornadas da turma" });
      const alert = catalog.getByRole("alert");
      await expect(alert).toContainText("Não foi possível carregar as jornadas", { timeout: 10_000 });
      await expect(catalog.getByRole("searchbox", { name: "Buscar jornadas" })).toBeDisabled();

      // The classroom shell also reads the list for visibility. Keep the
      // endpoint unavailable until the user explicitly requests recovery.
      expect(failedRequests).toBeGreaterThan(0);
      unavailable = false;
      await alert.getByRole("button", { name: "Tentar novamente" }).click();
      await expect(alert).toHaveCount(0);
      await expect(catalog.getByText(`Nenhuma jornada criada para ${fixture.classroom.name}.`)).toBeVisible();
      await expect(catalog.getByRole("searchbox", { name: "Buscar jornadas" })).toBeEnabled();
    } finally {
      await fixture.dispose();
    }
  });
});

test("a link to a classroom that no longer exists falls back to the classroom list", async ({ page }) => {
  await login(page);
  await page.goto("/teach?tela=turma&turma=00000000-0000-0000-0000-000000000000&aba=jornadas");
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/teach$/);
});

test("the classroom history is one chronological feed with XP and conduction filters", async ({ page }) => {
  const fixture = await createClassroom();
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, `/teach?tela=turma&turma=${fixture.classroom.id}&aba=historico`);
    const history = page.getByRole("region", { name: "Histórico da turma" });
    await expect(history).toBeVisible();
    await expect(page.getByRole("heading", { name: "Histórico", exact:true })).toBeVisible();
    const filters = history.getByRole("group", { name: "Filtrar eventos do histórico" });
    await expect(filters.getByRole("button", { name: /Tudo/ })).toHaveAttribute("aria-pressed", "true");
    await filters.getByRole("button", { name: /^XP / }).click();
    await expect(filters.getByRole("button", { name: /^XP / })).toHaveAttribute("aria-pressed", "true");
    await expect(history.getByText("Ainda não há lançamentos de XP.")).toBeVisible();
    await filters.getByRole("button", { name: /^Dinâmicas / }).click();
    await expect(history.getByText("Ainda não há ações registradas nesta turma.")).toBeVisible();
    const search = history.getByRole("searchbox", { name: "Buscar no histórico" });
    await expect(search).toBeVisible();
    const desktopSearch = await search.boundingBox();
    const desktopFilters = await filters.boundingBox();
    expect(desktopSearch).not.toBeNull();
    expect(desktopFilters).not.toBeNull();
    if (desktopSearch && desktopFilters) {
      expect(desktopSearch.x + desktopSearch.width).toBeLessThanOrEqual(desktopFilters.x + 2);
      expect(Math.abs(desktopSearch.y + desktopSearch.height/2 - desktopFilters.y - desktopFilters.height/2)).toBeLessThanOrEqual(3);
    }
    await search.fill("busca preservada");
    await search.focus();
    const originalInput = await search.elementHandle();
    expect(originalInput).not.toBeNull();
    const management = page.locator(".classroom-management-page");
    for (const width of [390, 1440, 768, 1366, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(management).toHaveAttribute("data-management-layout", width >= 1200 ? "wide" : "compact");
      await expect(search).toBeVisible();
      await expect(search).toHaveValue("busca preservada");
      await expect(search).toBeFocused();
      expect(await originalInput!.evaluate(el => el.isConnected)).toBe(true);
      await expect(filters.getByRole("button", { name: /^Dinâmicas / })).toHaveAttribute("aria-pressed", "true");
      const currentSearch = await search.boundingBox();
      const currentFilters = await filters.boundingBox();
      expect(currentSearch).not.toBeNull();
      expect(currentFilters).not.toBeNull();
      if (currentSearch && currentFilters) {
        if (width <= 980) expect(currentSearch.y + currentSearch.height).toBeLessThanOrEqual(currentFilters.y + 2);
        else expect(currentSearch.x + currentSearch.width).toBeLessThanOrEqual(currentFilters.x + 2);
      }
    }
    await originalInput!.dispose();
    await search.fill("");
    await expect(history.getByRole("button", { name: /Atualizar eventos/ })).toBeEnabled();
    await filters.getByRole("button", { name: /Tudo/ }).click();
    await expect(history.getByText("Nenhum evento foi registrado nesta turma.")).toBeVisible();
  } finally {
    await fixture.dispose();
  }
});
