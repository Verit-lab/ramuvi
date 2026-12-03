import { expect, request, test, type APIRequestContext, type APIResponse, type Page } from "./fixtures";

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const username = process.env.E2E_TEACHER_USERNAME ?? "professor";
const password = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function assertOk(response: APIResponse, action: string) {
  if (!response.ok()) throw new Error(`${action}: ${response.status()} ${await response.text()}`);
}

test.describe.serial("Gerenciar turma — navegação de configurações", () => {
  let api: APIRequestContext;
  let csrfHeaders: Record<string, string>;
  let classroom: { id: string; name: string };

  test.beforeAll(async () => {
    api = await request.newContext({ baseURL: apiBaseUrl });
    const csrf = await api.get("/api/auth/csrf");
    await assertOk(csrf, "CSRF");
    csrfHeaders = { "X-XSRF-TOKEN": (await csrf.json() as { token: string }).token };
    await assertOk(await api.post("/api/auth/login", {
      data: { username, password }, headers: csrfHeaders,
    }), "Login docente");
    const suffix = Date.now().toString(36);
    const created = await api.post("/api/classrooms", {
      data: { name: `QA Configuração ${suffix}`, code: `QA-${suffix}` },
      headers: csrfHeaders,
    });
    await assertOk(created, "Turma temporária");
    classroom = await created.json() as typeof classroom;
  });

  test.afterAll(async () => {
    if (classroom?.id) {
      await assertOk(await api.delete(`/api/classrooms/${classroom.id}`, {
        data: { confirmationName: classroom.name }, headers: csrfHeaders,
      }), "Excluir somente turma temporária");
    }
    await api.dispose();
  });

  async function openSettings(page: Page) {
    const csrf = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
    await assertOk(csrf, "CSRF navegador");
    const token = (await csrf.json() as { token: string }).token;
    await assertOk(await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
      data: { username, password }, headers: { "X-XSRF-TOKEN": token },
    }), "Login navegador");
    await page.goto("/teach");
    await page.getByRole("button", { name: `Abrir turma ${classroom.name}` }).click();
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
    await page.getByRole("button", { name: "Gerenciar turma" }).first().click();
    await expect(page.getByRole("navigation", { name: "Seções das configurações da turma" })).toBeVisible();
  }

  test("navegação lateral no desktop e navegação horizontal no celular, sem overflow", async ({ page }) => {
    await openSettings(page);
    const nav = page.getByRole("navigation", { name: "Seções das configurações da turma" });
    const content = page.locator("#classroom-settings-content");
    await expect(nav.getByRole("button")).toHaveCount(7);
    await expect(page.getByText("Identificador administrativo. Não serve para ingresso de alunos.")).toBeVisible();
    await expect(page.locator("#classroom-settings-entry")).toHaveCount(1);
    await nav.getByRole("button", { name: "Primeiro acesso" }).click();
    await expect(page.locator("#classroom-settings-entry")).toContainText("Ingresso de alunos");
    await expect(page.locator("#classroom-settings-entry")).toContainText("não está habilitado");

    await nav.getByRole("button", { name: "Identificação" }).click();
    await expect(nav.getByRole("button", { name: "Identificação" })).toHaveAttribute("aria-current", "location");
    await expect(page.locator("#classroom-settings-entry")).toHaveCount(1);
    for (const width of [320, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await expect(nav).toBeVisible();
      const geometry = await page.evaluate(() => {
        const nav = document.querySelector(".classroom-settings-navigation")!.getBoundingClientRect();
        const main = document.querySelector("#classroom-settings-content")!.getBoundingClientRect();
        return {
          overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
          navRight: nav.right, navBottom: nav.bottom, contentLeft: main.left, contentTop: main.top,
          contentRight: main.right,
        };
      });
      expect(geometry.overflow, `overflow horizontal em ${width}px`).toBeLessThanOrEqual(1);
      expect(geometry.contentRight, `conteúdo dentro da viewport em ${width}px`).toBeLessThanOrEqual(width + 1);
      if (width === 390 || width === 1440) {
        if (process.env.E2E_SETTINGS_SCREENSHOTS === "true") {
          await page.screenshot({
            path: `/tmp/ramuvi-settings-${test.info().project.name}-${width}.png`,
            fullPage: true,
          });
          if (width === 1440) {
            await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
            await page.screenshot({
              path: `/tmp/ramuvi-settings-${test.info().project.name}-1440-dark.png`,
              fullPage: true,
            });
            await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
          }
        }
      }
      if (width > 980) {
        expect(geometry.contentRight).toBeGreaterThan(width * 0.9);
        expect(geometry.navRight, `menu lateral à esquerda em ${width}px`).toBeLessThan(geometry.contentLeft);
      } else {
        expect(geometry.navBottom, `menu acima do conteúdo em ${width}px`).toBeLessThanOrEqual(geometry.contentTop + 2);
      }
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator("#classroom-settings-appearance").evaluate(element => element.scrollIntoView({ block: "start", behavior: "instant" }));
    await expect(nav.getByRole("button", { name: "Aparência" })).toHaveAttribute("aria-current", "location");
    await expect(content.locator(":scope > [id]")).toHaveCount(7);
    await page.setViewportSize({ width: 390, height: 844 });
    await nav.getByRole("button", { name: "Zona de risco" }).click();
    await expect(page.locator("#classroom-settings-danger")).toBeInViewport({ ratio: 0.1 });
    await expect(nav.getByRole("button", { name: "Zona de risco" })).toHaveAttribute("aria-current", "location");
    await expect(page.getByText("Esta ação não pode ser desfeita.")).toHaveCount(0);
    await expect(content.locator(".classroom-settings-danger")).toHaveCount(1);
  });

  test("configurações gerais mantêm as seis seções, largura uniforme e acompanham a rolagem", async ({ page }, testInfo) => {
    await openSettings(page);
    await page.getByRole("button", { name: "Abrir menu do professor" }).click();
    await page.getByRole("menuitem", { name: /Configurações/ }).click();
    const nav = page.getByRole("navigation", { name: "Seções das configurações gerais" });
    const content = page.locator("#general-settings-content");
    await expect(content.locator(":scope > section")).toHaveCount(6);
    await expect(nav.locator("svg[data-interface-symbol]")).toHaveCount(6);
    await expect(page.getByRole("button", { name: "Carregar demonstração" })).toHaveCount(0);
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"]) {
        await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
        const geometry = await content.evaluate(el => {
          const main = el.getBoundingClientRect();
          const cards = Array.from(el.querySelectorAll(":scope > section > .settings-content-panel, :scope > section > .integration-settings-grid, :scope > section > .settings-data-stack > .settings-content-panel")).map(e => e.getBoundingClientRect());
          return { count: cards.length, maxDelta: Math.max(...cards.map(c => Math.max(Math.abs(c.left - main.left), Math.abs(c.right - main.right)))), overflow: document.documentElement.scrollWidth - innerWidth, offenders: Array.from(document.querySelectorAll("body *")).filter(e => e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0).slice(0,30).map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right,width:e.clientWidth,scroll:e.scrollWidth,overflow:getComputedStyle(e).overflowX})) };
        });
        expect(geometry.count).toBe(6);
        expect(geometry.maxDelta, `${width} ${theme}: alinhamento`).toBeLessThanOrEqual(1);
        expect(geometry.overflow, `${width} ${theme}: overflow ${JSON.stringify(geometry.offenders)}`).toBeLessThanOrEqual(1);
      }
    }
    await page.setViewportSize({width:1440,height:900});
    await nav.getByRole("button", { name: "Integrações" }).click();
    await expect(nav.getByRole("button", { name: "Integrações" })).toHaveAttribute("aria-current", "location");
    await page.locator("#general-settings-appearance").evaluate(element => element.scrollIntoView({ block: "start", behavior: "instant" }));
    await expect(nav.getByRole("button", { name: "Aparência" })).toHaveAttribute("aria-current", "location");
    const group = page.getByRole("radiogroup", { name: "Tema da interface" });
    await group.getByRole("radio", { name: /^Claro/ }).click();
    await page.keyboard.press("ArrowRight");
    await expect(group.getByRole("radio", { name: /^Escuro/ })).toBeFocused();
    await expect(group.getByRole("radio", { name: /^Escuro/ })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("End");
    await expect(group.getByRole("radio", { name: /^Sistema/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#general-settings-profile")).toHaveCount(1);
    const readiness = page.locator("#general-settings-system");
    await expect(readiness.getByText("Serviços disponíveis", {exact:true})).toBeVisible();
    await expect(readiness.getByText("Última verificação:", {exact:false})).toBeVisible();
    await page.evaluate(() => {
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const path = new URL(input instanceof Request ? input.url : String(input), location.href).pathname;
        if (path === "/api/health/ready") return Promise.resolve(new Response(JSON.stringify({message:"QA failure"}),{status:503,headers:{"Content-Type":"application/json"}}));
        return original(input,init);
      };
    });
    await readiness.getByRole("button", { name: "Verificar novamente" }).click();
    await expect(readiness.getByText("Não foi possível verificar os serviços")).toBeVisible();
    await expect(readiness.getByText("Não verificado", {exact:true})).toHaveCount(2);
    await page.reload();
    await page.getByRole("button", { name: "Abrir menu do professor" }).click();
    await page.getByRole("menuitem", { name: /Configurações/ }).click();
    await expect(page.locator("#general-settings-system").getByText("Serviços disponíveis", {exact:true})).toBeVisible();
    await page.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
    await page.screenshot({path:testInfo.outputPath("general-settings-desktop.png"),fullPage:true,scale:"css"});
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
    await page.screenshot({path:testInfo.outputPath("general-settings-mobile.png"),fullPage:true,scale:"css"});
  });

  test("edição de identificação mantém salvamento e não confunde código interno com ingresso", async ({ page }) => {
    await openSettings(page);
    const name = page.getByRole("textbox", { name: "Nome da turma" });
    const save = page.getByRole("button", { name: "Salvar alterações" });
    await expect(save).toBeDisabled();
    const original = classroom.name;
    await name.fill(`${original} revisada`);
    await expect(save).toBeEnabled();
    await save.click();
    await expect(save).toBeDisabled({ timeout: 10_000 });
    classroom.name = `${original} revisada`;
    await page.reload();
    await expect(name).toHaveValue(classroom.name);
    await name.fill(original);
    await save.click();
    await expect(save).toBeDisabled({ timeout: 10_000 });
    classroom.name = original;
  });

  test("zona de risco mantém confirmação exata e cancela sem excluir dados", async ({ page }) => {
    await openSettings(page);
    const nav = page.getByRole("navigation", { name: "Seções das configurações da turma" });
    await nav.getByRole("button", { name: "Zona de risco" }).click();
    const danger = page.locator("#classroom-settings-danger");
    await expect(danger).toBeInViewport({ ratio: 0.1 });
    await danger.getByRole("button", { name: "Excluir esta turma" }).click();
    await expect(danger.getByText("Esta ação não pode ser desfeita.")).toBeVisible();
    const confirm = danger.getByRole("button", { name: "Excluir definitivamente" });
    await expect(confirm).toBeDisabled();
    await danger.getByRole("textbox", { name: "Nome completo da turma" }).fill("Outro nome");
    await expect(confirm).toBeDisabled();
    await danger.getByRole("textbox", { name: "Nome completo da turma" }).fill(classroom.name);
    await expect(confirm).toBeEnabled();
    await danger.getByRole("button", { name: "Cancelar" }).click();
    await expect(confirm).toHaveCount(0);
  });
});
