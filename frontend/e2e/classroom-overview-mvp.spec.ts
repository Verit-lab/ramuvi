import {
  expect,
  request,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "./fixtures";

type ClassroomView = {
  id: string;
  name: string;
  code: string | null;
  active: boolean;
  themeIcon: string;
};

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

const viewports = [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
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

async function createClassroom(
  api: APIRequestContext,
  csrfHeaders: Record<string, string>,
  name: string,
  code: string,
  active = true,
) {
  const response = await api.post("/api/classrooms", {
    data: { name, code },
    headers: csrfHeaders,
  });
  await expectOk(response, "Criação da turma");
  const classroom = (await response.json()) as ClassroomView;

  if (!active) {
    const update = await api.put(`/api/classrooms/${classroom.id}`, {
      data: {
        name: classroom.name,
        code: classroom.code,
        active: false,
        studentStudyAccessEnabled: false,
      },
      headers: csrfHeaders,
    });
    await expectOk(update, "Inativação da turma");
    return (await update.json()) as ClassroomView;
  }

  return classroom;
}

async function removeClassroom(
  api: APIRequestContext,
  csrfHeaders: Record<string, string>,
  classroom: ClassroomView | undefined,
) {
  if (!classroom) return;
  const response = await api.delete(`/api/classrooms/${classroom.id}`, {
    data: { confirmationName: classroom.name },
    headers: csrfHeaders,
  });
  if (!response.ok() && response.status() !== 404) {
    throw new Error(`Limpeza da turma falhou (${response.status()}): ${await response.text()}`);
  }
}

async function login(page: Page) {
  const csrfResponse = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
  await expectOk(csrfResponse, "Token CSRF do navegador");
  const { token } = (await csrfResponse.json()) as { token: string };
  const loginResponse = await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
    headers: { "X-XSRF-TOKEN": token },
    data: { username: teacherUsername, password: teacherPassword },
  });
  await expectOk(loginResponse, "Login do navegador");
  await page.goto("/teach");
  await expect(page.getByRole("heading", { name: "Suas turmas" })).toBeVisible({ timeout: 10_000 });
}

async function setThemeAndReload(page: Page, theme: "dark" | "light") {
  await page.evaluate((nextTheme) => {
    window.localStorage.setItem("arena-dev-theme", nextTheme);
  }, theme);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.getByRole("heading", { name: "Suas turmas" })).toBeVisible();
}

test.describe("Classroom overview MVP contract", () => {
  let api: APIRequestContext;
  let csrfHeaders: Record<string, string>;
  let activeClassroom: ClassroomView;
  let inactiveClassroom: ClassroomView;

  test.beforeAll(async () => {
    const authenticated = await authenticatedApi();
    api = authenticated.api;
    csrfHeaders = authenticated.csrfHeaders;
    const suffix = Date.now().toString(36);
    activeClassroom = await createClassroom(
      api,
      csrfHeaders,
      `MVP Turmas Ativa ${suffix} · Aprendizagem Profissional em Serviços de Vigilância`,
      `MVP-A-${suffix.slice(-4)}`,
    );
    inactiveClassroom = await createClassroom(
      api,
      csrfHeaders,
      `MVP Turmas Inativa ${suffix}`,
      `MVP-I-${suffix.slice(-4)}`,
      false,
    );
  });

  test.afterAll(async () => {
    await removeClassroom(api, csrfHeaders, activeClassroom);
    await removeClassroom(api, csrfHeaders, inactiveClassroom);
    await api?.dispose();
  });

  test("keeps Biblioteca as global navigation and preserves the classroom workflow", async ({ page }) => {
    await login(page);

    const navigation = page.getByRole("navigation", { name: "Navegação global" });
    await expect(
      navigation.getByRole("button", { name: "Turmas" }),
    ).toHaveAttribute("aria-current", "page");

    await navigation.getByRole("button", { name: "Biblioteca" }).click();
    await expect(page.getByRole("heading", { name: "Seus materiais" })).toBeVisible();
    await expect(
      navigation.getByRole("button", { name: "Biblioteca" }),
    ).toHaveAttribute("aria-current", "page");

    await navigation.getByRole("button", { name: "Turmas" }).click();
    await expect(page.getByRole("heading", { name: "Suas turmas" })).toBeVisible();

    const search = page.getByLabel("Buscar turma por nome ou código");
    await search.fill(activeClassroom.name);
    await expect(page.getByTestId("classroom-overview-card")).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: `Abrir turma ${activeClassroom.name}` }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await page.getByRole("button", { name: /Inativas/ }).click();
    await expect(
      page.getByRole("button", { name: `Abrir turma ${inactiveClassroom.name}` }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Abrir turma ${activeClassroom.name}` }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: /Todas/ }).click();
    await page
      .getByRole("button", { name: `Abrir turma ${activeClassroom.name}` })
      .click();
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();

    await navigation.getByRole("button", { name: "Turmas" }).click();
    await expect(page.getByRole("heading", { name: "Suas turmas" })).toBeVisible();

    const selectedCard = page.getByTestId("classroom-overview-card").filter({ hasText: activeClassroom.name });
    await expect(selectedCard).toHaveClass(/selected/);
    expect(await selectedCard.evaluate(element => getComputedStyle(element, "::before").content)).toBe("none");
    await expect(selectedCard.getByRole("button")).toHaveCount(1);

    const [metricsBox, gridBox] = await Promise.all([
      page.locator(".overview-metrics").boundingBox(),
      page.locator(".classroom-card-grid").boundingBox(),
    ]);
    expect(metricsBox).not.toBeNull();
    expect(gridBox).not.toBeNull();
    if (metricsBox && gridBox) {
      expect(Math.abs(metricsBox.x - gridBox.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(metricsBox.width - gridBox.width)).toBeLessThanOrEqual(1);
    }
  });

  test("management remains reachable for active and inactive classrooms without card menu", async ({ page }) => {
    await login(page);
    for (const classroom of [activeClassroom, inactiveClassroom]) {
      const card = page.getByTestId("classroom-overview-card").filter({ hasText: classroom.name });
      await expect(card.getByRole("button")).toHaveCount(1);
      await expect(card.getByRole("button", { name: /Ações de/ })).toHaveCount(0);
      await card.getByRole("button", { name: `Abrir turma ${classroom.name}` }).click();
      await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
      await page.getByRole("button", { name: "Gerenciar turma", exact: true }).first().click();
      await expect(page.getByRole("textbox", { name: "Nome da turma" })).toHaveValue(classroom.name);
      const lifecycle = page.locator("#classroom-settings-lifecycle");
      await expect(lifecycle.getByRole("button", { name: classroom.active ? "Arquivar turma" : "Reativar turma", exact: true })).toBeVisible();
      await expect(page.locator("#classroom-settings-danger").getByRole("button", { name: "Excluir esta turma" })).toBeVisible();
      await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Turmas" }).click();
      await expect(page.getByRole("heading", { name: "Suas turmas" })).toBeVisible();
    }
  });

  test("survives every target breakpoint and both themes without overflow", async ({ page }, testInfo) => {
    // Twelve full navigations across mobile, tablet and ultrawide: allow fixture loading
    // without relaxing the individual visibility/geometry assertions.
    test.setTimeout(120_000);
    await page.setViewportSize(viewports[0]);
    await login(page);

    for (const theme of ["dark", "light"] as const) {
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        await setThemeAndReload(page, theme);

        const navigation = page.getByRole("navigation", { name: "Navegação global" });
        await expect(
          navigation.getByRole("button", { name: "Turmas" }),
        ).toBeVisible();
        await expect(
          navigation.getByRole("button", { name: "Biblioteca" }),
        ).toBeVisible();

        const overflow = await page.evaluate(
          () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
        );
        expect(
          overflow,
          `overflow horizontal em ${viewport.width}x${viewport.height} / ${theme}`,
        ).toBeLessThanOrEqual(1);

        const firstCard = page.getByTestId("classroom-overview-card").first();
        if (await firstCard.isVisible()) {
          const box = await firstCard.boundingBox();
          expect(box).not.toBeNull();
          if (box && viewport.width >= 768) {
            expect(
              box.width,
              `card excessivamente largo em ${viewport.width}px / ${theme}`,
            ).toBeLessThanOrEqual(672);
          }
        }

        if (viewport.width === 2560) {
          const cards = page.getByTestId("classroom-overview-card");
          if (await cards.count() >= 4) {
            const rowBoxes = await Promise.all(Array.from({ length: 4 }, (_, index) => cards.nth(index).boundingBox()));
            const firstRowY = rowBoxes[0]?.y;
            expect(firstRowY).toBeDefined();
            for (const box of rowBoxes.slice(0, 3)) {
              expect(box).not.toBeNull();
              if (box && firstRowY !== undefined) expect(Math.abs(box.y - firstRowY)).toBeLessThanOrEqual(1);
            }
            if (rowBoxes[3] && firstRowY !== undefined) expect(rowBoxes[3].y).toBeGreaterThan(firstRowY + 1);
          }
        }

        if (viewport.width >= 768) {
          const trigger = page.getByRole("button", { name: "Abrir menu do professor" });
          await trigger.click();
          const menu = page.getByRole("menu");
          await expect(menu.getByText(teacherUsername, { exact: true })).toBeVisible();
          const menuBox = await menu.boundingBox();
          const triggerBox = await trigger.boundingBox();
          expect(menuBox && triggerBox).toBeTruthy();
          if (menuBox && triggerBox) {
            // The approved menu is anchored below the avatar, not lateral.
            expect(menuBox.x).toBeGreaterThanOrEqual(0);
            expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width + 1);
            expect(menuBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height - 1);
            expect(Math.abs(menuBox.x + menuBox.width - triggerBox.x - triggerBox.width)).toBeLessThanOrEqual(2);
            expect(Math.abs(triggerBox.width - triggerBox.height)).toBeLessThanOrEqual(1);
            expect(triggerBox.height).toBeGreaterThanOrEqual(44);
          }
          await menu.getByRole("menuitem", { name: "Configurações" }).focus();
          await page.keyboard.press("ArrowDown");
          await expect(menu.getByRole("menuitem", { name: "Sair" })).toBeFocused();
          await page.keyboard.press("Escape");
          await expect(menu).toHaveCount(0);
          await expect(trigger).toBeFocused();
          // After dismissing a transient overlay the underlying CTA receives clicks.
          await page.getByRole("button", { name: "+ Nova turma" }).click({ trial: true });

        }

        if (viewport.width === 1440) {
          const card = page.getByTestId("classroom-overview-card").filter({ hasText: activeClassroom.name });
          const visual = await card.evaluate(el => {
            const rect = (s: string) => el.querySelector(s)!.getBoundingClientRect();
            const arc = rect(".overview-class-card-arcs"), outer = el.getBoundingClientRect();
            const title = rect(".overview-class-title"), arrow = rect(".overview-class-card-arrow");
            const footer = el.querySelector(".overview-class-card-foot")!;
            return { arcCoverage: arc.width / outer.width, titleSize: parseFloat(getComputedStyle(el.querySelector(".overview-class-title")!).fontSize),
              arrow: arrow.width, lateral: arrow.left >= title.right - 1, footerBackground: getComputedStyle(footer).backgroundColor, height: outer.height };
          });
          expect(visual.arcCoverage).toBeGreaterThan(.98);
          expect(visual.titleSize).toBeGreaterThanOrEqual(18);
          expect(visual.arrow).toBeGreaterThanOrEqual(60);
          expect(visual.lateral).toBe(true);
          expect(visual.footerBackground).toBe("rgba(0, 0, 0, 0)");
          expect(visual.height).toBeGreaterThanOrEqual(192);
          await card.screenshot({path: testInfo.outputPath(`signature-v2-${theme}-desktop.png`), scale: "css"});
          await page.screenshot({
            path: `test-results/classroom-overview-${theme}-1440.png`,
            fullPage: true,
          });
        }
      }
    }
  });

  test("iOS: topbar remains one row and status filters use three equal columns", async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await login(page);
    for (const width of [320, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
        const header = rect(".contextual-topbar");
        const brand = rect(".contextual-topbar .topbar-brand");
        const navigation = rect(".contextual-topbar .topbar-global-nav");
        const profile = rect(".contextual-topbar .topbar-profile");
        const buttons = [...document.querySelectorAll<HTMLElement>(".overview-toolbar-main .segmented-control button")]
          .map(button => button.getBoundingClientRect());
        const firstCard = rect(".overview-class-card");
        const button = rect(".overview-class-card-open");
        return {
          headerHeight: header.height,
          profileCentered: Math.abs(profile.top + profile.height / 2 - brand.top - brand.height / 2),
          navigationCentered: Math.abs(navigation.top + navigation.height / 2 - brand.top - brand.height / 2),
          profileRightGap: header.right - profile.right,
          filtersOneRow: buttons.every(entry => Math.abs(entry.top - buttons[0].top) < 2),
          firstCardHeight: firstCard.height,
          cardTouchTarget: button.height,
          documentOverflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(layout.headerHeight, `header wrapped at ${width}px`).toBeLessThanOrEqual(92);
      expect(layout.profileCentered, `profile misaligned at ${width}px`).toBeLessThanOrEqual(3);
      expect(layout.navigationCentered, `global menu misaligned at ${width}px`).toBeLessThanOrEqual(3);
      expect(layout.profileRightGap, `profile not right-aligned at ${width}px`).toBeGreaterThanOrEqual(-1);
      expect(layout.profileRightGap).toBeLessThanOrEqual(18);
      expect(layout.filtersOneRow, `filters wrapped at ${width}px`).toBe(true);
      // Signature v2 includes a full-width title, metadata and session row.
      expect(layout.firstCardHeight, `card has excess whitespace at ${width}px`).toBeLessThanOrEqual(320);
      expect(layout.cardTouchTarget).toBeGreaterThanOrEqual(44);
      const card = page.getByTestId("classroom-overview-card").filter({ hasText: activeClassroom.name });
      const geometry = await card.evaluate(el => {
        const r = (s: string) => el.querySelector(s)!.getBoundingClientRect();
        const title = r(".overview-class-title"), kicker = r(".overview-class-kicker"), arrow = r(".overview-class-card-arrow"), meta = r(".overview-class-meta");
        return { titleBelow: title.top >= kicker.bottom, arrowBelow: arrow.top >= meta.bottom, arrowWidth: arrow.width };
      });
      expect(geometry.titleBelow).toBe(true);
      expect(geometry.arrowBelow).toBe(true);
      expect(geometry.arrowWidth).toBeGreaterThanOrEqual(60);
      if (width === 390) await card.screenshot({path: testInfo.outputPath("signature-v2-mobile.png"), scale: "css"});
      await expect(card.getByRole("button")).toHaveCount(1);
      await page.locator('.contextual-topbar button[aria-label="Abrir menu do professor"]').click();
      const profileMenu = page.getByRole("menu");
      await expect(profileMenu.getByRole("menuitem", { name: /Configurações/ })).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect(profileMenu).toHaveCount(0);
      expect(layout.documentOverflow).toBeLessThanOrEqual(1);
      await testInfo.attach(`dashboard-mobile-${width}`, {
        body: await page.screenshot(), contentType: "image/png",
      });
    }
  });

  test("Form modal: X has standard hit target and final step has only one navigation action", async ({ page }) => {
    test.setTimeout(70_000);
    const classroomName = `Modal UI ${Date.now().toString(36)}`;
    let created: ClassroomView | undefined;
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await login(page);
      await page.getByRole("button", { name: /Nova turma/ }).click();
      const dialog = page.getByRole("dialog", { name: "Nova turma" });
      const close = dialog.getByRole("button", { name: "Fechar nova turma" });
      await expect(close).toBeFocused();
      const box = await close.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
      await page.keyboard.press("Shift+Tab");
      await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      await dialog.getByLabel("Nome da turma").fill(classroomName);
      const category = dialog.getByLabel("Categoria visual");
      await expect(category).toHaveValue("project");
      await expect(dialog.getByText("Ícone: Projetos")).toBeVisible();
      await category.selectOption("database");
      await expect(dialog.getByText("Ícone: Dados")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

      await dialog.getByRole("button", { name: "Criar e continuar" }).click();
      await expect(dialog.getByRole("button", { name: "Abrir turma" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Concluir por enquanto" })).toHaveCount(0);
      const response = await api.get("/api/classrooms?includeInactive=true");
      await expectOk(response, "Listar turmas criadas pelo teste de modal");
      created = (await response.json() as ClassroomView[]).find((row) => row.name === classroomName);
      expect(created).toBeDefined();
      expect(created?.themeIcon).toBe("database");
      await close.click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Suas turmas" })).toBeVisible();
      await expect(page.getByTestId("classroom-overview-card").filter({ hasText: classroomName }).locator(".classroom-monogram")).toHaveText("DB");
    } finally {
      await removeClassroom(api, csrfHeaders, created);
    }
  });
});
