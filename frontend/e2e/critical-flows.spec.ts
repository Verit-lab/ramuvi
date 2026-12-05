import {
  expect,
  request,
  test,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from "./fixtures";

type ClassroomView = { id: string; name: string };
type StudentView = { id: string; name: string; nickname: string | null };
type SessionView = { id: string; title: string };
type JoinCodeView = { code: string; expiresAt: string };
type ActivityView = {
  id: string;
  questions: Array<{ id: string; statement: string }>;
};
type WordCloudState = { round: { id: string; prompt: string } | null };
type PollState = { round: { id: string; prompt: string } | null };
type SessionEventView = { eventType: string };

const apiBaseUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const teacherUsername = process.env.E2E_TEACHER_USERNAME ?? "professor";
const teacherPassword =
  process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function expectOk(response: APIResponse, operation: string) {
  if (!response.ok()) {
    throw new Error(
      `${operation} falhou (${response.status()}): ${await response.text()}`,
    );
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

async function createSessionFixture(
  api: APIRequestContext,
  csrfHeaders: Record<string, string>,
  label: string,
  extraStudents = 0,
) {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const classroomName = `Turma ${label} ${suffix}`;
  const studentName = `Aluno ${label} ${suffix}`;
  const studentNickname = `${label}-${suffix.slice(-6)}`;
  const registration = `${label}-${suffix}`;
  const sessionTitle = `Sessão ${label} ${suffix}`;

  const classroomResponse = await api.post("/api/classrooms", {
    data: { name: classroomName, code: null },
    headers: csrfHeaders,
  });
  await expectOk(classroomResponse, "Criação da turma E2E");
  const classroom = (await classroomResponse.json()) as ClassroomView;

  const studentResponse = await api.post("/api/students", {
    data: { registration, name: studentName, nickname: studentNickname },
    headers: csrfHeaders,
  });
  await expectOk(studentResponse, "Criação do aluno E2E");
  const student = (await studentResponse.json()) as StudentView;

  const enrollment = await api.post(`/api/classrooms/${classroom.id}/students/${student.id}`, {
    headers: csrfHeaders,
  });
  await expectOk(enrollment, "Matrícula E2E");

  const extraParticipants: Array<{ registration: string; nickname: string }> = [];
  const presentStudentIds = [student.id];
  for (let index = 0; index < extraStudents; index += 1) {
    const otherRegistration = `${label}-${suffix}-PEER-${index}`;
    const nickname = `${label}-peer-${index}`;
    const otherStudent = await api.post("/api/students", {
      data: {
        registration: otherRegistration,
        name: `Estudante pares ${suffix}-${index}`,
        nickname,
      },
      headers: csrfHeaders,
    });
    await expectOk(otherStudent, "Criação de colega para discussão");
    const participant = (await otherStudent.json()) as StudentView;
    const enroll = await api.post(`/api/classrooms/${classroom.id}/students/${participant.id}`, {
      headers: csrfHeaders,
    });
    await expectOk(enroll, "Matrícula de colega para discussão");
    presentStudentIds.push(participant.id);
    extraParticipants.push({ registration: otherRegistration, nickname });
  }

  const sessionResponse = await api.post("/api/sessions", {
    data: {
      classroomId: classroom.id,
      title: sessionTitle,
      presentStudentIds,
    },
    headers: csrfHeaders,
  });
  await expectOk(sessionResponse, "Criação da sessão E2E");
  const session = (await sessionResponse.json()) as SessionView;

  const joinCodeResponse = await api.get(`/api/sessions/${session.id}/join-code`);
  await expectOk(joinCodeResponse, "Código de entrada E2E");
  const joinCode = (await joinCodeResponse.json()) as JoinCodeView;

  return {
    suffix,
    classroom,
    classroomName,
    student,
    studentName,
    studentNickname,
    registration,
    session,
    sessionTitle,
    joinCode,
    extraParticipants,
  };
}

async function joinParticipant(
  page: Page,
  code: string,
  classroomName: string,
  registration: string,
  displayName: string,
) {
  await page.goto(`/join?code=${encodeURIComponent(code)}`);
  await expect(page.getByText(classroomName, { exact: true })).toBeVisible();
  await page.getByPlaceholder("Matrícula, e-mail ou nome").fill(registration);
  await page.getByRole("button", { name: "Entrar na sessão" }).click();
  await expect(page.getByRole("heading", { name: displayName })).toBeVisible();
  await expect(page.getByText("Conectado", { exact: true })).toBeVisible();
}

async function openProjector(
  browser: Browser,
  code: string,
  classroomName: string,
) {
  // The projector is a room display, independent of the teacher/participant
  // viewport. Preserve its desktop header assertions in both browser engines.
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false,
  });
  const page = await context.newPage();
  await page.goto(`/projector?code=${encodeURIComponent(code)}`);
  await expect(page.getByText(classroomName, { exact: true })).toBeVisible();
  await expect(page.getByText("Modo Projetor", { exact: true })).toBeVisible();

  await expect(page.getByText("Sincronizado", { exact: true })).toBeVisible({

    timeout: 10_000,

  });
  return { context, page };
}

test("nuvem: prévia docente acompanha o limite configurado em desktop e celular", async ({ page }) => {
  const { api, csrfHeaders } = await authenticatedApi();
  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "CLOUD-PREVIEW");
    await page.goto("/teach");
    await page.getByLabel("Usuário").fill(teacherUsername);
    await page.getByLabel("Senha", { exact: true }).fill(teacherPassword);
    const [login] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/auth/login")),
      page.getByRole("button", { name: "Entrar", exact: true }).click(),
    ]);
    expect(login.status(), await login.text()).toBe(200);
    await page.locator("article.overview-class-card").filter({ hasText: fixture.classroomName }).click();
    await page.getByRole("button", { name: /^Retomar sessão/ }).click();
    const menu = page.getByRole("button", { name: "Dinâmicas da Arena" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("button", { name: "Nuvem de Palavras", exact: true }).click();
    const limit = page.getByRole("combobox", { name: "Respostas por aluno" });
    const preview = page.getByRole("group", { name: "Prévia das respostas do aluno" });
    await expect(preview).toBeVisible();
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const count of [1, 5, 6, 10]) {
        await limit.selectOption(String(count));
        await expect(preview.getByText("Uma palavra ou expressão", { exact: true })).toHaveCount(count);
      }
      const bounds = await preview.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
    }
  } finally {
    await api.dispose();
  }
});

test("professor entra na Arena e participante reconecta à sessão", async ({
  browser,
  page,
}) => {
  const { api, csrfHeaders } = await authenticatedApi();
  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "E2E");

    await page.goto("/teach");
    await page.getByLabel("Usuário").fill(teacherUsername);
    await page.getByLabel("Senha", { exact: true }).fill(teacherPassword);
    const [browserLogin] = await Promise.all([
      page.waitForResponse((response) =>
        response.url().endsWith("/api/auth/login"),
      ),
      page.getByRole("button", { name: "Entrar", exact: true }).click(),
    ]);
    expect(browserLogin.status(), await browserLogin.text()).toBe(200);

    const classroomCard = page
      .locator("article.overview-class-card")
      .filter({ hasText: fixture.classroomName });
    await expect(classroomCard).toBeVisible();
    await classroomCard.click();
    await expect(
      page.getByRole("heading", { name: fixture.classroomName }),
    ).toBeVisible();
    await expect(page.getByTitle("Trocar turma")).toContainText(
      fixture.classroomName,
    );
    await page.getByRole("button", { name: /^Retomar sessão/ }).click();
    await expect(page.locator("aside.arena-cockpit-nav")).toBeVisible();
    const arenaNav = page.getByRole("complementary", { name: "Ferramentas da Arena" });
    await expect(arenaNav.getByRole("button", { name: "Voltar para Turmas" })).toBeVisible();
    const mobileMenu = arenaNav.getByRole("button", { name: "Dinâmicas da Arena" });
    if (await mobileMenu.isVisible()) {
      await mobileMenu.click();
      const menu = page.getByRole("dialog", { name: "Menu da Arena" });
      await expect(menu.getByRole("button", { name: "Roteiro da Arena" })).toBeVisible();
      await menu.getByRole("button", { name: "Fechar menu da Arena" }).click();
      await expect(menu).toHaveCount(0);
    }
    // Wide rail carries the complete signature. Compact rail uses the official
    // symbol, with the same accessible home action.
    const brand = arenaNav.getByRole("button", { name: "Voltar para Turmas" });
    const compact = await page.evaluate(() => matchMedia("(max-width: 72rem)").matches);
    if (compact) {
      await expect(brand.locator("svg.arena-brand-symbol")).toBeVisible();
      await expect(brand.locator("svg.arena-brand-lockup")).toBeHidden();
    } else {
      await expect(brand.getByRole("img", { name: "Ramuvi Teach", exact: true })).toBeVisible();
      await expect(brand.locator("svg.arena-brand-symbol")).toBeHidden();
    }
    await expect(
      page.getByRole("navigation", { name: "Turma atual" })
        .getByRole("button", { name: `Voltar para a turma ${fixture.classroomName}` }),
    ).toBeVisible();

    const participantContext = await browser.newContext();
    const participantPage = await participantContext.newPage();
    try {
      await joinParticipant(
        participantPage,
        fixture.joinCode.code,
        fixture.classroomName,
        fixture.registration,
        fixture.studentNickname,
      );

      await participantPage.reload();
      await expect(
        participantPage.getByRole("heading", { name: fixture.studentNickname }),
      ).toBeVisible();
      await expect(
        participantPage.getByText("Conectado", { exact: true }),
      ).toBeVisible();
    } finally {
      await participantContext.close();
    }
  } finally {
    await api.dispose();
  }
});

// Regression for a real iPhone report: Accessibility popover previously
// anchored to the trigger and overflowed left of the viewport. Chrome + WebKit
// CI emulate viewports; the physical Safari gate stays separately required.
test("atividade no celular: acessibilidade por ícone não sai da tela", async ({ browser }) => {
  const { api, csrfHeaders } = await authenticatedApi();
  const participantContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const participantPage = await participantContext.newPage();
  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "ACCESS");
    const activity = await api.post("/api/activities", {
      headers: csrfHeaders,
      data: {
        classroomId: fixture.classroom.id,
        title: "Acessibilidade QA " + fixture.suffix,
        topic: "Acessibilidade",
        points: 10,
        onTimeBonus: 0,
        resource: { kind: "INTERNAL", platform: null, url: null },
        questions: [{
          id: null, type: "OPEN", statement: "Descreva o que aprendeu.",
          difficulty: "EASY", points: 10, options: [],
          answer: null, expectedAnswer: "Resumo",
          explanation: null, code: null, language: null,
          expectedOutcome: null, evaluationCriteria: [],
        }, {
          id: null, type: "TRUE_FALSE", statement: "Um smartphone é um computador.",
          difficulty: "EASY", points: 1, options: [],
          answer: true, expectedAnswer: null, explanation: null, code: null, language: null,
          expectedOutcome: null, evaluationCriteria: [],
        }],
      },
    });
    await expectOk(activity, "Atividade para teste mobile");
    await joinParticipant(participantPage, fixture.joinCode.code, fixture.classroomName, fixture.registration, fixture.studentNickname);
    await participantPage.getByRole("button", { name: "Atividades", exact: true }).click();
    await participantPage.getByRole("button", { name: "Iniciar atividade" }).click();
    await expect(participantPage.getByRole("dialog", { name: /Atividade Acessibilidade QA/ })).toBeVisible();
    const toggle = participantPage.locator('summary[aria-label="Acessibilidade"]');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("title", "Ajustar acessibilidade");

    for (const width of [320, 390, 430]) {
      await participantPage.setViewportSize({ width, height: 844 });
      await toggle.click();
      const panel = participantPage.getByRole("group", { name: "Opções de acessibilidade da atividade" });
      await expect(panel).toBeVisible();
      await expect(panel.getByLabel("Tema da interface")).toBeVisible();
      const bounds = await panel.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return {
          left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
          width: document.documentElement.clientWidth, height: window.innerHeight,
        };
      });
      expect(bounds.left, "menu não pode sair pela esquerda").toBeGreaterThanOrEqual(0);
      expect(bounds.right, "menu não pode sair pela direita").toBeLessThanOrEqual(bounds.width + 1);
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom, "menu deve ser totalmente visível ou rolável na área disponível").toBeLessThanOrEqual(bounds.height + 1);
      // The panel must not expand the application horizontally.
      const pageOverflow = await participantPage.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(pageOverflow).toBeLessThanOrEqual(2);
      await participantPage.keyboard.press("Escape");
      await expect(panel).not.toBeVisible();
      await expect(toggle).toBeFocused();
    }
    await expect(participantPage.getByText("Questão 1 de 2", { exact: true })).toBeVisible();
    await expect(participantPage.getByRole("dialog", { name: /Atividade Acessibilidade QA/ }).getByText("RAMUVI", { exact: true })).not.toBeVisible();
    await participantPage.getByRole("button", { name: "Próxima →" }).click();
    await expect(participantPage.getByText("Questão 2 de 2", { exact: true })).toBeVisible();
    const truth = participantPage.getByRole("radio", { name: "Verdadeiro", exact: true });
    const falsity = participantPage.getByRole("radio", { name: "Falso", exact: true });
    await expect(truth).toBeAttached();
    await expect(falsity).toBeAttached();
    await expect(participantPage.getByPlaceholder("Digite sua resposta...")).toHaveCount(0);
    await participantPage.getByText("Falso", { exact: true }).click();
    await expect(falsity).toBeChecked();
    await participantPage.getByRole("button", { name: "← Anterior" }).click();
    await participantPage.getByRole("button", { name: "Próxima →" }).click();
    await expect(falsity).toBeChecked();
    await toggle.click();
    await participantPage.getByRole("button", { name: "Fechar atividade" }).click();
    await expect(participantPage.getByRole("group", { name: "Opções de acessibilidade da atividade" })).not.toBeVisible();
  } finally {
    await participantContext.close();
    await api.dispose();
  }
});

test("roteiro preparado sincroniza slide, questão, nuvem, votação e timeline", async ({
  browser,
}) => {
  const { api, csrfHeaders } = await authenticatedApi();
  const participantContext = await browser.newContext();
  const participantPage = await participantContext.newPage();
  let projectorContext:
    | Awaited<ReturnType<typeof openProjector>>["context"]
    | undefined;

  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "FLOW");
    const slideTitle = `Slide FLOW ${fixture.suffix}`;
    const questionText = `Qual alternativa identifica o FLOW ${fixture.suffix}?`;
    const cloudPrompt = `Uma palavra para FLOW ${fixture.suffix}`;
    const cloudWord = `Contrato${fixture.suffix.slice(-6)}`;
    const pollPrompt = `O FLOW ${fixture.suffix} ficou claro?`;
    const pollYes = `Sim ${fixture.suffix.slice(-4)}`;
    const pollNo = `Não ${fixture.suffix.slice(-4)}`;

    const activityResponse = await api.post("/api/activities", {
      headers: csrfHeaders,
      data: {
        classroomId: fixture.classroom.id,
        title: `Atividade FLOW ${fixture.suffix}`,
        topic: "E2E",
        points: 100,
        onTimeBonus: 0,
        resource: { kind: "INTERNAL", platform: null, url: null },
        questions: [
          {
            id: null,
            type: "MULTIPLE_CHOICE",
            statement: questionText,
            difficulty: "EASY",
            points: 10,
            options: [
              { id: "a", text: "Alternativa A" },
              { id: "b", text: "Alternativa B" },
              { id: "c", text: "Alternativa C" },
              { id: "d", text: "Alternativa D" },
            ],
            answer: "a",
            expectedAnswer: null,
            explanation: null,
            code: null,
            language: null,
            expectedOutcome: null,
            evaluationCriteria: [],
          },
        ],
      },
    });
    await expectOk(activityResponse, "Criação da atividade do Live Flow");
    const activity = (await activityResponse.json()) as ActivityView;
    const questionId = activity.questions[0]?.id;
    expect(questionId).toBeTruthy();

    const stepsResponse = await api.put(
      `/api/activities/${activity.id}/steps`,
      {
        headers: csrfHeaders,
        data: [
          {
            id: null,
            type: "SLIDE",
            title: slideTitle,
            instructions: null,
            questionId: null,
            slideContent: `# ${slideTitle}\n- integração ponta a ponta`,
            wordCloud: null,
            poll: null,
          },
          {
            id: null,
            type: "QUESTION",
            title: "Questão E2E",
            instructions: "Escolha mentalmente uma alternativa.",
            questionId,
            slideContent: null,
            wordCloud: null,
            poll: null,
          },
          {
            id: null,
            type: "WORD_CLOUD",
            title: "Nuvem E2E",
            instructions: null,
            questionId: null,
            slideContent: null,
            wordCloud: {
              prompt: cloudPrompt,
              maxWordsPerParticipant: 10,
              liveReveal: false,
            },
            poll: null,
          },
          {
            id: null,
            type: "POLL",
            title: "Votação E2E",
            instructions: null,
            questionId: null,
            slideContent: null,
            wordCloud: null,
            poll: {
              prompt: pollPrompt,
              liveResults: false,
              options: [
                { id: "yes", text: pollYes },
                { id: "no", text: pollNo },
              ],
            },
          },
        ],
      },
    );
    await expectOk(stepsResponse, "Persistência do roteiro E2E");

    const arenaResponse = await api.put(
      `/api/sessions/${fixture.session.id}/mechanics/arena`,
      {
        headers: csrfHeaders,
        data: { activityId: activity.id },
      },
    );
    await expectOk(arenaResponse, "Seleção da atividade no Arena E2E");

    await joinParticipant(
      participantPage,
      fixture.joinCode.code,
      fixture.classroomName,
      fixture.registration,
      fixture.studentNickname,
    );
    const projector = await openProjector(
      browser,
      fixture.joinCode.code,
      fixture.classroomName,
    );
    projectorContext = projector.context;

    const start = await api.post(
      `/api/sessions/${fixture.session.id}/mechanics/arena/flow/start`,
      { headers: csrfHeaders },
    );
    await expectOk(start, "Início do Live Flow E2E");
    await expect(
      projector.page.getByRole("heading", {
        level: 1,
        name: slideTitle,
        exact: true,
      }),
    ).toBeVisible();

    const question = await api.post(
      `/api/sessions/${fixture.session.id}/mechanics/arena/flow/next`,
      { headers: csrfHeaders },
    );
    await expectOk(question, "Avanço para questão E2E");
    await expect(
      projector.page.getByText(questionText, { exact: true }),
    ).toBeVisible();
    await expect(
      participantPage.getByText(questionText, { exact: true }),
    ).toBeVisible();

    const cloud = await api.post(
      `/api/sessions/${fixture.session.id}/mechanics/arena/flow/next`,
      { headers: csrfHeaders },
    );
    await expectOk(cloud, "Avanço para Nuvem E2E");
    await expect(
      participantPage.getByText(cloudPrompt, { exact: true }),
    ).toBeVisible();
    await expect(
      projector.page.getByText(cloudPrompt, { exact: true }),
    ).toBeVisible();
    await expect(participantPage.getByRole("textbox", { name: /^Resposta (?:[1-9]|10)$/ })).toHaveCount(10);
    await participantPage.getByRole("textbox", { name: "Resposta 1", exact: true }).fill(cloudWord);
    await participantPage.getByRole("textbox", { name: "Resposta 2", exact: true }).fill("Deep fake");
    const liveSections = participantPage.getByRole("navigation", { name: "Seções da sessão" });
    await liveSections.getByRole("button", { name: "Materiais" }).click();
    await expect(participantPage.getByText("Nenhum material liberado para consulta nesta sessão.")).toBeVisible();
    await liveSections.getByRole("button", { name: "Atividades" }).click();
    await expect(participantPage.getByRole("heading", { name: "Entregas da turma" })).toBeVisible();
    await liveSections.getByRole("button", { name: "Dinâmica" }).click();
    await expect(participantPage.getByRole("textbox", { name: "Resposta 1", exact: true })).toHaveValue(cloudWord);
    await expect(participantPage.getByRole("textbox", { name: "Resposta 2", exact: true })).toHaveValue("Deep fake");
    await participantPage.getByRole("textbox", { name: "Resposta 3", exact: true }).fill("Deepfake");
    await participantPage.getByRole("button", { name: "Enviar respostas (3)", exact: true }).click();
    await expect(participantPage.getByRole("textbox", { name: /Resposta [1-2] · registrada/ })).toHaveCount(2);
    await expect(participantPage.getByRole("textbox", { name: "Resposta 1 · registrada", exact: true })).toHaveValue(cloudWord);
    await expect(participantPage.getByRole("textbox", { name: "Resposta 3", exact: true })).toHaveValue("Deepfake");
    await participantPage.getByRole("textbox", { name: "Resposta 3", exact: true }).fill("Phishing");
    await participantPage.getByRole("button", { name: "Enviar respostas (1)", exact: true }).click();
    await expect(participantPage.getByRole("textbox", { name: "Resposta 3 · registrada", exact: true })).toHaveValue("Phishing");
    for (let i = 4; i <= 10; i++) {
      await participantPage.getByRole("textbox", { name: `Resposta ${i}`, exact: true }).fill(`Termo ${i}`);
    }
    await participantPage.getByRole("button", { name: "Enviar respostas (7)", exact: true }).click();
    await expect(participantPage.getByRole("textbox", { name: /^Resposta (?:[1-9]|10) · registrada$/ })).toHaveCount(10);
    await expect(participantPage.getByText("Envio concluído. Aguarde o professor.")).toBeVisible();

    const cloudStateResponse = await api.get(
      `/api/sessions/${fixture.session.id}/word-cloud`,
    );
    await expectOk(cloudStateResponse, "Leitura da Nuvem E2E");
    const cloudState = (await cloudStateResponse.json()) as WordCloudState;
    expect(cloudState.round?.id).toBeTruthy();
    const revealCloud = await api.post(
      `/api/sessions/${fixture.session.id}/word-cloud/${cloudState.round!.id}/reveal`,
      { headers: csrfHeaders },
    );
    await expectOk(revealCloud, "Reveal da Nuvem E2E");
    await expect(
      projector.page.getByText(cloudWord, { exact: true }),
    ).toBeVisible();

    const poll = await api.post(
      `/api/sessions/${fixture.session.id}/mechanics/arena/flow/next`,
      { headers: csrfHeaders },
    );
    await expectOk(poll, "Avanço para Poll E2E");
    await expect(
      participantPage.getByText(pollPrompt, { exact: true }),
    ).toBeVisible();
    await expect(
      projector.page.getByText(pollPrompt, { exact: true }),
    ).toBeVisible();
    await participantPage
      .getByRole("button", { name: new RegExp(pollYes) })
      .click();
    await expect(
      participantPage.getByText(
        "Seu voto foi registrado. Você pode acompanhar o estado desta rodada aqui.",
      ),
    ).toBeVisible();

    const pollStateResponse = await api.get(
      `/api/sessions/${fixture.session.id}/poll`,
    );
    await expectOk(pollStateResponse, "Leitura da Poll E2E");
    const pollState = (await pollStateResponse.json()) as PollState;
    expect(pollState.round?.id).toBeTruthy();
    const revealPoll = await api.post(
      `/api/sessions/${fixture.session.id}/poll/${pollState.round!.id}/reveal`,
      { headers: csrfHeaders },
    );
    await expectOk(revealPoll, "Reveal da Poll E2E");
    const winningPollOption = projector.page
      .getByText(`A. ${pollYes}`, { exact: true })
      .locator("..");
    await expect(winningPollOption).toContainText("100%");

    await projector.page.reload();
    await expect(
      projector.page.getByText(pollPrompt, { exact: true }),
    ).toBeVisible();
    await expect(winningPollOption).toContainText("100%");

    const eventsResponse = await api.get(
      `/api/sessions/${fixture.session.id}/events`,
    );
    await expectOk(eventsResponse, "Timeline E2E");
    const events = (await eventsResponse.json()) as SessionEventView[];
    const eventTypes = events.map((event) => event.eventType);
    expect(eventTypes).toEqual(
      expect.arrayContaining([
        "SESSION_STARTED",
        "ARENA_SOURCE_SELECTED",
        "FLOW_STARTED",
        "FLOW_STEP_CHANGED",
        "WORD_CLOUD_OPENED",
        "WORD_CLOUD_REVEALED",
        "POLL_OPENED",
        "POLL_REVEALED",
      ]),
    );
  } finally {
    if (projectorContext) await projectorContext.close();
    await participantContext.close();
    await api.dispose();
  }
});

test("Buzzer e Boss permanecem sincronizados entre participante e Projetor", async ({
  browser,
}) => {
  const { api, csrfHeaders } = await authenticatedApi();
  const participantContext = await browser.newContext();
  const participantPage = await participantContext.newPage();
  let projectorContext:
    | Awaited<ReturnType<typeof openProjector>>["context"]
    | undefined;

  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "RUNTIME");
    await joinParticipant(
      participantPage,
      fixture.joinCode.code,
      fixture.classroomName,
      fixture.registration,
      fixture.studentNickname,
    );
    const projector = await openProjector(
      browser,
      fixture.joinCode.code,
      fixture.classroomName,
    );
    projectorContext = projector.context;

    const openBuzzer = await api.post(
      `/api/sessions/${fixture.session.id}/buzzer/open`,
      { headers: csrfHeaders },
    );
    await expectOk(openBuzzer, "Abertura do Buzzer E2E");
    await expect(
      participantPage.getByRole("heading", { name: "Valendo!" }),
    ).toBeVisible();
    await participantPage.getByRole("button", { name: "APERTAR" }).click();
    await expect(
      participantPage.getByRole("heading", { name: "Você é o 1º" }),
    ).toBeVisible();
    await expect(
      projector.page.getByText(fixture.studentNickname, { exact: true }),
    ).toBeVisible();

    const closeBuzzer = await api.post(
      `/api/sessions/${fixture.session.id}/buzzer/close`,
      { headers: csrfHeaders },
    );
    await expectOk(closeBuzzer, "Fechamento do Buzzer E2E");

    const bossName = `Legacy Monolith ${fixture.suffix.slice(-6)}`;
    const startBoss = await api.post(
      `/api/sessions/${fixture.session.id}/mechanics/boss`,
      {
        headers: csrfHeaders,
        data: { name: bossName, maxHp: 10 },
      },
    );
    await expectOk(startBoss, "Início do Boss E2E");
    await expect(
      projector.page.getByText(bossName, { exact: true }),
    ).toBeVisible();
    await expect(
      participantPage.getByText(bossName, { exact: true }),
    ).toBeVisible();
    await expect(
      projector.page.getByText("10 HP", { exact: true }),
    ).toBeVisible();

    const defeatBoss = await api.post(
      `/api/sessions/${fixture.session.id}/mechanics/boss/damage`,
      {
        headers: csrfHeaders,
        data: { amount: 10 },
      },
    );
    await expectOk(defeatBoss, "Dano final do Boss E2E");
    await expect(projector.page.getByText(/BOSS DERROTADO/)).toBeVisible();
    await expect(participantPage.getByText(/BOSS DERROTADO/)).toBeVisible();
  } finally {
    if (projectorContext) await projectorContext.close();
    await participantContext.close();
    await api.dispose();
  }
});

test("Quiz completo preserva resposta no reconnect, revela no Projetor e gera ScoreEvent", async ({
  browser,
}) => {
  test.setTimeout(60_000);

  const { api, csrfHeaders } = await authenticatedApi();
  const participantContext = await browser.newContext();
  const participantPage = await participantContext.newPage();
  let projectorContext: { close: () => Promise<void> } | undefined;

  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "QUIZ");
    const questionText = `Qual alternativa fecha o Quiz E2E ${fixture.suffix}?`;
    const correctText = `Resposta correta ${fixture.suffix.slice(-5)}`;

    const activityResponse = await api.post("/api/activities", {
      headers: csrfHeaders,
      data: {
        classroomId: fixture.classroom.id,
        title: `Atividade Quiz E2E ${fixture.suffix}`,
        topic: "Quiz E2E",
        points: 100,
        onTimeBonus: 0,
        resource: { kind: "INTERNAL", platform: null, url: null },
        questions: [
          {
            id: null,
            type: "MULTIPLE_CHOICE",
            statement: questionText,
            difficulty: "EASY",
            points: 10,
            options: [
              { id: "a", text: correctText },
              { id: "b", text: `Distrator B ${fixture.suffix.slice(-4)}` },
              { id: "c", text: `Distrator C ${fixture.suffix.slice(-4)}` },
              { id: "d", text: `Distrator D ${fixture.suffix.slice(-4)}` },
            ],
            answer: "a",
            expectedAnswer: null,
            explanation:
              "A alternativa A é a resposta autorada para o gate E2E.",
            code: null,
            language: null,
            expectedOutcome: null,
            evaluationCriteria: [],
          },
        ],
      },
    });
    await expectOk(activityResponse, "Criação da atividade Quiz E2E");
    const activity = (await activityResponse.json()) as ActivityView;
    const questionId = activity.questions[0]?.id;
    expect(questionId).toBeTruthy();

    const prepareResponse = await api.post(
      `/api/sessions/${fixture.session.id}/quiz`,
      {
        headers: csrfHeaders,
        data: { questionId },
      },
    );
    await expectOk(prepareResponse, "Preparação do Quiz E2E");
    const prepared = (await prepareResponse.json()) as {
      round: { id: string; status: string } | null;
    };
    expect(prepared.round?.status).toBe("READY");
    const roundId = prepared.round?.id;
    expect(roundId).toBeTruthy();

    await joinParticipant(
      participantPage,
      fixture.joinCode.code,
      fixture.classroomName,
      fixture.registration,
      fixture.studentNickname,
    );

    const projector = await openProjector(
      browser,
      fixture.joinCode.code,
      fixture.classroomName,
    );
    projectorContext = projector.context;

    const openResponse = await api.post(
      `/api/sessions/${fixture.session.id}/quiz/${roundId}/open`,
      { headers: csrfHeaders },
    );
    await expectOk(openResponse, "Abertura do Quiz E2E");

    await expect(
      participantPage.getByRole("heading", { name: questionText }),
    ).toBeVisible();
    await expect(
      projector.page.getByRole("heading", { name: questionText }),
    ).toBeVisible();

    await expect(
      projector.page.getByText("Resultados protegidos", { exact: true }),
    ).toBeVisible();
    await expect(
      projector.page.getByText("RESPOSTA CORRETA", { exact: true }),
    ).toHaveCount(0);

    await participantPage
      .getByRole("radio", { name: new RegExp(correctText) })
      .click();
    await expect(
      participantPage.getByText(/^Resposta registrada/),
    ).toBeVisible();

    // Reload exercises participant token restoration + authoritative runtime snapshot.
    await participantPage.reload();
    await expect(
      participantPage.getByRole("heading", { name: questionText }),
    ).toBeVisible();
    await expect(
      participantPage.getByText(/^Resposta registrada/),
    ).toBeVisible();

    const lockResponse = await api.post(
      `/api/sessions/${fixture.session.id}/quiz/${roundId}/lock`,
      { headers: csrfHeaders },
    );
    await expectOk(lockResponse, "Bloqueio/avaliação do Quiz E2E");

    const scoreResponse = await api.get(
      `/api/score-events?classroomId=${encodeURIComponent(fixture.classroom.id)}`,
    );
    await expectOk(scoreResponse, "Consulta de ScoreEvent do Quiz E2E");
    const scores = (await scoreResponse.json()) as Array<{
      studentId: string;
      points: number;
      source: string;
      questionId: string | null;
    }>;
    const quizScores = scores.filter(
      (score) => score.source === "QUIZ" && score.questionId === questionId,
    );
    expect(quizScores).toHaveLength(1);
    expect(quizScores[0]?.studentId).toBe(fixture.student.id);
    expect(quizScores[0]?.points).toBe(10);

    const revealResponse = await api.post(
      `/api/sessions/${fixture.session.id}/quiz/${roundId}/reveal`,
      { headers: csrfHeaders },
    );
    await expectOk(revealResponse, "Reveal do Quiz E2E");

    await expect(
      projector.page.getByText("RESPOSTA CORRETA", { exact: true }),
    ).toBeVisible();
    await expect(
      projector.page
        .getByText("RESPOSTA CORRETA", { exact: true })
        .locator(".."),
    ).toContainText(correctText);

    // Snapshot REST/realtime must preserve revealed correction after reload.
    await projector.page.reload();
    await expect(
      projector.page.getByText("RESPOSTA CORRETA", { exact: true }),
    ).toBeVisible();
    await expect(
      projector.page
        .getByText("RESPOSTA CORRETA", { exact: true })
        .locator(".."),
    ).toContainText(correctText);
  } finally {
    await projectorContext?.close().catch(() => {});
    await participantContext.close().catch(() => {});
    await api.dispose();
  }
});


test("Verificar aprendizagem preserva reconnect, revela correção e gera Evidence sem XP", async ({
  browser,
  page,
}) => {
  test.setTimeout(75_000);

  const { api, csrfHeaders } = await authenticatedApi();
  const participantContext = await browser.newContext();
  const participantPage = await participantContext.newPage();
  let projectorContext: Awaited<ReturnType<typeof openProjector>>["context"] | undefined;

  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "LEARNING-CHECK");
    const targetTitle = `Identificar LEFT JOIN ${fixture.suffix}`;
    const questionText = `Qual JOIN preserva todas as linhas da esquerda? ${fixture.suffix}`;
    const correctText = `LEFT JOIN ${fixture.suffix.slice(-5)}`;
    const distractorA = `INNER JOIN ${fixture.suffix.slice(-5)}`;
    const distractorC = `RIGHT JOIN ${fixture.suffix.slice(-5)}`;
    const distractorD = `CROSS JOIN ${fixture.suffix.slice(-5)}`;

    await page.goto("/teach");
    await page.getByLabel("Usuário").fill(teacherUsername);
    await page.getByLabel("Senha", { exact: true }).fill(teacherPassword);
    const [browserLogin] = await Promise.all([
      page.waitForResponse((response) =>
        response.url().endsWith("/api/auth/login"),
      ),
      page.getByRole("button", { name: "Entrar", exact: true }).click(),
    ]);
    expect(browserLogin.status(), await browserLogin.text()).toBe(200);

    const classroomCard = page
      .locator("article.overview-class-card")
      .filter({ hasText: fixture.classroomName });
    await expect(classroomCard).toBeVisible();
    await classroomCard.click();
    await page.getByRole("button", { name: /^Retomar sessão/ }).click();
    await expect(page.locator("aside.arena-cockpit-nav")).toBeVisible();

    await joinParticipant(
      participantPage,
      fixture.joinCode.code,
      fixture.classroomName,
      fixture.registration,
      fixture.studentNickname,
    );

    // v0.12.6: Verificar aprendizagem is the formative mode of the single Quiz entry.
    const mobileMenu = page.getByRole("button", { name: "Dinâmicas da Arena" });
    if (await mobileMenu.isVisible()) await mobileMenu.click();
    await page.getByRole("button", { name: "Quiz", exact: true }).click();
    await page.getByRole("tab", { name: /^Formativo/ }).click();
    await expect(
      page.getByRole("heading", { name: "Verificar aprendizagem" }),
    ).toBeVisible();

    await page.getByText("Criar um novo objetivo", { exact: true }).click();
    await page
      .getByPlaceholder("Ex.: Identificar quando usar LEFT JOIN")
      .fill(targetTitle);
    await page.getByRole("button", { name: "Criar", exact: true }).click();
    await expect(page.getByLabel("Objetivo de aprendizagem")).toHaveValue(
      /.+/,
    );

    await page
      .getByPlaceholder(
        "Ex.: Qual JOIN preserva todas as linhas da tabela da esquerda?",
      )
      .fill(questionText);
    await page.getByPlaceholder("Alternativa A").fill(distractorA);
    await page.getByPlaceholder("Alternativa B").fill(correctText);
    await page.getByPlaceholder("Alternativa C").fill(distractorC);
    await page.getByPlaceholder("Alternativa D").fill(distractorD);
    await page.getByLabel("Marcar alternativa B como correta").check();

    await page
      .getByRole("button", { name: "Preparar verificação", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Abrir respostas", exact: true }),
    ).toBeVisible();

    // v0.12.7 (R-1): the projector follows the formative check, aggregates only.
    const projector = await openProjector(browser, fixture.joinCode.code, fixture.classroomName);
    projectorContext = projector.context;
    const projected = projector.page.getByTestId("projector-learning-check");
    await expect(projected).toHaveCount(0);

    await page
      .getByRole("button", { name: "Abrir respostas", exact: true })
      .click();
    await expect(projected.getByRole("heading", { name: questionText })).toBeVisible();
    await expect(projected).toContainText("EM ANDAMENTO");
    await expect(projected).toContainText(correctText);
    await expect(projected).not.toContainText("resposta correta");

    await expect(
      participantPage.getByRole("heading", { name: questionText }),
    ).toBeVisible();
    await expect(
      participantPage.getByText(
        "A correção permanece protegida até o professor revelar o resultado.",
        { exact: true },
      ),
    ).toBeVisible();

    await participantPage
      .getByRole("radio", { name: new RegExp(correctText) })
      .click();
    await expect(
      participantPage.getByText(/^Resposta registrada/),
    ).toBeVisible();

    // Optional self-perception is separate from grading, token-bound and restored after refresh.
    await participantPage.getByRole("button", { name: "Pouca confiança" }).click();
    await expect(participantPage.getByRole("button", { name: "Pouca confiança" }))
      .toHaveAttribute("aria-pressed", "true");
    await participantPage.reload();
    await expect(
      participantPage.getByRole("heading", { name: questionText }),
    ).toBeVisible();
    await expect(
      participantPage.getByText(/^Resposta registrada/),
    ).toBeVisible();
    await expect(
      participantPage.getByRole("radio", { name: new RegExp(correctText) }),
    ).toHaveAttribute("aria-checked", "true");

    await expect(
      page.getByText("respostas recebidas", { exact: true }).locator("..")
        .getByText("1/1", { exact: true }),
    ).toBeVisible();

    await expect(projected).toContainText("1 resposta(s)");
    await expect(projected).not.toContainText(fixture.studentNickname);

    await page
      .getByRole("button", { name: "Bloquear respostas", exact: true })
      .click();
    await expect(projected).toContainText("RESPOSTAS BLOQUEADAS");
    await expect(projected.locator("[data-correct]")).toHaveCount(0);
    // For one student the teacher must not see an individual confidence level.
    await expect(page.getByText("Distribuição indisponível com menos de três declarações.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Revelar correção", exact: true }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Revelar correção", exact: true })
      .click();

    await expect(
      participantPage.getByText(
        "Resposta correta. Esta checagem foi registrada como evidência de aprendizagem.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      participantPage.getByText("correta", { exact: true }),
    ).toBeVisible();

    await expect(
      page.getByText("100%", { exact: true }).first(),
    ).toBeVisible();
    await expect(projected).toContainText("CORREÇÃO REVELADA");
    await expect(projected.locator("[data-correct]")).toContainText(correctText);
    await expect(projected.locator("[data-correct]")).toContainText("1 · 100%");
    // Reconnect: a fresh projector rebuilds the same public state from the snapshot.
    await projector.page.reload();
    await expect(projected.locator("[data-correct]")).toContainText(correctText);
    await expect(projected).not.toContainText(fixture.studentNickname);
    await expect(
      page.getByText(/1 evidência\(s\) de aprendizagem persistida\(s\)/),
    ).toBeVisible();

    const scoreResponse = await api.get(
      `/api/score-events?classroomId=${encodeURIComponent(fixture.classroom.id)}`,
    );
    await expectOk(scoreResponse, "Consulta de XP após Learning Check");
    const scores = (await scoreResponse.json()) as Array<unknown>;
    expect(scores).toHaveLength(0);

    await page
      .getByRole("button", { name: "Encerrar verificação", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Nova verificação", exact: true }),
    ).toBeVisible();

    await participantPage.reload();
    await expect(
      participantPage.getByRole("heading", { name: questionText }),
    ).toBeVisible();
    await expect(
      participantPage.getByText(
        "Resposta correta. Esta checagem foi registrada como evidência de aprendizagem.",
        { exact: true },
      ),
    ).toBeVisible();
    // v0.10: a valid intervention must preserve the baseline and its denominator.
    await page.getByRole("button", { name: "Iniciar ciclo com esta verificação" }).click();
    await expect(page.getByLabel("Intervenção docente")).toBeVisible();
    await expect(page.getByRole("radio", { name: "Discussão em pares (Peer Instruction)" })).toBeDisabled();
    await page
      .getByLabel("Intervenção docente")
      .fill("Discussão das alternativas e revisão do tema.");
    await page.getByRole("button", { name: "Registrar intervenção" }).click();
    await page.getByRole("button", { name: "Verificar novamente" }).click();
    await expect(page.getByRole("button", { name: "Bloquear respostas" })).toBeVisible();

    await expect(participantPage.getByRole("heading", { name: questionText })).toBeVisible();
    await participantPage.getByRole("radio", { name: new RegExp(distractorA) }).click();
    await expect(participantPage.getByText(/^Resposta registrada/)).toBeVisible();
    await page.getByRole("button", { name: "Bloquear respostas" }).click();
    await page.getByRole("button", { name: "Revelar correção" }).click();
    await page.getByRole("button", { name: "Encerrar verificação" }).click();
    // Clínica do Erro: registrar interpretação sobre um distrator realmente selecionado.
    const clinicPanel = page.getByRole("region", { name: "Clínica do Erro" });
    await clinicPanel.locator("summary").click();
    await expect(clinicPanel.getByRole("group", { name: "Alternativas observadas" })).toBeVisible();
    await clinicPanel.getByRole("group", { name: "Alternativas observadas" })
      .getByRole("radio", { name: new RegExp(distractorA) }).check();
    await clinicPanel.getByLabel("Interpretação ou orientação do professor")
      .fill("Hipótese docente: confusão entre tipos de JOIN; revisar exemplos contrastivos.");
    const savedResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith("/error-clinic/notes") && response.request().method() === "POST",
    );
    await clinicPanel.getByRole("button", { name: "Registrar análise" }).click();
    const savedResponse = await savedResponsePromise;
    expect(savedResponse.status()).toBe(200);
    const savedClinic = (await savedResponse.json()) as { runId: string; notes: unknown[] };
    expect(savedClinic.notes).toHaveLength(1);
    await expect(clinicPanel.getByText(/Hipótese docente: confusão entre tipos de JOIN/)).toBeVisible();
    const persistedClinic = await api.get(
      `/api/sessions/${fixture.session.id}/learning-checks/${savedClinic.runId}/error-clinic`,
    );
    await expectOk(persistedClinic, "Análise docente persistida");
    expect((await persistedClinic.json()) as { notes: unknown[] }).toMatchObject({ notes: [{ optionKey: "a" }] });

    const material = await api.post("/api/library/resources", {
      data: { title: targetTitle, subject: targetTitle, summary: "Revisão dirigida",
        format: "MARKDOWN", sourceType: "MANUAL", body: "# Revisão\nExemplos de JOIN.",
        tags: ["JOIN"], language: "pt-BR" },
      headers: csrfHeaders,
    });
    await expectOk(material, "Material para recuperação");
    const materialId = ((await material.json()) as { id: string }).id;
    await page.getByRole("button", { name: "Comparar com o diagnóstico" }).click();
    await expect(page.getByText("Comparáveis", { exact: true })).toBeVisible();
    await expect(page.getByText(/Variação neste instrumento/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Investigar oscilações de resposta" })).toBeVisible();
    // The consolidated teacher view comes from the same persisted LearningCycle,
    // without confusing self-confidence, participation or XP with verified evidence.
    if (await page.getByRole("button", { name: "Dinâmicas da Arena" }).isVisible()) {
      await page.getByRole("button", { name: "Dinâmicas da Arena" }).click();
    }
    await page.getByRole("button", { name: "Evidências da aprendizagem" }).click();
    const overviewDialog = page.getByRole("dialog", { name: "Evidências da sessão" });
    await expect(overviewDialog.getByRole("heading", { name: targetTitle })).toBeVisible();
    await expect(overviewDialog.getByText("Investigar oscilações de resposta")).toBeVisible();
    await expect(overviewDialog.getByText("Pares comparáveis")).toBeVisible();
    await overviewDialog.locator("summary").filter({ hasText: "Consultar registro da intervenção" }).click();
    await expect(overviewDialog.getByText("Discussão das alternativas e revisão do tema.")).toBeVisible();
    await expect(overviewDialog.getByText("Acerto → acerto")).toBeVisible();
    const overviewResponse = await api.get(`/api/sessions/${fixture.session.id}/learning-overview`);
    await expectOk(overviewResponse, "Painel pedagógico consolidado");
    const overview = (await overviewResponse.json()) as {
      cycles: number; verifiedCycles: number; rows: Array<{ learningTargetTitle: string;
        comparison: { paired: number; transitions: { correctToIncorrect: number } } }>;
    };
    expect(overview).toMatchObject({ cycles: 1, verifiedCycles: 1 });
    expect(overview.rows).toHaveLength(1);
    expect(overview.rows[0]).toMatchObject({ learningTargetTitle: targetTitle,
      comparison: { paired: 1, transitions: { correctToIncorrect: 1 } },
    });
    await page.keyboard.press("Escape");
    await expect(overviewDialog).toHaveCount(0);
    const stored = page.waitForResponse((response) =>
      response.url().endsWith(`/api/sessions/${fixture.session.id}/contextual-material`)
      && response.request().method() === "PUT");
    await page.getByRole("button", { name: "Vincular à Arena" }).click();
    const linked = await stored;
    expect(linked.status(), await linked.text()).toBe(200);
    const linkedMaterial = await api.get(`/api/sessions/${fixture.session.id}/contextual-material`);
    await expectOk(linkedMaterial, "Vínculo após recuperação");
    expect((await linkedMaterial.json()) as { resourceId: string }).toMatchObject({ resourceId: materialId });
    // The contextual material action lives inside the collapsed Arena menu on mobile.
    const materialMenu = page.getByRole("button", { name: "Dinâmicas da Arena" });
    if (await materialMenu.isVisible()) await materialMenu.click();
    await page.getByRole("button", { name: "Abrir material" }).click();
    await expect(page.getByRole("dialog", { name: "Biblioteca nesta sessão" })
      .getByRole("heading", { name: targetTitle })).toBeVisible();
    await page.keyboard.press("Escape");
    const comparisonResponse = await api.get(`/api/sessions/${fixture.session.id}/learning-cycles`);
    await expectOk(comparisonResponse, "Ciclo de aprendizagem v0.10");
    const cycles = (await comparisonResponse.json()) as Array<{ status: string }>;
    expect(cycles).toContainEqual(expect.objectContaining({ status: "VERIFIED" }));
  } finally {
    await projectorContext?.close().catch(() => {});
    await participantContext.close().catch(() => {});
    await api.dispose();
  }
});

test("Peer Instruction protege primeira resposta e compara nova decisão após discussão", async ({
  browser,
  page,
}) => {
  test.setTimeout(75_000);

  const { api, csrfHeaders } = await authenticatedApi();
  const participantContext = await browser.newContext();
  const participantPage = await participantContext.newPage();
  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();

  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "PEER-LEARNING", 1);
    const targetTitle = `Identificar LEFT JOIN ${fixture.suffix}`;
    const questionText = `Qual JOIN preserva todas as linhas da esquerda? ${fixture.suffix}`;
    const correctText = `LEFT JOIN ${fixture.suffix.slice(-5)}`;
    const distractorA = `INNER JOIN ${fixture.suffix.slice(-5)}`;
    const distractorC = `RIGHT JOIN ${fixture.suffix.slice(-5)}`;
    const distractorD = `CROSS JOIN ${fixture.suffix.slice(-5)}`;

    await page.goto("/teach");
    await page.getByLabel("Usuário").fill(teacherUsername);
    await page.getByLabel("Senha", { exact: true }).fill(teacherPassword);
    const [browserLogin] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/auth/login")),
      page.getByRole("button", { name: "Entrar", exact: true }).click(),
    ]);
    expect(browserLogin.status(), await browserLogin.text()).toBe(200);

    const classroomCard = page
      .locator("article.overview-class-card")
      .filter({ hasText: fixture.classroomName });
    await expect(classroomCard).toBeVisible();
    await classroomCard.click();
    await page.getByRole("button", { name: /^Retomar sessão/ }).click();
    await expect(page.locator("aside.arena-cockpit-nav")).toBeVisible();

    await joinParticipant(
      participantPage,
      fixture.joinCode.code,
      fixture.classroomName,
      fixture.registration,
      fixture.studentNickname,
    );
    await joinParticipant(
      secondPage,
      fixture.joinCode.code,
      fixture.classroomName,
      fixture.extraParticipants[0].registration,
      fixture.extraParticipants[0].nickname,
    );

    // v0.12.6: Verificar aprendizagem is the formative mode of the single Quiz entry.
    const mobileMenu = page.getByRole("button", { name: "Dinâmicas da Arena" });
    if (await mobileMenu.isVisible()) await mobileMenu.click();
    await page.getByRole("button", { name: "Quiz", exact: true }).click();
    await page.getByRole("tab", { name: /^Formativo/ }).click();
    await expect(page.getByRole("heading", { name: "Verificar aprendizagem" })).toBeVisible();

    await page.getByText("Criar um novo objetivo", { exact: true }).click();
    await page.getByPlaceholder("Ex.: Identificar quando usar LEFT JOIN").fill(targetTitle);
    await page.getByRole("button", { name: "Criar", exact: true }).click();
    await expect(page.getByLabel("Objetivo de aprendizagem")).toHaveValue(/.+/);

    await page
      .getByPlaceholder("Ex.: Qual JOIN preserva todas as linhas da tabela da esquerda?")
      .fill(questionText);
    await page.getByPlaceholder("Alternativa A").fill(distractorA);
    await page.getByPlaceholder("Alternativa B").fill(correctText);
    await page.getByPlaceholder("Alternativa C").fill(distractorC);
    await page.getByPlaceholder("Alternativa D").fill(distractorD);
    await page.getByLabel("Marcar alternativa B como correta").check();

    await page.getByRole("button", { name: "Preparar verificação", exact: true }).click();
    await expect(page.getByRole("button", { name: "Abrir respostas", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Abrir respostas", exact: true }).click();

    await expect(participantPage.getByRole("heading", { name: questionText })).toBeVisible();
    await expect(
      participantPage.getByText(
        "A correção permanece protegida até o professor revelar o resultado.",
        { exact: true },
      ),
    ).toBeVisible();

    await participantPage.getByRole("radio", { name: new RegExp(distractorA) }).click();
    await secondPage.getByRole("radio", { name: new RegExp(correctText) }).click();
    await expect(secondPage.getByText(/^Resposta registrada/)).toBeVisible();
    await expect(participantPage.getByText(/^Resposta registrada/)).toBeVisible();

    await participantPage.reload();
    await expect(participantPage.getByRole("heading", { name: questionText })).toBeVisible();
    await expect(participantPage.getByText(/^Resposta registrada/)).toBeVisible();
    await expect(
      participantPage.getByRole("radio", { name: new RegExp(distractorA) }),
    ).toHaveAttribute("aria-checked", "true");

    await expect(
      page
        .getByText("respostas recebidas", { exact: true })
        .locator("..")
        .getByText("2/2", { exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Bloquear respostas", exact: true }).click();
    await expect(page.getByRole("button", { name: "Encerrar sem revelar" })).toBeVisible();
    await page.getByRole("button", { name: "Encerrar sem revelar" }).click();
    await expect(
      participantPage.getByText(
        "A correção permanece protegida até o professor revelar o resultado.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(participantPage.getByText("Resposta correta.", { exact: false })).toHaveCount(0);

    await page.getByRole("button", { name: "Iniciar ciclo com esta verificação" }).click();
    const peerRadio = page.getByRole("radio", { name: "Discussão em pares (Peer Instruction)" });
    await expect(peerRadio).toBeEnabled();
    await peerRadio.check();
    await page
      .getByLabel("Intervenção docente")
      .fill("Pares discutiram argumentos e compararam alternativas sem acesso ao gabarito.");
    await page.getByRole("button", { name: "Registrar intervenção" }).click();
    await expect(page.getByText(/Estratégia registrada: discussão em pares/)).toBeVisible();

    // Reaplicar reusa a mesma InteractionDefinition sem copiar nem expor a resposta inicial.
    await page.getByRole("button", { name: "Verificar novamente" }).click();
    await expect(participantPage.getByRole("heading", { name: questionText })).toBeVisible();
    await participantPage.getByRole("radio", { name: new RegExp(correctText) }).click();
    await secondPage.getByRole("radio", { name: new RegExp(correctText) }).click();
    await expect(secondPage.getByText(/^Resposta registrada/)).toBeVisible();
    await expect(participantPage.getByText(/^Resposta registrada/)).toBeVisible();
    await page.getByRole("button", { name: "Bloquear respostas" }).click();
    await page.getByRole("button", { name: "Revelar correção" }).click();
    await page.getByRole("button", { name: "Encerrar verificação" }).click();
    await page.getByRole("button", { name: "Comparar com o diagnóstico" }).click();
    await expect(page.getByText("Comparáveis", { exact: true })).toBeVisible();
    await expect(page.getByText("Passaram de erro a acerto", { exact: true })).toBeVisible();
    const cyclesResponse = await api.get(`/api/sessions/${fixture.session.id}/learning-cycles`);
    await expectOk(cyclesResponse, "Ciclo de discussão entre pares");
    const cycles = (await cyclesResponse.json()) as Array<{
      id: string;
      status: string;
      interventionType: string;
      baselineResultsRevealed: boolean;
    }>;
    const peer = cycles.find((cycle) => cycle.interventionType === "PEER_DISCUSSION");
    expect(peer).toMatchObject({ status: "VERIFIED", baselineResultsRevealed: false });
    const comparisonResponse = await api.get(
      `/api/sessions/${fixture.session.id}/learning-cycles/${peer!.id}/comparison`,
    );
    await expectOk(comparisonResponse, "Comparação de discussão em pares");
    const comparison = (await comparisonResponse.json()) as {
      paired: number;
      transitions: { incorrectToCorrect: number };
    };
    expect(comparison.paired).toBe(2);
    expect(comparison.transitions.incorrectToCorrect).toBe(1);
    const scoreResponse = await api.get(
      `/api/score-events?classroomId=${encodeURIComponent(fixture.classroom.id)}`,
    );
    await expectOk(scoreResponse, "XP não automático em Peer Instruction");
    expect(await scoreResponse.json()).toHaveLength(0);
  } finally {
    await participantContext.close().catch(() => {});
    await secondContext.close().catch(() => {});
    await api.dispose();
  }
});

test("painel de integrações e rodapé de atividade respeitam a largura disponível", async ({ page }) => {
  const { api, csrfHeaders } = await authenticatedApi();
  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "PROVIDER");
    const activity = await api.post("/api/activities", {
      headers: csrfHeaders,
      data: {
        classroomId: fixture.classroom.id, title: "Atividade QA layout " + fixture.suffix,
        topic: "Layout", points: 10, onTimeBonus: 0,
        resource: { kind: "INTERNAL", platform: null, url: null }, questions: [],
      },
    });
    await expectOk(activity, "Atividade para painel de entregas");
    await page.goto("/teach");
    await page.getByLabel("Usuário").fill(teacherUsername);
    await page.getByLabel("Senha", { exact: true }).fill(teacherPassword);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.locator("article.overview-class-card").filter({ hasText: fixture.classroomName }).click();
    await page.getByRole("tab", { name: "Atividades" }).click();
    await page.getByRole("button", { name: "Entregas", exact: true }).click();
    await page.getByText("Integrações externas", { exact: true }).first().click();
    const panel = page.getByRole("region", { name: "Integrações externas" });
    await expect(panel.getByText("Microsoft Teams", { exact: true })).toBeVisible();
    await expect(panel.getByText("Google Classroom", { exact: true })).toBeVisible();
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const provider = panel.getByText("Microsoft Teams", { exact: true }).locator("..");
      const bounds = await provider.evaluate(el => ({ width: el.getBoundingClientRect().width, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
      expect(bounds.width).toBeGreaterThan(140);
      expect(bounds.scrollWidth - bounds.clientWidth).toBeLessThanOrEqual(2);
      const panelBounds = await panel.boundingBox();
      expect(panelBounds).not.toBeNull();
      expect(panelBounds!.x + panelBounds!.width).toBeLessThanOrEqual(width + 2);
    }
    await page.getByRole("button", { name: "Fechar", exact: true }).click();
    await page.getByRole("button", { name: "+ Nova atividade", exact: true }).click();
    const footer = page.locator(".activity-editor-footer");
    await expect(footer.getByRole("button", { name: "Continuar para questões" })).toBeVisible();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const bounds = await footer.evaluate(el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
        buttons: [...el.querySelectorAll("button")].map(button => {
          const rect = button.getBoundingClientRect();
          return { left: rect.left, right: rect.right, height: rect.height, scrollWidth: button.scrollWidth, clientWidth: button.clientWidth };
        })
      }));
      expect(bounds.scrollWidth - bounds.clientWidth).toBeLessThanOrEqual(2);
      for (const button of bounds.buttons) {
        expect(button.left).toBeGreaterThanOrEqual(-1);
        expect(button.right).toBeLessThanOrEqual(width + 2);
        expect(button.height).toBeGreaterThanOrEqual(44);
        expect(button.scrollWidth - button.clientWidth).toBeLessThanOrEqual(2);
      }
    }
  } finally { await api.dispose(); }
});


test.describe("Avaliação e recuperação de leitura", () => {
  // WebKit's service worker can bypass request interception. Only this
  // fault-injection scenario disables it; the PWA suite remains unchanged.
  test.use({ serviceWorkers: "block" });
test("correção objetiva não ocupa a fila manual e mantém consulta recolhida", async ({ page }) => {
  const { api, csrfHeaders } = await authenticatedApi();
  const participant = await request.newContext({ baseURL: apiBaseUrl });
  try {
    const fixture = await createSessionFixture(api, csrfHeaders, "GRADING");
    const truth = { id: null, type: "TRUE_FALSE", statement: "Um smartphone é um computador.", difficulty: "EASY", points: 3, answer: true };
    const open = { id: null, type: "OPEN", statement: "Explique seu raciocínio.", difficulty: "EASY", points: 2, expectedAnswer: "Explicação coerente" };
    const joined = await participant.post("/api/join/" + fixture.joinCode.code, { data: { identity: fixture.registration, rememberDevice: false } });
    await expectOk(joined, "Ingresso QA de avaliação");
    const { access: { token } } = await joined.json();
    const headers = { "X-Participant-Token": token };
    for (const mixed of [false, true]) {
      const created = await api.post("/api/activities", {
        headers: csrfHeaders,
        data: { classroomId: fixture.classroom.id, title: (mixed ? "Mista" : "Objetiva") + " QA " + fixture.suffix,
          topic: "Avaliação", points: 10, onTimeBonus: 0, questions: mixed ? [truth, open] : [truth] },
      });
      await expectOk(created, "Atividade QA de avaliação");
      const activity = await created.json();
      const base = "/api/join/" + fixture.joinCode.code + "/activities/" + activity.id;
      const started = await participant.post(base + "/start", { headers });
      await expectOk(started, "Iniciar atividade");
      const card = await started.json();
      const question = card.questions.find((q: { type: string }) => q.type === "TRUE_FALSE");
      const option = question.options.find((o: { text: string }) => o.text === "Verdadeiro");
      const path = base + "/submissions/" + card.submissionId;
      const item = await participant.put(path + "/items/" + activity.questions[0].id, {
        headers, data: { kind: "QUESTION_RESPONSE", questionId: question.id, position: 0, content: { value: option.id } },
      });
      await expectOk(item, "Salvar resposta objetiva");
      if (mixed) {
        const manual = card.questions.find((q: { type: string }) => q.type === "OPEN");
        await expectOk(await participant.put(path + "/items/" + manual.id, {
          headers, data: { kind: "QUESTION_RESPONSE", questionId: manual.id, position: 1, content: { value: "Minha explicação" } },
        }), "Salvar resposta aberta");
      }
      const submitted = await participant.post(path + "/submit", { headers });
      await expectOk(submitted, "Enviar atividade");
      expect((await submitted.json()).submissionStatus).toBe(mixed ? "SUBMITTED" : "GRADED");
    }
    await page.goto("/teach");
    await page.getByLabel("Usuário").fill(teacherUsername);
    await page.getByLabel("Senha", { exact: true }).fill(teacherPassword);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.locator("article.overview-class-card").filter({ hasText: fixture.classroomName }).click();
    await page.getByRole("tab", { name: "Atividades" }).click();
    const objective = page.locator("article").filter({ has: page.getByText("Objetiva QA " + fixture.suffix, { exact: true }) }).filter({ has: page.getByRole("button", { name: "Entregas", exact: true }) }).last();
    await objective.getByRole("button", { name: "Entregas", exact: true }).click();
    await expect(page.getByRole("button", { name: "Consultar", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Corrigir", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Consultar", exact: true }).click();
    await expect(page.getByText("Correção automática: 3 / 3 pontos")).toBeVisible();
    await expect(page.getByText(truth.statement, { exact: true })).not.toBeVisible();
    await page.getByText("Consultar respostas objetivas (1)", { exact: true }).click();
    await expect(page.getByText(truth.statement, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Fechar", exact: true }).click();
    await page.getByRole("button", { name: "Fechar", exact: true }).click();
    const mixed = page.locator("article").filter({ has: page.getByText("Mista QA " + fixture.suffix, { exact: true }) }).filter({ has: page.getByRole("button", { name: "Entregas", exact: true }) }).last();
    await mixed.getByRole("button", { name: "Entregas", exact: true }).click();
    const rubricPath = "**/api/activities/**/rubric";
    const feedbackPath = "**/api/activities/**/assessment/feedback";
    // An unavailable read must not turn into an empty, writable rubric or
    // feedback draft. Preserve all real writes and retry the real reads.
    await page.route(rubricPath, route => route.request().method() === "GET"
      ? route.fulfill({ status: 409, json: { message: "Rubrica temporariamente indisponível." } })
      : route.continue());
    await page.route(feedbackPath, route => route.request().method() === "GET"
      ? route.fulfill({ status: 409, json: { message: "Feedback temporariamente indisponível." } })
      : route.continue());
    await page.getByRole("button", { name: "Corrigir pendências (1)", exact: true }).click();
    const rubric = page.getByRole("region", { name: "Avaliação estruturada" });
    const feedback = page.getByRole("region", { name: "Feedback individual" });
    await expect(rubric).toHaveCount(1);
    await expect(feedback).toHaveCount(1);
    await expect(rubric.getByRole("alert")).toBeVisible();
    await expect(feedback.getByRole("alert")).toBeVisible();
    await expect(rubric.getByRole("spinbutton")).toHaveCount(0);
    await expect(rubric.getByRole("button", { name: "Salvar rubrica" })).toHaveCount(0);
    await expect(feedback.getByRole("textbox")).toHaveCount(0);
    await expect(feedback.getByRole("button", { name: "Salvar rascunho" })).toHaveCount(0);
    await page.unroute(rubricPath);
    await page.unroute(feedbackPath);
    await rubric.getByRole("button", { name: "Tentar novamente avaliação" }).click();
    await feedback.getByRole("button", { name: "Tentar novamente feedback" }).click();
    await expect(rubric.getByRole("heading", { name: "Pontuação da atividade" })).toBeVisible();
    await expect(feedback.getByRole("textbox")).toBeVisible();
    await expect(page.getByText("Correção automática: 3 / 3 pontos")).toBeVisible();
    await expect(page.getByText(truth.statement, { exact: true })).not.toBeVisible();
    await expect(page.getByText(open.statement, { exact: true }).first()).toBeVisible();
    await expect(page.getByText("1 critérios objetivos já pontuados automaticamente.")).toBeVisible();
    await expect(page.getByRole("spinbutton")).toHaveCount(1);
    await page.getByRole("button", { name: "Fechar", exact: true }).click();
    await page.getByRole("button", { name: "Fechar", exact: true }).click();
    const refreshed = page.waitForResponse(response => response.request().method() === "GET" && /\/api\/activities\/[0-9a-f-]+$/.test(response.url()));
    await objective.getByRole("button", { name: "Abrir / editar", exact: true }).click();
    const freshActivity = await (await refreshed).json();
    expect(freshActivity.orderLocked).toBe(true);
    await page.getByRole("button", { name: /Preparar questões/ }).click();
    const panel = page.getByRole("region", { name: "Revisar gabarito e recorrigir turma" });
    await expect(panel).toBeVisible();
    await panel.getByLabel("Questão objetiva").selectOption({ label: "1. " + truth.statement });
    await panel.getByRole("radio", { name: "Falso", exact: true }).check();
    await panel.getByRole("button", { name: "Visualizar impacto" }).click();
    const impact=panel.getByRole("region", { name: "Impacto da recorreção" });
    await expect(impact.getByText("1 notas alteradas: 0 aumentam, 1 diminuem. 0 já publicadas.")).toBeVisible();
    await impact.getByLabel("Justificativa obrigatória").fill("Revisão sintética do gabarito.");
    await impact.getByRole("button", { name: "Salvar gabarito e recorrigir turma" }).click();
    await expect(panel.getByRole("status")).toContainText("1 notas atualizadas");
    await panel.getByText("Histórico de revisões (1)").click();
    await panel.getByRole("button", { name: "Consultar notas alteradas" }).click();
    await expect(panel.getByText(/3 → 0 pontos nesta questão/)).toBeVisible();
    await panel.getByRole("checkbox", { name: /Anular para atividades individuais/ }).check();
    await panel.getByRole("button", { name: "Visualizar impacto" }).click();
    await expect(impact.getByText("1 notas alteradas: 1 aumentam, 0 diminuem. 0 já publicadas.")).toBeVisible();
    await impact.getByLabel("Justificativa obrigatória").fill("Anulação sintética.");
    await impact.getByRole("button", { name: "Salvar gabarito e recorrigir turma" }).click();
    await expect(panel.getByText("Histórico de revisões (2)")).toBeVisible();
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await objective.getByRole("button", { name: "Entregas", exact: true }).click();
    await page.getByText("Estatísticas por questão", { exact: true }).click();
    await page.getByRole("button", { name: "Calcular estatísticas" }).click();
    await expect(page.getByText("0 acertos · 0 erros · 0 sem resposta · 0 revisão manual · 1 anuladas")).toBeVisible();
  } finally {
    await participant.dispose();
    await api.dispose();
  }
});
});
