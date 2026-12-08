import { expect, request, test } from "./fixtures";

/** Opt-in: run against an isolated stack only. No mocks. */
const runMode = process.env.E2E_TEAMS_INTEGRATED;
test.skip(runMode !== "on" && runMode !== "off", "Requires isolated Teams integration stack");
const frontend = process.env.E2E_FRONTEND_URL ?? "http://127.0.0.1:3311";
const apiUrl = process.env.E2E_API_URL ?? "http://127.0.0.1:18085";
const credentials = {username:process.env.E2E_TEACHER_USERNAME ?? "qa-i55",password:process.env.E2E_TEACHER_PASSWORD ?? "qa-i55-local-only"};

test("I5.5: real Teach, Learn by code and projector respect configured capability",async({page,browser})=>{
  test.setTimeout(90000);
  const api=await request.newContext({baseURL:apiUrl});
  const csrf=await api.get("/api/auth/csrf");
  expect(csrf.ok()).toBeTruthy();
  const headers={"X-XSRF-TOKEN":(await csrf.json()).token};
  expect((await api.post("/api/auth/login",{headers,data:credentials})).ok()).toBeTruthy();
  expect((await (await api.get("/api/teacher/capabilities")).json()).sessionTeams).toBe(runMode==="on");
  const room=await (await api.post("/api/classrooms",{headers,data:{name:"QA Teams "+Date.now()}})).json();
  const students: {id:string;name:string}[]=[];
  for(let i=0;i<4;i++){
    const result=await api.post("/api/students",{headers,data:{name:"Aluno QA "+i,registration:"I55-"+room.id+"-"+i}});
    expect(result.ok()).toBeTruthy();
    const student=await result.json();students.push(student);
    expect((await api.post("/api/classrooms/"+room.id+"/students/"+student.id,{headers})).ok()).toBeTruthy();
  }
  const started=await api.post("/api/sessions",{headers,data:{classroomId:room.id,title:"Sessão QA Teams",presentStudentIds:students.map(s=>s.id)}});
  expect(started.ok()).toBeTruthy();
  const session=await started.json(),base="/api/sessions/"+session.id;
  const code=(await (await api.get(base+"/join-code")).json()).code;
  const groups=[students.slice(0,2).map(s=>s.id),students.slice(2,4).map(s=>s.id)];
  expect((await api.put(base+"/mechanics/groups",{headers,data:{groups}})).ok()).toBeTruthy();
  const learnerContext=await browser.newContext({baseURL:frontend,serviceWorkers:"block",viewport:{width:390,height:844}});
  const projectorContext=await browser.newContext({baseURL:frontend,serviceWorkers:"block",viewport:{width:1440,height:900}});
  const learner=await learnerContext.newPage(),projector=await projectorContext.newPage();
  try{
    const browserCsrf=await page.request.get(frontend+"/api/auth/csrf");
    expect(browserCsrf.ok()).toBeTruthy();
    expect((await page.request.post(frontend+"/api/auth/login",{headers:{"X-XSRF-TOKEN":(await browserCsrf.json()).token},data:credentials})).ok()).toBeTruthy();
    await page.setViewportSize({width:390,height:844});
    await page.goto("/teach?tela=arena&turma="+room.id);
    await expect(page.locator(".arena-cockpit")).toHaveAttribute("data-realtime-status","online",{timeout:15000});
    await learner.goto("/join?code="+code);
    await learner.getByPlaceholder("Matrícula, e-mail ou nome").fill(students[0].name);
    await learner.getByRole("button",{name:"Entrar na sessão"}).click();
    await expect(learner.getByText("Conectado",{exact:true})).toBeVisible({timeout:15000});
    await projector.goto("/projector?code="+code);
    await expect(projector.getByText("Sincronizado",{exact:true})).toBeVisible({timeout:15000});
    const card=learner.getByTestId("learner-own-team"),board=projector.getByTestId("projector-session-ranking");
    await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
    if(runMode==="off"){
      await expect(page.getByRole("button",{name:"Organizar turma",exact:true})).toBeVisible();
      await expect(page.getByRole("button",{name:"Ranking",exact:true})).toBeVisible();
      await expect(card).toHaveCount(0);
      expect((await api.get(base+"/teams")).status()).toBe(404);
      return;
    }
    await page.getByRole("button",{name:"Equipes",exact:true}).click();
    const dialog=page.getByRole("dialog",{name:"Equipes"});
    const teams=await (await api.get(base+"/teams")).json();
    const own=teams.find((t:{studentIds:string[]})=>t.studentIds.includes(students[0].id));
    const other=teams.find((t:{studentIds:string[]})=>t.studentIds.includes(students[2].id));
    await expect(card.getByText(own.name,{exact:true})).toBeVisible();
    await dialog.getByRole("button",{name:"Editar identidade de "+own.name}).click();
    await dialog.getByLabel("Nome",{exact:true}).fill("Orion QA");
    await dialog.getByRole("button",{name:"Salvar identidade"}).click();
    await expect(card.getByText("Orion QA",{exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Fechar ferramenta"}).click();
    await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
    await page.getByRole("button",{name:"Placar",exact:true}).click();
    const panel=page.getByTestId("arena-session-ranking");
    const award=await api.post("/api/score-events/batch",{headers,data:students.map((s,i)=>({classroomId:room.id,studentId:s.id,sessionId:session.id,points:i<2?10:20,category:"BONUS",source:"ARENA",description:"QA",requestId:crypto.randomUUID()}))});
    expect(award.ok()).toBeTruthy();
    await expect(card.getByText("20 XP",{exact:true})).toBeVisible();
    await expect(panel.getByText("20 pts",{exact:true})).toBeVisible();
    await expect(board).toHaveCount(0);
    await panel.getByRole("button",{name:"Exibir no projetor"}).click();
    await expect(board.getByText("Orion QA",{exact:true})).toBeVisible();
    await expect(board.getByText(other.name,{exact:true})).toBeVisible();
    await expect(board.getByText(students[0].name,{exact:true})).toHaveCount(0);
    await panel.getByRole("button",{name:"Top 5 anônimo"}).click();
    await expect(board).toHaveCount(0);
    await panel.getByRole("button",{name:"Exibir no projetor"}).click();
    await expect(board.getByText("Participante 1",{exact:true})).toBeVisible();
    await panel.getByRole("button",{name:"Desativado"}).click();
    await expect(board).toHaveCount(0);
    expect((await api.put(base+"/mechanics/groups",{headers,data:{groups:[groups[1],groups[0]]}})).ok()).toBeTruthy();
    await expect(card.getByText(other.name,{exact:true})).toBeVisible();
    await expect(card.getByText("40 XP",{exact:true})).toBeVisible();
    await learnerContext.setOffline(true);
    await expect(card).toHaveCount(0);
    await learnerContext.setOffline(false);
    await expect(card.getByText("40 XP",{exact:true})).toBeVisible({timeout:15000});
    expect((await api.post(base+"/finish",{headers})).ok()).toBeTruthy();
    await expect(card).toHaveCount(0);
  }finally{
    await learnerContext.close();await projectorContext.close();
    await api.post(base+"/finish",{headers});
    await api.dispose();
  }
});
