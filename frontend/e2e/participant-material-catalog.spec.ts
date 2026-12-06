import { expect, test, type WebSocketRoute } from "./fixtures";
import type { LessonMaterialCard, LessonMaterialContent } from "../lib/live-lesson-material-api";
import { emptyLiveStageState } from "../lib/live-stage-api";
import { emptyPublicRankingState } from "../lib/ranking-api";
import { emptyWordCloudParticipantState } from "../lib/word-cloud-api";
import { emptyPollParticipantState } from "../lib/poll-api";
import { emptyQuizParticipantState } from "../lib/quiz-api";
import { emptyLearningCheckParticipantState } from "../lib/learning-check-api";

test.use({ serviceWorkers: "block" });
test("MAT03–05: participant catalog updates across tabs, revocation and reconnect", async ({ page, context }) => {
  test.setTimeout(90_000);
  const code = "MAT123", sessionId = "11111111-1111-4111-8111-111111111111";
  const session = { code, sessionId, classroomId: "22222222-2222-4222-8222-222222222222", classroomName: "Aprendizagem Profissional em Serviços de Vigilância", sessionTitle: "Sessão de teste", expiresAt: "2099-01-01T00:00:00Z" };
  const access = { ...session, token: "synthetic-participant", studentId: "student-test", participantId: "participant-test", name: "Aluno de teste", displayName: "Aluno de teste", present: true };
  const material: LessonMaterialCard = { id: "grant-test", title: "Material de consulta", revision: 1, format: "MARKDOWN" };
  const content = { title: material.title, revision: 1, summary: null, format: "MARKDOWN", body: "# Conteúdo autorizado\n\nExemplo de leitura.", sourceUrl: null, sourceLabel: null, copyProtected: false, externalReference: false, interactiveStatus: "NONE", interactiveNotice: null, interactive: [] } as LessonMaterialContent;
  let items: LessonMaterialCard[] = [];
  let reads = 0;
  let lists = 0;
  let socket: WebSocketRoute | undefined;
  const event = (type: string, payload: unknown = {}) => JSON.stringify({ type, sessionId, occurredAt: new Date().toISOString(), payload });
  const runtime = () => ({stage:emptyLiveStageState(sessionId),buzzer:{status:"IDLE",presses:[]},timer:{timer:null},wordCloud:{round:null},poll:{round:null},quiz:{round:null},boss:null,ranking:emptyPublicRankingState(sessionId),buzzerParticipant:{roundId:null,position:null},wordCloudParticipant:emptyWordCloudParticipantState(),pollParticipant:emptyPollParticipantState(),quizParticipant:emptyQuizParticipantState(),learningCheckParticipant:emptyLearningCheckParticipantState()});
  await page.route("**/api/join/" + code, route => route.fulfill({ json: route.request().method() === "POST" ? { access } : session }));
  await page.route("**/api/join/" + code + "/lesson-materials", route => {
    expect(route.request().headers()["x-participant-token"]).toBe(access.token);
    lists++;
    return route.fulfill({ json: items });
  });
  await page.route("**/api/join/" + code + "/lesson-materials/*", route => {
    reads++;
    return route.fulfill(items.length ? { json: content } : { status:404,json:{message:"Material indisponível"} });
  });
  await page.routeWebSocket(/\/ws\/sessions?\//, ws => {
    socket = ws;
    ws.onMessage(raw => {
      const m=JSON.parse(String(raw));
      if(m.type==="AUTH_PARTICIPANT") {
        expect(m.token).toBe(access.token);
        ws.send(event("RUNTIME_SNAPSHOT",runtime()));
        ws.send(event("AUTH_OK"));
      }
      if(m.type==="PING") ws.send(JSON.stringify({type:"PONG"}));
    });
  });
  await page.goto("/join?code="+code);
  await page.getByPlaceholder("Matrícula, e-mail ou nome").fill(access.name);
  await page.getByRole("button",{name:"Entrar na sessão"}).click();
  await expect(page.getByText("Conectado",{exact:true})).toBeVisible();
  const tabs=page.getByRole("navigation",{name:"Seções da sessão"});
  const materials=tabs.getByRole("button",{name:"Materiais",exact:true});
  await expect(materials).toHaveAccessibleDescription("0 materiais disponíveis");
  for(const width of [320,390,768,1440,1920]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    const top=await page.locator(".student-live-header").boundingBox();
    expect(top!.y).toBeLessThanOrEqual(60);
    const exit=await page.getByRole("button",{name:"Sair da sessão"}).boundingBox();
    expect(exit!.width).toBeGreaterThanOrEqual(44);
    expect(exit!.height).toBeGreaterThanOrEqual(44);
    expect(exit!.x+exit!.width).toBeLessThanOrEqual(width);
    await expect(page.getByText("Conectado",{exact:true})).toBeVisible();
  }
  await expect(page.locator(".student-live-header").getByText("Código "+code)).toHaveCount(0);
  await expect(page.locator(".student-material-count")).toHaveCount(0);
  page.once("dialog",dialog=>{ expect(dialog.message()).toContain("podem ser perdidas"); void dialog.dismiss(); });
  await page.getByRole("button",{name:"Sair da sessão"}).click();
  await expect(tabs).toBeVisible();
  items=[material];
  await expect(page.getByText("Novo material disponível na sessão.",{exact:true})).toBeVisible({timeout:20_000});
  await expect(materials).toHaveAccessibleDescription("1 material disponível");
  expect(reads).toBe(0);
  await page.getByRole("button",{name:"Ver materiais"}).click();
  await page.getByRole("button",{name:/Material de consulta/}).click();
  await expect(page.getByText("Exemplo de leitura.",{exact:true})).toBeVisible();
  items=[];
  await expect(page.getByText("Nenhum material liberado para consulta nesta sessão.")).toBeVisible({timeout:20_000});
  await expect(page.getByTestId("library-material")).toHaveCount(0);
  await expect(materials).toHaveAccessibleDescription("0 materiais disponíveis");
  await context.setOffline(true);
  await expect(page.getByText("Conecte-se à sessão para consultar os materiais.")).toBeVisible();
  const previous=lists;
  items=[material];
  await context.setOffline(false);
  await expect(materials).toHaveAccessibleDescription("1 material disponível",{timeout:20_000});
  expect(lists).toBeGreaterThan(previous);
  await page.getByRole("button",{name:/Material de consulta/}).click();
  await expect(page.getByText("Exemplo de leitura.",{exact:true})).toBeVisible();
  socket!.send(event("SESSION_FINISHED"));
  await expect(page.getByText("A sessão foi encerrada. Os materiais desta sessão não estão mais disponíveis.")).toBeVisible();
  await expect(page.getByTestId("library-material")).toHaveCount(0);
});
