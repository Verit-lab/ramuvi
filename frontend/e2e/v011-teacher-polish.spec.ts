import { expect, request, test, type APIRequestContext, type APIResponse, type Page } from "./fixtures";

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApiBaseUrl = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function assertOk(response: APIResponse, action: string) {
  if (!response.ok()) throw new Error(`${action} retornou ${response.status()}: ${await response.text()}`);
}

async function login(page: Page) {
  const csrf = await page.request.get(`${browserApiBaseUrl}/api/auth/csrf`);
  await assertOk(csrf, "CSRF navegador");
  const { token } = await csrf.json() as { token: string };
  await assertOk(await page.request.post(`${browserApiBaseUrl}/api/auth/login`, {
    data: { username: teacherUsername, password: teacherPassword },
    headers: { "X-XSRF-TOKEN": token },
  }), "Login navegador");
  await page.goto("/teach");
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();
}

test.describe("v0.11 / 11.4 — navegação acessível dos participantes e edição segura de turma", () => {
  let api: APIRequestContext;
  let csrfHeaders: Record<string, string>;
  let classroom: { id: string; name: string };
  let student: { id: string; name: string };

  test.beforeAll(async () => {
    api = await request.newContext({ baseURL: apiBaseUrl });
    const csrf = await api.get("/api/auth/csrf");
    await assertOk(csrf, "CSRF fixture");
    const { token } = await csrf.json() as { token: string };
    csrfHeaders = { "X-XSRF-TOKEN": token };
    await assertOk(await api.post("/api/auth/login", {
      data: { username: teacherUsername, password: teacherPassword }, headers: csrfHeaders,
    }), "Login fixture");
    const suffix = `v011-${Date.now()}`;
    const response = await api.post("/api/classrooms", {
      data: { name: `QA v0.11 ${suffix}`, code: suffix.slice(-10) },
      headers: csrfHeaders,
    });
    await assertOk(response, "Criar turma");
    classroom = await response.json() as typeof classroom;
    const studentResponse = await api.post("/api/students", {
      data: { registration: suffix, name: "Aluno QA Acessibilidade", nickname: "Aluno QA" },
      headers: csrfHeaders,
    });
    await assertOk(studentResponse, "Criar aluno");
    student = await studentResponse.json() as typeof student;
    await assertOk(await api.post(`/api/classrooms/${classroom.id}/students/${student.id}`, {
      headers: csrfHeaders,
    }), "Matricular");
  });

  test.afterAll(async () => {
    if (classroom?.id) {
      const removed = await api.delete(`/api/classrooms/${classroom.id}`, {
        data: { confirmationName: classroom.name }, headers: csrfHeaders,
      });
      await assertOk(removed, "Limpeza turma QA");
    }
    await api?.dispose();
  });

  async function openClassroom(page: Page) {
    await login(page);
    await page.getByRole("button", { name: `Abrir turma ${classroom.name}` }).click();
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  }

  test("menu de ações tem foco, navegação por setas, Escape e fecha na busca", async ({ page }) => {
    await openClassroom(page);
    await page.getByTestId("classroom-summary").getByRole("button", {name: /Ver alunos|Adicionar alunos/}).click();
    const trigger = page.getByRole("button", { name: `Mais ações para ${student.name}` });
    await expect(trigger).toBeVisible();
    const menu = page.getByRole("menu", { name: `Ações para ${student.name}` });
    for (const [width, firstName] of [[390, "Editar nome de exibição"], [1920, "Remover da turma"]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await trigger.click();
      await expect(menu).toBeVisible();
      const first = menu.getByRole("menuitem", { name: firstName, exact: true });
      const remove = menu.getByRole("menuitem", { name: "Remover da turma" });
      const erase = menu.getByRole("menuitem", { name: "Apagar dados pessoais (LGPD)" });
      await expect(first).toBeFocused();
      if (width === 390) {
        await page.keyboard.press("ArrowDown");
        await expect(menu.getByRole("menuitem", { name: "Editar e-mail", exact: true })).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await expect(menu.getByRole("menuitem", { name: "Desativar participante", exact: true })).toBeFocused();
      } else {
        await expect(menu.getByRole("menuitem", { name: "Editar e-mail", exact: true })).toHaveCount(0);
      }
      await page.keyboard.press("End");
      await expect(erase).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(remove).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(erase).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(first).toBeFocused();
      await page.keyboard.press("End");
      await page.keyboard.press("Home");
      await expect(first).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await trigger.press("ArrowUp");
      await expect(erase).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(menu).toHaveCount(0);
      await trigger.press("ArrowDown");
      await expect(first).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
    // Retain the menu while the responsive container changes: Home must use
    // the current visible actions, not the ones captured when it was opened.
    await trigger.click();
    await expect(menu.getByRole("menuitem", { name: "Remover da turma" })).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(menu.getByRole("menuitem", { name: "Editar nome de exibição", exact: true })).toBeVisible();
    await page.keyboard.press("Home");
    await expect(menu.getByRole("menuitem", { name: "Editar nome de exibição", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(menu).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar participante" }).fill("inexistente");
    await expect(menu).toHaveCount(0);
    await expect(page.getByText("Nenhum participante encontrado")).toBeVisible();
    await page.getByRole("button", { name: "Limpar busca" }).click();
    await expect(page.getByRole("button", { name: `Mais ações para ${student.name}` })).toBeVisible();

    // I3.2: filtro explícito de situação; aluno da fixture está ativo.
    const statusFilter = page.getByRole("button", { name: "Filtrar participantes por situação" });
    await statusFilter.click();
    await page.getByRole("menuitemradio",{name:/^Inativos/}).click();
    await expect(page.getByText("Nenhum participante inativo nesta turma.")).toBeVisible();
    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(statusFilter).toHaveAttribute("data-filter-active","false");
    await expect(page.getByRole("button", { name: `Mais ações para ${student.name}` })).toBeVisible();
  });

  test("remoção da turma usa confirmação acessível e cancelamento não altera matrícula", async ({ page }) => {
    await openClassroom(page);
    await page.getByTestId("classroom-summary").getByRole("button", {name: /Ver alunos|Adicionar alunos/}).click();
    const trigger = page.getByRole("button", { name: `Mais ações para ${student.name}` });
    await trigger.click();
    await page.getByRole("menuitem", { name: "Remover da turma" }).click();
    const confirmation = page.getByRole("dialog", { name: "Remover aluno da turma?" });
    await expect(confirmation).toBeVisible();
    await expect(confirmation).toContainText(student.name);
    await expect(confirmation).toContainText("cadastro global");
    await confirmation.getByRole("button", { name: "Cancelar" }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(trigger).toBeVisible();
    await expect(trigger).toBeFocused();
  });

  test("configurações protegem contra descarte acidental e evitam salvar dados inalterados", async ({ page }) => {
    await openClassroom(page);
    await page.getByRole("button", { name: "Gerenciar turma" }).first().click();
    await page.getByRole("button",{name:"Identificação",exact:true}).click();
    const name = page.getByLabel("Nome da turma");
    const save = page.getByRole("button", { name: "Salvar alterações" });
    const back = page.getByRole("button", { name: /Voltar para a turma/ });
    await expect(save).toBeDisabled();

    await name.fill("Rascunho que não deve ser salvo");
    await expect(save).toBeEnabled();
    page.once("dialog", async (dialog) => {
      expect(dialog.message()).toContain("não salvas");
      await dialog.dismiss();
    });
    await page.getByRole("button",{name:"Voltar ao gerenciamento"}).click();
    await back.click();
    await page.getByRole("button",{name:"Identificação",exact:true}).click();
    await expect(name).toHaveValue("Rascunho que não deve ser salvo");

    page.once("dialog", async (dialog) => {
      expect(dialog.message()).toContain("descartá-las");
      await dialog.accept();
    });
    await page.getByRole("button",{name:"Voltar ao gerenciamento"}).click();
    await back.click();
    await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  });
});
