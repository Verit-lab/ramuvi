import { expect, request, test, type APIResponse, type Page } from "./fixtures";

// v0.12 rebranding: "/" is the public Ramuvi landing page, "/learn" the
// student environment and "/teach" the teacher environment. Legacy teacher
// links to "/" keep working through a temporary redirect to "/teach".

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

test.use({ serviceWorkers: "block" });

async function expectOk(response: APIResponse, operation: string) {
  if (!response.ok()) throw new Error(`${operation} falhou (${response.status()}): ${await response.text()}`);
}

async function loginTeacher(page: Page) {
  const csrf = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
  await expectOk(csrf, "Token CSRF navegador");
  const { token } = (await csrf.json()) as { token: string };
  await expectOk(await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
    headers: { "X-XSRF-TOKEN": token },
    data: { username: teacherUsername, password: teacherPassword },
  }), "Login navegador");
}

test("v0.12 / Ramuvi: landing loads anonymously with links to Learn, Teach and live join", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", (req) => { if (new URL(req.url()).pathname.startsWith("/api/")) apiCalls.push(req.url()); });

  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle(/Ramuvi/);
  await expect(page.getByRole("heading", { level: 1, name: "Ensine de forma interativa. Aprenda no seu ritmo." })).toBeVisible();
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "Ramuvi");
  await expect(page.getByText(/Arena Dev/i)).toHaveCount(0);

  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: /Sou aluno/ })).toHaveAttribute("href", "/learn");
  await expect(main.getByRole("link", { name: /Sou professor/ })).toHaveAttribute("href", "/teach");
  await expect(page.getByRole("link", { name: /Acessar como aluno/ })).toHaveAttribute("href", "/learn");
  await expect(page.getByRole("link", { name: /Acessar como professor/ })).toHaveAttribute("href", "/teach");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Termos de Uso" })).toHaveAttribute("href", "/termos");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Política de Privacidade" })).toHaveAttribute("href", "/privacidade");
  await expect(page.getByRole("heading", { name: "Ramuvi Learn" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ramuvi Teach" })).toBeVisible();
  // No login form on the landing page and no session lookup.
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
  expect(apiCalls).toEqual([]);

  // Every internal link resolves (no broken links).
  const hrefs = await page.locator("a[href]").evaluateAll((links) =>
    [...new Set(links.map((link) => link.getAttribute("href") ?? ""))]);
  for (const href of hrefs.filter((value) => value.startsWith("/"))) {
    const linked = await page.request.get(href, { maxRedirects: 0 });
    expect(linked.status(), href).toBeLessThan(400);
  }
  for (const anchor of hrefs.filter((value) => value.startsWith("#"))) {
    await expect(page.locator(anchor), anchor).toHaveCount(1);
  }
  expect(hrefs).toContain("#como-funciona");
});

test("v0.12 / Ramuvi: landing is usable at 320px and by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByLabel("Menu de navegação")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegação principal" })).toHaveCount(0);

  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Pular para o conteúdo" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Ramuvi, página inicial" })).toBeFocused();
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe("none");
});

test("v0.14 / PUB: compact header, session entry before demo and illustrative trail", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const join = page.getByRole("region", { name: "Recebeu um código de sessão?" });
  const story = page.getByRole("region", { name: "Uma turma. Dois ambientes." });
  await expect(story.getByRole("heading", { name: "Ramuvi Learn" })).toBeVisible();
  await expect(story.getByText("1 de 3 concluídos")).toBeVisible();
  await expect(story.getByText("Bloqueado", { exact: true })).toBeVisible();
  const trail = story.getByTestId("landing-marco-trail");
  await expect(trail.locator("li")).toHaveCount(3);
  await expect(trail.locator("li")).toHaveText([/Introdução.*Concluído/, /Exemplo prático.*Em andamento/, /Desafio.*Bloqueado/]);
  await expect(trail.locator('[data-state="current"] svg').first()).toHaveAttribute("viewBox", "-3.5 -12 118 118");

  await expect(story.getByText(/Ilustração da experiência Ramuvi/)).toBeVisible();
  await expect(join.locator("form")).toHaveAttribute("action", "/join");
  await expect(join.locator("form")).toHaveAttribute("method", "get");
  for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
      const geometry = await page.evaluate(() => {
        const header = document.querySelector("header")!.getBoundingClientRect();
        const code = document.querySelector("#code-title")!.getBoundingClientRect();
        const demo = document.querySelector("#ambientes")!.getBoundingClientRect();
        const ctas = Array.from(document.querySelectorAll("header nav a")).map(el => el.getBoundingClientRect().height).filter(height => height > 0);
        return { height: header.height, codeTop: code.top, demoTop: demo.top, ctas, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(geometry.overflow, `${width}px ${theme}`).toBeLessThanOrEqual(1);
      const bounds = await trail.evaluate(el => {
        const map = el.getBoundingClientRect();
        const steps = Array.from(el.querySelectorAll("li")).map(step => {
          const node = step.children[0].getBoundingClientRect();
          const label = step.children[1].getBoundingClientRect();
          return { nodeY: node.y, nodeWidth: node.width, labelWidth: label.width,
            inside: label.left >= map.left && label.right <= map.right && label.top >= map.top && label.bottom <= map.bottom,
            noOverlap: label.left >= node.right || label.right <= node.left };
        });
        return steps;
      });
      expect(bounds.every(b => b.inside && b.noOverlap && b.labelWidth > 65)).toBe(true);
      expect(bounds[0].nodeY).toBeGreaterThan(bounds[1].nodeY);
      expect(bounds[1].nodeY).toBeGreaterThan(bounds[2].nodeY);
      expect(bounds[1].nodeWidth).toBeGreaterThan(bounds[0].nodeWidth);
      const roleActions = await page.locator("main a").filter({ hasText: /^(Sou professor|Sou aluno|Acessar como professor|Acessar como aluno)$/ }).all();
      expect(roleActions).toHaveLength(4);
      for (const action of roleActions) {
        await expect(action.locator("svg")).toHaveCount(0);
        expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const footer = page.getByRole("contentinfo");
      if (width <= 832) {
        await expect(footer.getByRole("navigation", { name: "Ambientes" })).toHaveCount(0);
        for (const action of roleActions) {
          const fills = await action.evaluate(el => Math.abs(el.getBoundingClientRect().width - el.parentElement!.clientWidth + parseFloat(getComputedStyle(el.parentElement!).paddingLeft) + parseFloat(getComputedStyle(el.parentElement!).paddingRight)));
          expect(fills).toBeLessThanOrEqual(2);
        }
      } else {
        await expect(footer.getByRole("navigation", { name: "Ambientes" })).toBeVisible();
      }
      await expect(footer.getByRole("link", { name: "Termos de Uso" })).toBeVisible();
      await expect(footer.getByRole("link", { name: "Política de Privacidade" })).toBeVisible();

      const colors = await trail.evaluate(el => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d")!;
        const rgb = (color: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
        };
        const lum = (channels: number[]) => channels.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
        const contrast = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
        const bg = rgb(getComputedStyle(el).backgroundColor);
        const labels = Array.from(el.querySelectorAll("li strong, li small")).map(node => contrast(rgb(getComputedStyle(node).color), bg));
        const mark = el.querySelector('[data-state="current"] span')!;
        return { bg, labels, mark: rgb(getComputedStyle(mark).backgroundColor), markInk: rgb(getComputedStyle(mark).color) };
      });
      if (theme === "dark") expect(colors.bg).toEqual([35, 40, 43]);
      else expect(colors.bg.every(channel => channel >= 225)).toBe(true);
      expect(colors.mark).toEqual([7, 95, 96]);
      expect(colors.markInk.every(channel => channel >= 236)).toBe(true);
      expect(colors.labels.every(ratio => ratio >= 4.5)).toBe(true);


      for (const height of geometry.ctas) expect(height).toBeGreaterThanOrEqual(44);
      if (width < 832) {
        expect(geometry.height).toBeLessThanOrEqual(68);
        expect(geometry.codeTop).toBeLessThan(geometry.demoTop);
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByLabel("Menu de navegação");
  await expect(menu).toBeVisible();
  const bounds = await menu.boundingBox();
  expect(bounds!.width).toBeGreaterThanOrEqual(44);
  expect(bounds!.height).toBeGreaterThanOrEqual(44);
  const header = page.locator("header");
  await expect(header).toHaveCSS("border-bottom-width", "0px");
  await expect(header).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(nav.getByRole("link", { name: "Sou aluno" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Sou professor" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Como funciona" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(nav).toHaveCount(0);
  await expect(menu).toBeFocused();
  await menu.click();
  await nav.getByRole("link", { name: "Perguntas" }).click();
  await expect(nav).toHaveCount(0);
  const faq = page.getByText("A Ramuvi funciona sem internet?", { exact: true });
  await faq.click();
  await expect(page.getByText(/As sessões da Arena precisam de conexão/)).toBeVisible();
});

test("v0.12 / Ramuvi: anonymous teacher at /teach gets the Ramuvi Teach login", async ({ page }) => {
  await page.route("**/api/auth/session", (route) => route.fulfill({ status: 401 }));
  await page.goto("/teach");
  await expect(page).toHaveURL(/\/teach$/);
  await expect(page).toHaveTitle("Ramuvi Teach");
  await expect(page.getByRole("img", { name: "Ramuvi Teach", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Acesso do professor" })).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Página inicial" })).toHaveAttribute("href", "/");
  await page.getByLabel("Senha", { exact: true }).fill("example-test");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveAttribute("type", "password");
  await page.getByLabel("Senha", { exact: true }).clear();
  await expect(page.getByRole("link", { name: "Entrar no Ramuvi Learn" })).toHaveAttribute("href", "/learn");
  await expect(page.getByRole("link", { name: /Voltar para a Ramuvi/ })).toHaveAttribute("href", "/");
  // Legal links: one discreet line, outside the login card; no MVP hints.
  const legal = page.getByRole("navigation", { name: "Documentos legais" });
  await expect(legal.getByRole("link")).toHaveCount(2);
  await expect(page.getByText(/\.env/)).toHaveCount(0);
  await expect(page.getByLabel("Usuário")).toHaveValue("");
});

test("v0.12 / Ramuvi: legacy teacher links at / keep their screen on /teach", async ({ page }) => {
  // This scenario validates routing, not the backend. No API is started by the
  // static frontend test server, so provide the expected anonymous session.
  await page.route("**/api/auth/session", (route) => route.fulfill({ status: 401 }));
  await page.goto("/?tela=biblioteca");
  await expect(page).toHaveURL(/\/teach\?tela=biblioteca$/);
  await page.goto("/?microsoft=connected");
  await expect(page).toHaveURL(/\/teach\?microsoft=connected$/);
  // Unknown parameters never turn the landing page into a redirect.
  await page.goto("/?next=https://example.invalid");
  await expect(page).toHaveURL(/\/\?next=/);
  await expect(page.getByRole("heading", { level: 1, name: "Ensine de forma interativa. Aprenda no seu ritmo." })).toBeVisible();
});

test("v0.12 / Ramuvi: a student session does not open Teach; teacher APIs stay closed", async ({ page }) => {
  // A verified student account in the browser...
  await page.route("**/api/student-account/session", (route) => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ accountId: "11111111-1111-4111-8111-111111111111",
      studentId: "22222222-2222-4222-8222-222222222222", role: "STUDENT" }),
  }));
  await page.goto("/teach");
  // ...still meets the teacher login: the route name is not an authorization.
  await expect(page.getByRole("heading", { name: "Acesso do professor" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toHaveCount(0);

  // The backend enforces ROLE_TEACHER regardless of the interface.
  const anonymous = await request.newContext({ baseURL: apiBaseUrl });
  try {
    expect((await anonymous.get("/api/auth/session")).status()).toBe(401);
    expect((await anonymous.get("/api/classrooms")).status()).toBe(401);
  } finally {
    await anonymous.dispose();
  }
});

test("v0.12 / Ramuvi: authenticated teacher works at /teach, survives reload and logs out in place", async ({ page }) => {
  await loginTeacher(page);
  await page.goto("/teach");
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible({ timeout: 10_000 });
  const brand = page.getByRole("button", { name: "Ramuvi Teach, voltar para Turmas" });
  await expect(brand).toBeVisible();
  await expect(brand.getByRole("img", { name: "Ramuvi Teach", exact: true })).toBeVisible();

  await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Biblioteca" }).click();
  await expect(page).toHaveURL(/\/teach\?tela=biblioteca$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/teach\?tela=biblioteca$/);

  // The landing page does not log the teacher out and links back to Teach.
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: /Sou professor/ }).click();
  await expect(page).toHaveURL(/\/teach$/);
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Abrir menu do professor" }).click();
  await page.getByRole("menuitem", { name: /Sair/ }).click();
  await expect(page.getByRole("heading", { name: "Acesso do professor" })).toBeVisible();
  await expect(page).toHaveURL(/\/teach/);
  // The server session is gone too, not only the screen.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Acesso do professor" })).toBeVisible();
});

test("v0.12 / Ramuvi: anonymous learner at /learn sees the Ramuvi Learn entry", async ({ page }) => {
  await page.route("**/api/student-account/session", (route) => route.fulfill({ status: 401 }));
  await page.route("**/api/student-account/providers", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: "[]",
  }));
  await page.goto("/learn");
  await expect(page).toHaveTitle("Ramuvi Learn");
  await expect(page.getByRole("main").getByRole("img", { name: "Ramuvi Learn", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Acesse sua conta" })).toBeVisible();
});
