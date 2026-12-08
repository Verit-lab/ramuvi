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
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible({ timeout: 10_000 });
}

async function setThemeAndReload(page: Page, theme: "dark" | "light") {
  await page.evaluate((nextTheme) => {
    window.localStorage.setItem("arena-dev-theme", nextTheme);
  }, theme);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();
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
    await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
    await expect(
      navigation.getByRole("button", { name: "Biblioteca" }),
    ).toHaveAttribute("aria-current", "page");

    await navigation.getByRole("button", { name: "Turmas" }).click();
    await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();

    const search = page.getByLabel("Buscar turma por nome ou código");
    await search.fill(activeClassroom.name);
    await expect(page.getByTestId("classroom-overview-card")).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: `Abrir turma ${activeClassroom.name}` }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await page.getByRole("button",{name:"Filtrar turmas"}).click();
    await page.getByRole("menuitemradio",{name:/^Inativas/}).click();
    await expect(
      page.getByRole("button", { name: `Abrir turma ${inactiveClassroom.name}` }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Abrir turma ${activeClassroom.name}` }),
    ).toHaveCount(0);

    await page.getByRole("button",{name:"Filtrar turmas"}).click();
    await page.getByRole("menuitemradio",{name:/^Todas/}).click();
    const inactiveCard = page.getByTestId("classroom-overview-card").filter({ hasText: inactiveClassroom.name });
    await expect(inactiveCard.getByText("Turma inativa", { exact: true })).toBeVisible();
    await expect(inactiveCard.getByRole("button")).toHaveAccessibleDescription(/Turma inativa/);
    await expect(page.getByTestId("classroom-overview-card").filter({ hasText: activeClassroom.name }).getByText("Turma ativa", { exact: true })).toHaveCount(0);
    await page
      .getByRole("button", { name: `Abrir turma ${activeClassroom.name}` })
      .click();
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();

    await navigation.getByRole("button", { name: "Turmas" }).click();
    await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();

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
      await page.getByRole("button",{name:"Identificação",exact:true}).click();
      await expect(page.getByRole("textbox", { name: "Nome da turma" })).toHaveValue(classroom.name);
      await page.getByRole("button",{name:"Voltar ao gerenciamento"}).click();
      await page.getByRole("button",{name:"Gerenciamento",exact:true}).click();
      const lifecycle = page.locator("#classroom-settings-lifecycle");
      await expect(lifecycle.getByRole("button", { name: classroom.active ? "Arquivar turma" : "Reativar turma", exact: true })).toBeVisible();
      await expect(page.locator("#classroom-settings-danger").getByRole("button", { name: "Excluir esta turma" })).toBeVisible();
      await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Turmas" }).click();
      await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();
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
            if (rowBoxes[3] && firstRowY !== undefined) expect(Math.abs(rowBoxes[3].y - firstRowY)).toBeLessThanOrEqual(1);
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
            const arrow = rect(".overview-class-card-arrow");
            const footer = el.querySelector(".overview-class-card-foot")!;
            return { arcCoverage: arc.width / outer.width, titleSize: parseFloat(getComputedStyle(el.querySelector(".overview-class-title")!).fontSize),
              arrow: arrow.width, lateral: Math.abs(outer.right-arrow.right)<=2 && Math.abs(outer.bottom-arrow.bottom)<=2, footerBackground: getComputedStyle(footer).backgroundColor, height: outer.height };
          });
          expect(visual.arcCoverage).toBeGreaterThan(.98);
          expect(visual.titleSize).toBeGreaterThanOrEqual(18);
          expect(visual.arrow).toBeGreaterThanOrEqual(86);
          expect(visual.arrow).toBeLessThanOrEqual(90);
          expect(visual.lateral).toBe(true);
          expect(visual.footerBackground).toBe("rgba(0, 0, 0, 0)");
          expect(visual.height).toBeLessThanOrEqual(240);
          await card.screenshot({path: testInfo.outputPath(`signature-v2-${theme}-desktop.png`), scale: "css"});
          await page.screenshot({
            path: `test-results/classroom-overview-${theme}-1440.png`,
            fullPage: true,
          });
        }
      }
    }
  });

  test("MOB16: mobile global navigation fits one compact row and title beside symbol", async ({ page }, testInfo) => {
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
        const buttons = [...document.querySelectorAll<HTMLElement>(".overview-toolbar-main [data-status-filter] > button")]
          .map(button => button.getBoundingClientRect());
        const firstCard = rect(".overview-class-card");
        const button = rect(".overview-class-card-open");
        return {
          headerHeight: header.height,
          profileCentered: Math.abs(profile.top + profile.height / 2 - brand.top - brand.height / 2),
          navigationSameRow: navigation.top < brand.bottom && navigation.bottom > brand.top && profile.top < navigation.bottom && profile.bottom > navigation.top,
          navigationDisjoint: brand.right <= navigation.left+1 && navigation.right <= profile.left+1,
          navWidth: navigation.width,
          headerWidth: header.width,
          navButtons: [...document.querySelectorAll<HTMLElement>(".topbar-global-nav-item")].map(button => ({ height: button.getBoundingClientRect().height, width: button.getBoundingClientRect().width, label: getComputedStyle(button.querySelector("strong")!).display })),
          profileRightGap: header.right - profile.right,
          filtersOneRow: buttons.every(entry => Math.abs(entry.top - buttons[0].top) < 2),
          firstCardHeight: firstCard.height,
          cardTouchTarget: button.height,
          documentOverflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(layout.headerHeight, `header too tall at ${width}px`).toBeLessThanOrEqual(112);
      expect(layout.profileCentered, `profile misaligned at ${width}px`).toBeLessThanOrEqual(3);
      expect(layout.navigationSameRow, `global menu shares the top row at ${width}px`).toBe(true);
      expect(layout.navigationDisjoint, `brand, global menu and profile do not overlap at ${width}px`).toBe(true);
      for (const button of layout.navButtons) {
        expect(button.height).toBeGreaterThanOrEqual(44);
        expect(button.width).toBeGreaterThanOrEqual(44);
        expect(button.label).toBe("none");
      }
      const global = page.getByRole("navigation", {name:"Navegação global"});
      await expect(global.getByRole("button", {name:"Turmas",exact:true})).toBeVisible();
      await expect(global.getByRole("button", {name:"Biblioteca",exact:true})).toBeVisible();
      expect(layout.profileRightGap, `profile not right-aligned at ${width}px`).toBeGreaterThanOrEqual(-1);
      expect(layout.profileRightGap).toBeLessThanOrEqual(18);
      expect(layout.filtersOneRow, `filters wrapped at ${width}px`).toBe(true);
      // Signature v3 uses the first row for title and symbol; footer retains action.
      expect(layout.firstCardHeight, `card has excess whitespace at ${width}px`).toBeLessThanOrEqual(320);
      expect(layout.cardTouchTarget).toBeGreaterThanOrEqual(44);
      const card = page.getByTestId("classroom-overview-card").filter({ hasText: activeClassroom.name });
      const geometry = await card.evaluate(el => {
        const r = (s: string) => el.querySelector(s)!.getBoundingClientRect();
        const title = r(".overview-class-title"), symbol = r(".classroom-monogram"), arrow = r(".overview-class-card-arrow"), meta = r(".overview-class-meta");
        const action = r(".overview-class-card-open"), footer = r(".overview-class-card-foot"), cardBox = el.getBoundingClientRect();
        return { titleBeside: title.left >= symbol.right - 1 && Math.abs(title.top-symbol.top) <= 2, titleInside: title.right <= cardBox.right,
          arrowBelow: arrow.top >= meta.bottom, arrowWidth: arrow.width,
          footerContained: footer.bottom <= action.bottom && footer.top >= meta.bottom,
          arrowContained: arrow.bottom <= action.bottom + 1 && arrow.right <= action.right + 1,
          actionContained: action.bottom <= cardBox.bottom + 1,
          footerOverflowPx: footer.bottom-action.bottom, arrowGapPx: arrow.top-meta.bottom };
      });
      expect(geometry.titleBeside).toBe(true);
      expect(geometry.titleInside).toBe(true);
      await expect(card.getByText("Turma ativa", { exact: true })).toHaveCount(0);
      expect(geometry.arrowBelow, JSON.stringify({width,...geometry})).toBe(true);
      expect(geometry.footerContained, JSON.stringify({width,...geometry})).toBe(true);
      expect(geometry.arrowContained).toBe(true);
      expect(geometry.actionContained).toBe(true);
      expect(geometry.arrowWidth).toBeGreaterThanOrEqual(86);
      expect(geometry.arrowWidth).toBeLessThanOrEqual(90);
      if (width === 390) await card.screenshot({path: testInfo.outputPath("signature-v3-mobile.png"), scale: "css"});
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

  test("MOB: compact overview keeps all controls and cards reachable", async ({ page }, testInfo) => {
    await login(page);
    for (const width of [320,390,430,640]) {
      await page.setViewportSize({width,height:844});
      const metrics=page.locator(".overview-metrics");
      const geometry=await metrics.evaluate(el=>{const items=Array.from(el.querySelectorAll(".metric"));return {height:el.getBoundingClientRect().height, borders:items.map(item=>getComputedStyle(item).borderRadius),overflow:document.documentElement.scrollWidth-innerWidth,offenders:Array.from(document.querySelectorAll("body *")).filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+3).slice(0,25).map(e=>({cls:String(e.className).slice(0,120),tag:e.tagName,width:e.clientWidth,scroll:e.scrollWidth,right:e.getBoundingClientRect().right}))};});
      expect(geometry.height).toBeLessThanOrEqual(114);
      expect(geometry.borders).toEqual(["0px","0px","0px","0px"]);
      expect(geometry.overflow,JSON.stringify({width,...geometry})).toBeLessThanOrEqual(1);
      const search=(await page.locator(".overview-search").boundingBox())!;
      const sort=(await page.locator('[data-status-filter="sort"]').boundingBox())!;
      expect(Math.abs(search.y-sort.y)).toBeLessThanOrEqual(2);
      expect(sort.width).toBeGreaterThanOrEqual(44);
      expect(await page.locator('[data-status-filter="sort"]').evaluate(el=>{
        const r=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      })).toBe(true);
      await page.getByRole("button",{name:"Ordenar cards das turmas"}).click();
      await page.getByRole("menuitemradio",{name:"Nome A–Z"}).click();
      await expect(page.getByRole("button",{name:"Ordenar cards das turmas"})).toHaveAccessibleDescription("Ordenação: Nome A–Z (personalizado)");
      await page.getByLabel("Buscar turma por nome ou código").fill(activeClassroom.name);
      await expect(page.getByTestId("classroom-overview-card")).toHaveCount(1);
      if(width===390) await page.screenshot({path:testInfo.outputPath("mobile-overview.png"),scale:"css"});
      await page.getByLabel("Buscar turma por nome ou código").fill("");
    }
  });

  test("Create classroom: single-step form, real SVG preview, persistence and direct Home", async ({ page }, testInfo) => {
    test.setTimeout(70_000);
    const classroomName = `Modal UI ${Date.now().toString(36)}`;
    let created: ClassroomView | undefined;
    try {
      await login(page);
      await page.getByRole("button", { name: /Nova turma/ }).click();
      const dialog = page.getByRole("dialog", { name: "Nova turma" });
      const name = dialog.getByLabel("Nome da turma");
      await expect(name).toBeFocused();
      const close = dialog.getByRole("button", { name: "Fechar nova turma" });
      const box = await close.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
      await name.fill(classroomName);
      const category = dialog.getByLabel("Área de ensino (identidade visual)");
      await expect(category).toHaveValue("project");
      await category.selectOption("security");
      const preview = dialog.getByTestId("classroom-signature-preview");
      await expect(preview.locator("svg[data-classroom-symbol]")).toHaveAttribute("data-classroom-symbol", "security");
      await expect(preview.getByRole("button")).toHaveCount(0);
      await dialog.getByRole("button", { name: /Personalizar aparência/ }).click();
      await dialog.getByRole("radio", { name: "Azul", exact: true }).check();
      await dialog.getByRole("radio", { name: "Saúde", exact: true }).check();
      await expect(preview.locator("svg[data-classroom-symbol]")).toHaveAttribute("data-classroom-symbol", "health");
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        for (const theme of ["light", "dark"]) {
          await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
          expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        }
      }
      await dialog.getByRole("button", { name: /Personalizar aparência/ }).click();
      await dialog.screenshot({path: testInfo.outputPath("create-classroom-desktop.png")});
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(dialog.getByRole("button", { name: "Criar turma", exact: true })).toBeInViewport();
      await dialog.screenshot({path: testInfo.outputPath("create-classroom-mobile.png")});
      await dialog.getByRole("button", { name: "Criar turma", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
      await expect(page.getByTestId("classroom-home-glyph").locator("svg")).toHaveAttribute("data-classroom-symbol", "health");
      const response = await api.get("/api/classrooms?includeInactive=true");
      await expectOk(response, "Listar turmas criadas pelo teste de modal");
      created = (await response.json() as (ClassroomView & {themeColor:string})[]).find(row => row.name === classroomName);
      expect(created?.themeIcon).toBe("health");
      expect((created as ClassroomView & {themeColor:string})?.themeColor).toBe("blue");
    } finally {
      if (!created) {
        const res = await api.get("/api/classrooms?includeInactive=true");
        if (res.ok()) created = (await res.json() as ClassroomView[]).find(row => row.name === classroomName);
      }
      await removeClassroom(api, csrfHeaders, created);
    }
  });

  test("Creation recovery never replays a confirmed POST after refresh failure", async ({ page }) => {
    const classroomName = `Recovery UI ${Date.now().toString(36)}`;
    try {
      await login(page);
      // Inject at the fetch boundary so service worker and WebKit routing differences
      // cannot accidentally bypass the simulated failure. Forward the real POST.
      await page.evaluate(() => {
        const original = window.fetch.bind(window);
        const state = { writes: 0, failRefresh: true, injected: 0 };
        Object.assign(window, { __classroomRecoveryTest: state });
        window.fetch = async (input, init) => {
          const path = new URL(input instanceof Request ? input.url : String(input), location.href).pathname;
          const method = init?.method ?? (input instanceof Request ? input.method : "GET");
          if (path === "/api/classrooms" && method.toUpperCase() === "POST") state.writes++;
          if (path === "/api/dashboard/bootstrap" && state.writes > 0 && state.failRefresh) {
            state.injected++;
            return new Response(JSON.stringify({message:"QA refresh failure"}), {status:503,headers:{"Content-Type":"application/json"}});
          }
          return original(input, init);
        };
      });
      await page.getByRole("button", { name: /Nova turma/ }).click();
      const dialog = page.getByRole("dialog", { name: "Nova turma" });
      await dialog.getByLabel("Nome da turma").fill(classroomName);
      await dialog.getByRole("button", {name:"Criar turma",exact:true}).click();
      await expect(dialog.getByRole("alert")).toContainText("A turma foi criada");
      const injected = await page.evaluate(() => (window as unknown as {__classroomRecoveryTest:{writes:number;injected:number;failRefresh:boolean}}).__classroomRecoveryTest);
      expect(injected.writes).toBe(1);
      expect(injected.injected).toBe(1);
      await page.evaluate(() => { (window as unknown as {__classroomRecoveryTest:{failRefresh:boolean}}).__classroomRecoveryTest.failRefresh = false; });
      await dialog.getByRole("button", {name:"Atualizar e abrir turma"}).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as {__classroomRecoveryTest:{writes:number}}).__classroomRecoveryTest.writes)).toBe(1);
    } finally {
      const response = await api.get("/api/classrooms?includeInactive=true");
      if (response.ok()) {
        const rows = await response.json() as ClassroomView[];
        for (const row of rows.filter(row => row.name === classroomName)) await removeClassroom(api, csrfHeaders, row);
      }
    }
  });

});
