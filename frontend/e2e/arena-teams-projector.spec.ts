import { auditTeamSurface } from "./team-a11y";
import { expect, test } from "./fixtures";
import type { WebSocketRoute } from "@playwright/test";

test("I5.3: projector displays collective rows only, hides on OFF/offline and rejects delayed events", async ({page}) => {
  const id="22222222-2222-4222-8222-222222222222", code="TEAM53";
  const stamp=(n:number)=>`2026-12-04T20:00:00.${String(n).padStart(9,"0")}Z`;
  const base={sessionId:id,visible:false,anonymized:true,limit:"ALL",mode:"TEAMS",hasScoreEvents:false,scoredParticipantCount:0,entries:[],teams:[],generatedAt:stamp(1)};
  const teamRows=Array.from({length:12},(_,i)=>({position:i+1,name:"Equipe "+(i+1),colorKey:"petroleo",shapeKey:"circulo",score:120-i}));
  const collective={...base,visible:true,hasScoreEvents:true,teams:teamRows,generatedAt:stamp(2),
    // Intentional mixed payload: the public UI must never render individual rows in team mode.
    entries:[{position:1,displayName:"NOME PRIVADO",score:999}],scoredParticipantCount:99};
  let ranking:Record<string,unknown>=base;
  const runtime=()=>({stage:{sessionId:id,primary:{type:"IDLE",sourceId:null},overlays:{timer:false},audience:"BOTH",stageVersion:1},buzzer:{status:"IDLE",presses:[]},timer:{timer:null},wordCloud:{round:null},poll:{round:null},quiz:{round:null},boss:null,ranking});
  await page.route("**/api/projector/"+code,r=>r.fulfill({json:{sessionId:id,classroomName:"Turma Teams",sessionTitle:"Placar QA",code,expiresAt:"2099-01-01T00:00:00Z",serverTime:new Date().toISOString(),runtime:runtime()}}));
  await page.route("**/api/projector/"+code+"/qr**",r=>r.fulfill({status:204}));
  let socket:WebSocketRoute|null=null;
  const event=(type:string,payload:unknown)=>JSON.stringify({type,sessionId:id,occurredAt:new Date().toISOString(),payload});
  await page.routeWebSocket(/\/ws\/projector\//,ws=>{
    socket=ws;
    ws.onMessage(raw=>{
      const msg=JSON.parse(String(raw));
      if(msg.type==="AUTH_PROJECTOR"){ws.send(event("AUTH_OK",{}));ws.send(event("RUNTIME_SNAPSHOT",runtime()));}
      if(msg.type==="PING")ws.send(JSON.stringify({type:"PONG"}));
    });
  });
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/projector?code="+code);
  await expect.poll(()=>Boolean(socket)).toBe(true);
  // Send only after the auth/snapshot round trip.
  await expect.poll(()=>page.getByTestId("projector-view").count()).toBe(1);
  await expect(page.getByText("Turma Teams",{exact:true})).toBeVisible();
  ranking=collective;
  socket!.send(event("PUBLIC_RANKING_STATE",ranking));
  const board=page.getByTestId("projector-session-ranking");
  await expect(board.getByRole("heading",{name:"Placar por equipes"})).toBeVisible();
  await expect(board.locator("li")).toHaveCount(12);
  await auditTeamSurface(page,'[data-testid="projector-session-ranking"]');
  await expect(board.getByText("NOME PRIVADO")).toHaveCount(0);
  await expect(board.getByText("99 participante(s) pontuado(s)")).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  ranking={...base,mode:"OFF",generatedAt:stamp(3)};
  socket!.send(event("PUBLIC_RANKING_STATE",ranking));
  await expect(board).toHaveCount(0);
  socket!.send(event("PUBLIC_RANKING_STATE",collective));
  await expect(board).toHaveCount(0);
  ranking={...base,mode:"INDIVIDUAL",limit:"TOP_5",visible:true,hasScoreEvents:true,entries:[{position:1,displayName:"Participante 1",score:12}],generatedAt:stamp(4)};
  socket!.send(event("PUBLIC_RANKING_STATE",ranking));
  await expect(board.getByText("Participante 1")).toBeVisible();
  await page.context().setOffline(true);
  await expect(board).toHaveCount(0);
  ranking={...base,mode:"OFF",generatedAt:stamp(5)};
  await page.context().setOffline(false);
  await expect(board).toHaveCount(0);
});
