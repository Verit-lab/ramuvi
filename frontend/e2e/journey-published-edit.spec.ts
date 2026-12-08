import { expect, request, test, type APIResponse, type Page } from "./fixtures";

// rc.8: a published Journey stays editable. The teacher corrects a stage's
// text in place and renames the Journey without unpublishing it.

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function expectOk(response: APIResponse, operation: string) {
  if (!response.ok()) {
    throw new Error(`${operation} falhou (${response.status()}): ${await response.text()}`);
  }
}

async function publishedJourney() {
  const api = await request.newContext({ baseURL: apiBaseUrl });
  const csrf = await api.get("/api/auth/csrf");
  await expectOk(csrf, "Token CSRF E2E");
  const { token } = (await csrf.json()) as { token: string };
  const headers = { "X-XSRF-TOKEN": token };
  await expectOk(
    await api.post("/api/auth/login", { headers, data: { username: teacherUsername, password: teacherPassword } }),
    "Login E2E",
  );
  const suffix = Date.now().toString(36);
  const classroomResponse = await api.post("/api/classrooms", {
    headers,
    data: { name: `Edição ${suffix}`, code: `EDT-${suffix.slice(-5)}` },
  });
  await expectOk(classroomResponse, "Criação da turma");
  const classroom = (await classroomResponse.json()) as { id: string; name: string };
  const resourceResponse = await api.post("/api/library/resources", {
    headers,
    data: { title: `SQL ${suffix}`, body: "# SQL\n\nSELEC com erro de digitação.", format: "MARKDOWN", sourceType: "MANUAL" },
  });
  await expectOk(resourceResponse, "Material da Biblioteca");
  const resource = (await resourceResponse.json()) as { id: string };
  const journeyResponse = await api.post("/api/journeys", {
    headers,
    data: {
      classroomId: classroom.id,
      title: `Jornada ${suffix}`,
      stages: [{
        title: "Consultas básicas", unlockRule: "IMMEDIATE", completionRule: "MANUAL",
        sectionTitle: "Consultas", itemType: "CONTENT", learningResourceId: resource.id,
      }],
    },
  });
  await expectOk(journeyResponse, "Criação da jornada");
  const journey = (await journeyResponse.json()) as { id: string; title: string };
  await expectOk(await api.post(`/api/journeys/${journey.id}/publish`, { headers }), "Publicação da jornada");
  return {
    api,
    classroom,
    journey,
    resource,
    dispose: async () => {
      await api.delete(`/api/classrooms/${classroom.id}`, { headers, data: { confirmationName: classroom.name } });
      await api.dispose();
    },
  };
}

async function login(page: Page) {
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
}

test("the teacher corrects a published Journey's text and title without unpublishing it", async ({ page }) => {
  const fixture = await publishedJourney();
  try {
    await login(page);
    await page.goto(`/teach?tela=turma&turma=${fixture.classroom.id}&aba=jornadas`);
    const catalog = page.getByRole("complementary", { name: "Jornadas da turma" });
    const search = catalog.getByRole("searchbox", { name: "Buscar jornadas" });
    const status = catalog.getByRole("button", { name: "Situação da jornada" });
    const card = catalog.getByRole("button", { name: new RegExp(fixture.journey.title) });
    await expect(card).toBeVisible();
    await search.fill(fixture.journey.title);
    await status.click();
    await catalog.getByRole("menuitemradio", { name: "Publicadas" }).click();
    // The approved editor takes the full workspace: exercise the filters in the
    // catalogue, then open the editor rather than expecting both views at once.
    await status.click();
    await catalog.getByRole("menuitemradio", { name: "Rascunhos" }).click();
    await expect(catalog.getByText("Nenhuma jornada corresponde aos filtros.")).toBeVisible();
    await expect(card).toHaveCount(0);
    await catalog.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(status).toHaveAttribute("data-filter-active", "false");
    await expect(search).toHaveValue("");
    await expect(card).toBeVisible();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const geometry = await search.evaluate((input) => {
        const rect = input.getBoundingClientRect();
        return { height: rect.height, right: rect.right, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(geometry.height).toBeGreaterThanOrEqual(44);
      expect(geometry.right).toBeLessThanOrEqual(width + 1);
      expect(geometry.overflow, `overflow em ${width}px`).toBeLessThanOrEqual(1);
    }
    await card.click();
    await expect(page.getByLabel("Título", { exact: true })).toHaveValue(fixture.journey.title);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const addContent = page.getByRole("button", { name: "+ Adicionar conteúdo", exact: true });
      await expect(addContent).toBeVisible();
      const control = await addContent.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return { height: rect.height, left: rect.left, right: rect.right, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(control.height).toBeGreaterThanOrEqual(44);
      expect(control.left).toBeGreaterThanOrEqual(0);
      expect(control.right).toBeLessThanOrEqual(width + 1);
      expect(control.overflow).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByText("Publicada e editável.", { exact: false })).toBeVisible();

    await page.getByRole("button", { name: "Editar texto" }).click();
    const editor = page.getByRole("dialog", { name: "Consultas básicas" });
    await expect(editor.getByText("As alterações afetam apenas esta etapa", { exact: false })).toBeVisible();
    const body = editor.getByLabel("Texto do conteúdo");
    await expect(body).toHaveValue(/SELEC com erro/);
    await body.fill("# SQL\n\nSELECT corrigido.");
    await editor.getByRole("button", { name: "Salvar texto" }).click();
    await expect(editor).toBeHidden();

    const renamed = `${fixture.journey.title} revisada`;
    await page.getByLabel("Título", { exact: true }).fill(renamed);
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByRole("region", { name: "Editor de jornada" }).getByRole("heading", { name: renamed, exact: true })).toBeVisible();
    await expect.poll(async () => {
      const response = await fixture.api.get(`/api/journeys/${fixture.journey.id}`);
      await expectOk(response, "Consultar título salvo");
      return ((await response.json()) as { title: string }).title;
    }).toBe(renamed);

    const journey = await fixture.api.get(`/api/journeys/${fixture.journey.id}`);
    await expectOk(journey, "Leitura da jornada");
    const view = (await journey.json()) as { title: string; status: string; stages: { id: string }[] };
    expect(view.status).toBe("PUBLISHED");
    expect(view.title).toBe(renamed);
    expect(view.stages).toHaveLength(1);
    const content = await fixture.api.get(`/api/journeys/${fixture.journey.id}/stages/${view.stages[0].id}/content`);
    await expectOk(content, "Leitura do texto");
    expect(((await content.json()) as { body: string }).body).toContain("SELECT corrigido");
    const original = await fixture.api.get("/api/library/resources/" + fixture.resource.id);
    await expectOk(original, "Original preservado");
    expect(((await original.json()) as { body: string }).body).toContain("SELEC com erro");

    // Teacher-side release persists without modifying the published structure.
    const mode = page.getByLabel("Modo de liberação");
    const apply = page.getByRole("button", { name: "Aplicar liberação" });
    await mode.selectOption("teacher");
    await page.getByLabel("Liberar os primeiros").fill("0");
    page.once("dialog", dialog => dialog.accept());
    await apply.click();
    await expect(apply).toBeDisabled();
    await expect.poll(async () => {
      const response = await fixture.api.get(`/api/journeys/${fixture.journey.id}`);
      await expectOk(response, "Consultar liberação");
      return ((await response.json()) as { releasedChapterCount: number | null }).releasedChapterCount;
    }).toBe(0);
    await page.getByLabel("Liberar os primeiros").fill("1");
    await apply.click();
    await expect(apply).toBeDisabled();
    await expect.poll(async () => {
      const response = await fixture.api.get(`/api/journeys/${fixture.journey.id}`);
      await expectOk(response, "Consultar liberação");
      return ((await response.json()) as { releasedChapterCount: number | null }).releasedChapterCount;
    }).toBe(1);
    await mode.selectOption("auto");
    await apply.click();
    await expect(apply).toBeDisabled();
    await expect.poll(async () => {
      const response = await fixture.api.get(`/api/journeys/${fixture.journey.id}`);
      await expectOk(response, "Restaurar progressão");
      return ((await response.json()) as { releasedChapterCount: number | null }).releasedChapterCount;
    }).toBeNull();

  } finally {
    await fixture.dispose();
  }
});
