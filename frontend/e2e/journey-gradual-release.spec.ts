import { expect, request, test, type APIResponse, type BrowserContext } from "./fixtures";

/**
 * v0.11 / 11.6 — isolation-only release regression.
 * Creates synthetic classroom/student/Journey through the backend running in CI.
 * Never run this test against a classroom with real student data.
 */
const apiBase = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const browserApi = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const username = process.env.E2E_TEACHER_USERNAME ?? "professor";
const password = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function ok(response: APIResponse, label: string) {
  expect(response.ok(), label + " (" + response.status() + "): " + await response.text()).toBe(true);
}

type StudentProjection = {
  releasedChapterCount: number | null;
  progress: { completedContents: number };
  modules: Array<{ title: string; contents: Array<{ id: string; state: string }> }>;
};

test("v0.11 / 11.6 — professor libera capítulos inteiros sem expor conteúdo bloqueado nem apagar progresso", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const api = await request.newContext({ baseURL: apiBase });
  const studentApi = await request.newContext({ baseURL: apiBase });
  let classroomId: string | undefined;
  let sessionId: string | undefined;
  let teacherHeaders: Record<string, string> | undefined;
  let learnerContext: BrowserContext | undefined;

  try {
    const csrf = await api.get("/api/auth/csrf");
    await ok(csrf, "CSRF docente");
    teacherHeaders = { "X-XSRF-TOKEN": ((await csrf.json()) as { token: string }).token };
    await ok(await api.post("/api/auth/login", {
      data: { username, password }, headers: teacherHeaders,
    }), "Login docente");

    const classroomResult = await api.post("/api/classrooms", {
      headers: teacherHeaders, data: { name: "Turma gradual " + suffix, code: "G" + suffix.slice(-7) },
    });
    await ok(classroomResult, "Criar turma");
    classroomId = ((await classroomResult.json()) as { id: string }).id;

    const registration = "GATE-" + suffix;
    const studentResult = await api.post("/api/students", {
      headers: teacherHeaders, data: { registration, name: "Aluno gradual " + suffix },
    });
    await ok(studentResult, "Criar aluno sintético");
    const studentId = ((await studentResult.json()) as { id: string }).id;
    await ok(await api.post("/api/classrooms/" + classroomId + "/students/" + studentId, {
      headers: teacherHeaders,
    }), "Matricular aluno");

    const resources: string[] = [];
    for (let index = 1; index <= 3; index++) {
      const response = await api.post("/api/library/resources", {
        headers: teacherHeaders,
        data: { title: "Material " + index + " " + suffix, body: "# Conteúdo " + index,
          sourceType: "MANUAL", format: "MARKDOWN" },
      });
      await ok(response, "Criar material " + index);
      resources.push(((await response.json()) as { id: string }).id);
    }
    const created = await api.post("/api/journeys", {
      headers: teacherHeaders,
      data: { classroomId, title: "Jornada gradual " + suffix, stages: [
        { title: "Introdução", sectionTitle: "Capítulo inicial", unlockRule: "IMMEDIATE",
          completionRule: "MANUAL", itemType: "CONTENT", learningResourceId: resources[0] },
        { title: "Exemplo", sectionTitle: "Capítulo inicial", unlockRule: "PREVIOUS_STAGE_COMPLETED",
          completionRule: "MANUAL", itemType: "CONTENT", learningResourceId: resources[1] },
        { title: "Avançado", sectionTitle: "Capítulo seguinte", unlockRule: "PREVIOUS_STAGE_COMPLETED",
          completionRule: "MANUAL", itemType: "CONTENT", learningResourceId: resources[2] },
      ] },
    });
    await ok(created, "Criar Jornada");
    const journey = (await created.json()) as { id: string; stages: Array<{ id: string }> };
    await ok(await api.post("/api/journeys/" + journey.id + "/publish", { headers: teacherHeaders }), "Publicar Jornada");
    // ADR-0075: the public Journey bootstrap (code + typed identity) was removed.
    // This isolated stack runs with APP_STUDY_LIVE_DEVICE_CLAIM_STUDY_ENABLED=true
    // (explicit operator opt-in) so a live remembered device can read the projection.
    const sessionResult = await api.post("/api/sessions", {
      headers: teacherHeaders,
      data: { classroomId, title: "Aula gradual " + suffix, presentStudentIds: [studentId] },
    });
    await ok(sessionResult, "Iniciar sessão");
    sessionId = ((await sessionResult.json()) as { id: string }).id;
    const joinCodeResult = await api.get("/api/sessions/" + sessionId + "/join-code", { headers: teacherHeaders });
    await ok(joinCodeResult, "Código da sessão");
    const { code: joinCode } = (await joinCodeResult.json()) as { code: string };
    const joined = await studentApi.post("/api/join/" + joinCode, {
      data: { identity: registration, rememberDevice: true },
    });
    await ok(joined, "Entrada sintética na aula");
    const { deviceToken } = (await joined.json()) as { deviceToken: string };
    expect(deviceToken).toBeTruthy();
    const codeResult = await api.post("/api/journeys/" + journey.id + "/redemption/enable", { headers: teacherHeaders });
    await ok(codeResult, "Gerar código");
    const { code } = (await codeResult.json()) as { code: string };
    const legacyBootstrap = await studentApi.post("/api/learn/journeys/redeem/bootstrap", {
      data: { code, identity: registration },
    });
    expect(legacyBootstrap.status()).toBe(410);
    await ok(await studentApi.post("/api/learn/journeys/redeem", {
      data: { code }, headers: { "X-Study-Token": deviceToken },
    }), "Resgate com perfil autorizado");
    const studentHeaders = { "X-Study-Token": deviceToken };
    const projection = async () => {
      const response = await studentApi.get("/api/learn/journeys/" + journey.id, { headers: studentHeaders });
      await ok(response, "Ler projeção do aluno");
      return (await response.json()) as StudentProjection;
    };

    const initial = await projection();
    expect(initial.releasedChapterCount).toBeNull();
    expect(initial.modules.map(module => module.contents.map(content => content.state)))
      .toEqual([["CURRENT", "LOCKED"], ["LOCKED"]]);

    // Teacher uses the actual interface, not only the API.
    const browserCsrf = await page.request.get(browserApi + "/api/auth/csrf");
    await ok(browserCsrf, "CSRF navegador");
    const browserToken = ((await browserCsrf.json()) as { token: string }).token;
    await ok(await page.request.post(browserApi + "/api/auth/login", {
      data: { username, password }, headers: { "X-XSRF-TOKEN": browserToken },
    }), "Login navegador");
    await page.goto("/teach?tela=turma&turma=" + classroomId + "&aba=jornadas");
    const catalog = page.getByRole("complementary", { name: "Jornadas da turma" });
    await catalog.getByRole("button", { name: new RegExp("Jornada gradual " + suffix) }).click();
    await expect(page.getByText("Liberação gradual", { exact: true })).toBeVisible();
    await page.getByLabel("Modo de liberação").selectOption("teacher");
    await page.getByLabel("Liberar os primeiros").fill("1");
    page.once("dialog", async dialog => dialog.accept());
    await page.getByRole("button", { name: "Aplicar liberação" }).click();
    await expect(page.getByTestId("toast").getByText("Primeiro capítulo liberado para a turma.")).toBeVisible();

    const limited = await projection();
    expect(limited.releasedChapterCount).toBe(1);
    expect(limited.modules.map(module => module.contents.map(content => content.state)))
      .toEqual([["CURRENT", "AVAILABLE"], ["LOCKED"]]);
    const blocked = await studentApi.get("/api/learn/journeys/" + journey.id +
      "/contents/" + journey.stages[2].id, { headers: studentHeaders });
    expect(blocked.status()).toBe(409);
    expect((await blocked.text())).not.toContain("Conteúdo 3");

    // I4b.4: exercise the real Learn UI and real API, not mocked account data.
    // The only fixture in storage is the authorized synthetic device claim
    // returned by the actual session join above; no authorization bypass.
    learnerContext = await browser.newContext({ serviceWorkers: "block", viewport: {width: 390, height: 844} });
    await learnerContext.addInitScript(({ classroom, token }) => {
      if (location.protocol === "http:" || location.protocol === "https:") {
        localStorage.setItem("arena-dev-device:" + classroom, token);
      }
    }, { classroom: classroomId, token: deviceToken });
    const learner = await learnerContext.newPage();
    const app = process.env.E2E_FRONTEND_URL ?? "http://localhost:3000";
    const journeyUrl = app + "/learn/journeys/" + journey.id;
    const advancedUrl = journeyUrl + "/content/" + journey.stages[2].id;
    await learner.goto(journeyUrl);
    const picker = learner.getByRole("group", {name:"Apresentação da jornada"});
    await expect(picker.getByRole("button", {name:"Lista"})).toHaveAttribute("aria-pressed", "true");
    await expect(learner.getByRole("link", {name:/Avançado/})).toHaveCount(0);
    await picker.getByRole("button", {name:"Trilha"}).click();
    const trail = learner.getByRole("list", {name:"Trilha da jornada"});
    await expect(trail).toBeVisible();
    await expect(trail.getByRole("link", {name:/Exemplo/})).toBeVisible();
    await expect(trail.getByRole("link", {name:/Avançado/})).toHaveCount(0);
    await expect(trail.getByText("Bloqueado · Aguarde a liberação deste capítulo pelo professor.")).toBeVisible();
    await learner.goto(advancedUrl);
    await expect(learner.getByText(/Não foi possível abrir este conteúdo/)).toBeVisible();
    await expect(learner.getByText("Conteúdo 3",{exact:true})).toHaveCount(0);
    await expect(learner.getByRole("button", {name:"Concluir conteúdo"})).toHaveCount(0);

    // I4b.4b: a teacher may inspect a locked chapter, but preview must not
    // call the learner write endpoints or expose the material to an anonymous client.
    const previewPath = "/api/journeys/" + journey.id + "/study-preview/contents/" + journey.stages[2].id;
    const anonymous = await request.newContext({ baseURL: apiBase });
    try {
      const forbidden = await anonymous.get(previewPath);
      expect(forbidden.status()).toBe(401);
      expect(await forbidden.text()).not.toContain("Conteúdo 3");
      const unauthorized = await anonymous.get("/api/learn/journeys/" + journey.id + "/contents/" + journey.stages[2].id);
      expect(unauthorized.status()).toBe(400);
      const invalid = await anonymous.get("/api/learn/journeys/" + journey.id + "/contents/" + journey.stages[2].id, { headers: { "X-Study-Token": "invalid-fixture-token" } });
      expect(invalid.status()).toBe(401);
      expect(await invalid.text()).not.toContain("Conteúdo 3");
      expect(await unauthorized.text()).not.toContain("Conteúdo 3");
    } finally {
      await anonymous.dispose();
    }
    const previewWrites: string[] = [];
    const recordPreviewWrite = (req: import("@playwright/test").Request) => {
      if (req.method() === "POST" && /\/contents\/[^/?]+\/(start|complete)(?:[/?]|$)/.test(req.url())) {
        previewWrites.push(req.url());
      }
    };
    page.on("request", recordPreviewWrite);
    try {
      await page.goto(journeyUrl + "?preview=teacher");
      await expect(page.getByText("ⓘ Prévia do professor", {exact: true})).toBeVisible();
      const previewPicker = page.getByRole("group", {name:"Apresentação da jornada"});
      await expect(previewPicker.getByRole("button", {name:"Lista"})).toHaveAttribute("aria-pressed","true");
      await previewPicker.getByRole("button", {name:"Trilha"}).click();
      await expect(page.getByRole("list",{name:"Trilha da jornada"})).toBeVisible();
      await expect(page.getByRole("progressbar",{name:"Progresso da jornada"})).toHaveCount(0);
      await expect(page.getByText("Capítulo ainda não liberado").first()).toBeVisible();
      await page.getByRole("link", {name:/Avançado/}).click();
      await expect(page).toHaveURL(/preview=teacher/);
      await expect(page.getByText("Conteúdo 3", {exact:true})).toBeVisible();
      await expect(page.getByRole("button", {name:"Concluir conteúdo"})).toHaveCount(0);
      expect((await projection()).progress.completedContents).toBe(0);
      expect((await projection()).modules[1].contents[0].state).toBe("LOCKED");
      expect(previewWrites).toEqual([]);
    } finally {
      page.off("request", recordPreviewWrite);
    }

    const releaseTwo = await api.patch("/api/journeys/" + journey.id + "/release", {
      data: { releasedChapterCount: 2 }, headers: teacherHeaders,
    });
    await ok(releaseTwo, "Abrir segundo capítulo");
    const available = await studentApi.get("/api/learn/journeys/" + journey.id +
      "/contents/" + journey.stages[2].id, { headers: studentHeaders });
    await ok(available, "Conteúdo liberado");
    expect((await available.json()) as { body: string }).toHaveProperty("body", "# Conteúdo 3");

    await learner.goto(journeyUrl);
    await expect(picker.getByRole("button", {name:"Trilha"})).toHaveAttribute("aria-pressed","true");
    await trail.getByRole("link",{name:/Avançado/}).click();
    await expect(learner.getByText("Conteúdo 3",{exact:true})).toBeVisible();
    await learner.getByRole("button",{name:"Concluir conteúdo"}).click();
    await expect.poll(async () => (await projection()).progress.completedContents).toBe(1);
    await ok(await api.patch("/api/journeys/" + journey.id + "/release", {
      data: { releasedChapterCount: 1 }, headers: teacherHeaders,
    }), "Bloquear novamente");
    expect((await projection()).progress.completedContents).toBe(1);
    expect((await projection()).modules[1].contents[0].state).toBe("LOCKED");
    await learner.goto(journeyUrl);
    await expect(trail).toBeVisible();
    await expect(trail.getByRole("link",{name:/Avançado/})).toHaveCount(0);
    await expect(trail.getByText("Bloqueado · Aguarde a liberação deste capítulo pelo professor.")).toBeVisible();
    await expect(learner.getByRole("progressbar",{name:"Progresso da jornada"})).toHaveAttribute("aria-valuenow","33");
    await learner.goto(advancedUrl);
    await expect(learner.getByText(/Não foi possível abrir este conteúdo/)).toBeVisible();
    await expect(learner.getByText("Conteúdo 3",{exact:true})).toHaveCount(0);
    await expect(learner.getByRole("button",{name:"Concluir conteúdo"})).toHaveCount(0);

    await ok(await api.patch("/api/journeys/" + journey.id + "/release", {
      data: { releasedChapterCount: 2 }, headers: teacherHeaders,
    }), "Restaurar acesso");
    expect((await projection()).modules[1].contents[0].state).toBe("COMPLETED");
    await learner.goto(journeyUrl);
    await expect(trail.getByRole("link",{name:/Avançado.*Concluído.*Revisar/})).toBeVisible();
    await trail.getByRole("link",{name:/Avançado.*Concluído.*Revisar/}).click();
    await expect(learner.getByText("Conteúdo 3",{exact:true})).toBeVisible();
    await expect(learner.getByRole("button",{name:"Concluir conteúdo"})).toHaveCount(0);
    expect((await projection()).progress.completedContents).toBe(1);

  } finally {
    await learnerContext?.close();
    if (sessionId && teacherHeaders) {
      await api.post("/api/sessions/" + sessionId + "/finish", { headers: teacherHeaders }).catch(() => undefined);
    }
    if (classroomId && teacherHeaders) {
      await api.delete("/api/classrooms/" + classroomId, {
        headers: teacherHeaders, data: { confirmationName: "Turma gradual " + suffix },
      }).catch(() => undefined);
    }
    await studentApi.dispose();
    await api.dispose();
  }
});
