import { auditTeamSurface } from "./team-a11y";
import { expect, test, type Page, type WebSocketRoute } from "./fixtures";
import { emptyLiveStageState } from "../lib/live-stage-api";
import { emptyPublicRankingState } from "../lib/ranking-api";
import { emptyWordCloudParticipantState } from "../lib/word-cloud-api";
import { emptyPollParticipantState } from "../lib/poll-api";
import { emptyQuizParticipantState } from "../lib/quiz-api";
import { emptyLearningCheckParticipantState } from "../lib/learning-check-api";
import type { OwnTeamState } from "../lib/runtime-snapshot";

test.use({serviceWorkers:"block"});
const id="66666666-6666-4666-8666-666666666666",code="TEAM54";
const studentId="55555555-5555-4555-8555-555555555555";
const access={token:"test-participant-token",code,sessionId:id,classroomId:"77777777-7777-4777-8777-777777777777",classroomName:"Turma Teams",sessionTitle:"Aula de hoje",participantId:"p1",studentId,name:"Aluna",displayName:"Aluna",present:true,expiresAt:"2099-01-01T00:00:00Z",profileComplete:true};
const initial: OwnTeamState={sessionId:id,team:{name:"Cometas",colorKey:"petroleo",shapeKey:"circulo",score:25}};

async function mockSession(page:Page, enabled:boolean){
  let own: OwnTeamState | undefined = enabled ? initial : undefined;
  let socket: WebSocketRoute | undefined;
  let refreshes=0,auths=0;
  const event=(type:string,payload:unknown)=>JSON.stringify({type,sessionId:id,occurredAt:new Date().toISOString(),payload});
  const runtime=()=>({stage:emptyLiveStageState(id),buzzer:{status:"IDLE",presses:[]},timer:{timer:null},wordCloud:{round:null},poll:{round:null},quiz:{round:null},boss:null,ranking:emptyPublicRankingState(id),buzzerParticipant:{roundId:null,position:null},wordCloudParticipant:emptyWordCloudParticipantState(),pollParticipant:emptyPollParticipantState(),quizParticipant:emptyQuizParticipantState(),learningCheckParticipant:emptyLearningCheckParticipantState(),ownTeam:own});
  await page.route("**/api/student-account/**",r=>r.fulfill({json:[]}));
  await page.route("**/api/student-account/session",r=>r.fulfill({json:{accountId:"44444444-4444-4444-8444-444444444444",studentId,role:"STUDENT"}}));
  await page.route("**/api/student-account/capabilities",r=>r.fulfill({json:{liveMemberJoin:true,personalLibrary:true}}));
  await page.route("**/api/student-account/live-sessions/*/join",r=>r.fulfill({json:access}));
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"test-csrf"}}));
  await page.route("**/api/join/"+code,r=>r.fulfill({json:r.request().method()==="POST"?{access}:access}));
  await page.route("**/api/join/"+code+"/lesson-materials",r=>r.fulfill({json:[]}));
  await page.routeWebSocket(/\/ws\/sessions?\//,ws=>{
    socket=ws;
    ws.onMessage(raw=>{
      const msg=JSON.parse(String(raw));
      if(msg.type==="AUTH_PARTICIPANT"){
        expect(msg.token).toBe(access.token);auths++;
        ws.send(event("RUNTIME_SNAPSHOT",runtime()));ws.send(event("AUTH_OK",{}));
      }
      if(msg.type==="OWN_TEAM_REQUEST"){expect(msg).toEqual({type:"OWN_TEAM_REQUEST"});refreshes++;ws.send(event("OWN_TEAM_STATE",own??null));}
      if(msg.type==="PING")ws.send(JSON.stringify({type:"PONG"}));
    });
  });
  return {setOwn(value:OwnTeamState|undefined){own=value},signal(){socket!.send(event("SESSION_TEAM_CHANGED",{}))},send(type:string,payload:unknown){socket!.send(event(type,payload))},refreshes:()=>refreshes,auths:()=>auths};
}

test("I5.4: Learn member receives only own team, refreshes and hides on disconnect or removal",async({page,context})=>{
  const mock=await mockSession(page,true);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/learn/live/"+id);
  await page.getByRole("button",{name:"Retomar sessão",exact:true}).click();
  const card=page.getByTestId("learner-own-team");
  await expect(card.getByText("Cometas",{exact:true})).toBeVisible();
  await expect(card.getByText("25 XP")).toBeVisible();
  for(const scheme of ["light","dark"] as const){
    await page.emulateMedia({colorScheme:scheme,reducedMotion:"reduce"});
    await expect(page.locator("html")).toHaveAttribute("data-theme",scheme);
    await auditTeamSurface(page,'[data-testid="learner-own-team"]');
  }
  const tabs=page.getByRole("navigation",{name:"Seções da sessão"});
  await expect(tabs.getByRole("button")).toHaveCount(3);
  await tabs.getByRole("button",{name:"Materiais",exact:true}).click();
  await expect(card).toHaveCount(0);
  await tabs.getByRole("button",{name:"Dinâmica",exact:true}).click();
  await expect(card).toBeVisible();
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
  }
  mock.setOwn({sessionId:id,team:{name:"Orion",colorKey:"violeta",shapeKey:"estrela",score:40}});
  for(let n=0;n<5;n++) mock.signal();
  await expect(card.getByText("Orion",{exact:true})).toBeVisible();
  await expect(card.getByText("40 XP")).toBeVisible();
  expect(mock.refreshes()).toBe(1);
  await expect(card.getByText("Cometas")).toHaveCount(0);
  mock.setOwn({sessionId:id,team:null});mock.signal();
  await expect.poll(mock.refreshes).toBe(2);
  await expect(card).toHaveCount(0);
  mock.setOwn(initial);mock.signal();
  await expect(card).toContainText("Cometas");
  const previous=mock.auths();
  await context.setOffline(true);
  await expect(card).toHaveCount(0);
  mock.setOwn({sessionId:id,team:null});
  await context.setOffline(false);
  await expect.poll(mock.auths).toBeGreaterThan(previous);
  await expect(page.getByText("Conectado",{exact:true})).toBeVisible();
  await expect(card).toHaveCount(0);
  mock.setOwn(initial);mock.signal();
  await expect(card).toBeVisible();
  mock.send("SESSION_FINISHED",{sessionId:id});
  await expect(card).toHaveCount(0);
});

test("I5.4: legacy code join without capability has no team UI or private refresh",async({page})=>{
  const mock=await mockSession(page,false);
  await page.goto("/join?code="+code);
  await page.getByPlaceholder("Matrícula, e-mail ou nome").fill(access.name);
  await page.getByRole("button",{name:"Entrar na sessão"}).click();
  await expect(page.getByText("Conectado",{exact:true})).toBeVisible();
  await expect(page.getByTestId("learner-own-team")).toHaveCount(0);
  expect(mock.refreshes()).toBe(0);
});
