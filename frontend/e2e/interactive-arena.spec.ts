import { expect, test, request, type APIResponse } from "./fixtures";

const api = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";

async function json<T>(pending: Promise<APIResponse>, label: string): Promise<T> {
  const response = await pending;
  expect(response.ok(), label + " (" + response.status() + "): " + await response.text()).toBe(true);
  return await response.json() as T;
}

test("I7: contextual Arena delivers frozen simulators to two projectors and a participant", async ({ browser }) => {
  test.skip(process.env.E2E_INTERACTIVE_PUBLICATION_ENABLED !== "true", "Requires isolated enabled publication stack");
  test.setTimeout(120_000);
  const teacher = await request.newContext({baseURL:api});
  const a = await browser.newContext();
  const b = await browser.newContext();
  const learner = await browser.newContext();
  let sessionId: string | undefined;
  let headers: Record<string,string> = {};
  try {
    const csrf = await json<{token:string}>(teacher.get("/api/auth/csrf"), "CSRF");
    await json(teacher.post("/api/auth/login", {headers:{"X-XSRF-TOKEN":csrf.token}, data:{
      username:process.env.E2E_TEACHER_USERNAME ?? "professor",
      password:process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me"
    }}), "Login");
    headers = {"X-XSRF-TOKEN":(await json<{token:string}>(teacher.get("/api/auth/csrf"), "CSRF pós-login")).token};
    const stamp=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
    const registration="I7-"+stamp;
    const classroom=await json<{id:string}>(teacher.post("/api/classrooms",{headers,data:{name:"Arena I7 "+stamp,code:null}}),"Turma");
    const student=await json<{id:string}>(teacher.post("/api/students",{headers,data:{registration,name:"Aluno I7 "+stamp}}),"Aluno");
    expect((await teacher.post("/api/classrooms/"+classroom.id+"/students/"+student.id,{headers})).ok()).toBe(true);
    sessionId=(await json<{id:string}>(teacher.post("/api/sessions",{headers,data:{classroomId:classroom.id,title:"Arena I7",presentStudentIds:[student.id]}}),"Sessão")).id;
    const session="/api/sessions/"+sessionId;
    const {code}=await json<{code:string}>(teacher.get(session+"/join-code"),"Código");
    const doc={version:1,title:"Simulador I7 "+stamp,states:[{id:"capacity",kind:"integer",min:0,max:100,initial:50}],components:[
      {id:"range",kind:"range",label:"Capacidade",state:"capacity"},{id:"step",kind:"button",label:"Aumentar",action:{kind:"step",state:"capacity",delta:10}}
    ]};
    const pin=await json<{resourceId:string}>(teacher.post("/api/library/interactive",{headers,data:doc}),"Simulador");
    const material=await json<{id:string}>(teacher.post("/api/library/resources",{headers,data:{title:"Material I7 "+stamp,body:"# Teoria",format:"MARKDOWN",sourceType:"MANUAL"}}),"Material");
    const materialPath="/api/library/resources/"+material.id+"/interactive";
    const body=["# Teoria", "Texto contextual", "```ramuvi-interactive\nfirst\n```", "## Seção dois", "```ramuvi-interactive\nsecond\n```"].join("\n\n");
    const bindings=["first","second"].map(slot=>({slot,resourceId:pin.resourceId,revision:1}));
    await json(teacher.put(materialPath,{headers,data:{expectedRevision:1,markdown:body,bindings}}),"Composição");
    await json(teacher.put(session+"/contextual-material",{headers,data:{resourceId:material.id}}),"Vínculo");
    const stage=async()=>await json<{stageVersion:number}>(teacher.get(session+"/stage"),"Palco");
    const publish=async()=>await json<{id:string}>(teacher.post(session+"/material-presentation",{headers,data:{resourceId:material.id,expectedVersion:(await stage()).stageVersion,requestId:crypto.randomUUID()}}),"Publicar");
    const first=await publish();
    const publicPath=api+"/api/projector/"+code+"/material";
    const response=await a.request.get(publicPath);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.text()).not.toContain(pin.resourceId);
    const p1=await a.newPage(),p2=await b.newPage(),pupil=await learner.newPage();
    await p1.goto("/projector?code="+code);
    await p2.goto("/projector?code="+code);
    await pupil.goto("/join?code="+code);
    await pupil.getByPlaceholder("Matrícula, e-mail ou nome").fill(registration);
    await pupil.getByRole("button",{name:"Entrar na sessão"}).click();
    const readers=[p1.getByTestId("projector-material-stage"),p2.getByTestId("projector-material-stage"),pupil.getByTestId("student-material-stage")];
    const sliders=readers.map(r=>r.getByRole("slider",{name:"Capacidade"}));
    for (let i=0;i<readers.length;i++) {
      await expect(readers[i]).toContainText("Texto contextual",{timeout:20_000});
      await expect(sliders[i]).toHaveCount(2);
      await expect(sliders[i].first()).toHaveValue("50");
    }
    const beforeStage=(await stage()).stageVersion;
    const scorePath="/api/score-events?classroomId="+classroom.id;
    const beforeScores=await json<unknown>(teacher.get(scorePath),"Pontuação inicial");
    await readers[0].getByRole("button",{name:"Aumentar",exact:true}).first().click();
    await readers[2].getByRole("button",{name:"Aumentar",exact:true}).last().click();
    await expect(sliders[0].first()).toHaveValue("60");
    await expect(sliders[0].last()).toHaveValue("50");
    await expect(sliders[1].first()).toHaveValue("50");
    await expect(sliders[2].first()).toHaveValue("50");
    await expect(sliders[2].last()).toHaveValue("60");
    expect((await stage()).stageVersion).toBe(beforeStage);
    expect(await json<unknown>(teacher.get(scorePath),"Pontuação após interação")).toEqual(beforeScores);
    await json(teacher.put(session+"/material-presentation/section",{headers,data:{publicationId:first.id,anchor:"secao-dois",expectedVersion:beforeStage,requestId:crypto.randomUUID()}}),"Navegar");
    await expect(readers[0].getByRole("heading",{name:"Seção dois"})).toBeInViewport();
    await expect(sliders[0].first()).toHaveValue("60");
    await expect(sliders[2].last()).toHaveValue("60");
    await json(teacher.put("/api/library/interactive/"+pin.resourceId+"?expectedRevision=1",{headers,data:{...doc,title:"Nova revisão "+stamp,states:[{...doc.states[0],initial:20}]}}),"Revisar");
    await json(teacher.put(materialPath,{headers,data:{expectedRevision:2,markdown:body,bindings:bindings.map(x=>({...x,revision:2}))}}),"Atualizar composição");
    await b.setOffline(true);
    await expect(readers[1]).toHaveCount(0,{timeout:10_000});
    await b.setOffline(false);
    await expect(sliders[1].first()).toHaveValue("50",{timeout:20_000});
    await expect(readers[1]).not.toContainText("Nova revisão");
    await learner.setOffline(true);
    await expect(sliders[2]).toHaveCount(0,{timeout:10_000});
    await expect(readers[2]).toContainText("Texto contextual");
    await learner.setOffline(false);
    await expect(sliders[2].first()).toHaveValue("50",{timeout:20_000});
    await expect(sliders[2].last()).toHaveValue("50");
    const next=await publish();
    expect(next.id).not.toBe(first.id);
    for (let i=0;i<readers.length;i++) {
      await expect(sliders[i].first()).toHaveValue("20",{timeout:20_000});
      await expect(sliders[i].last()).toHaveValue("20");
    }
    await json(teacher.delete(session+"/material-presentation",{headers,data:{publicationId:next.id,expectedVersion:(await stage()).stageVersion,requestId:crypto.randomUUID()}}),"Retirar");
    for(const reader of readers) await expect(reader).toHaveCount(0,{timeout:20_000});
    expect((await a.request.get(publicPath)).status()).toBe(404);
    await publish();
    await expect(sliders[0].first()).toHaveValue("20",{timeout:20_000});
    await json(teacher.post(session+"/finish",{headers}),"Encerrar");
    for(const reader of readers) await expect(reader).toHaveCount(0,{timeout:20_000});
    expect((await b.request.get(publicPath)).status()).toBe(404);
    sessionId=undefined;
  } finally {
    if(sessionId) await teacher.post("/api/sessions/"+sessionId+"/finish",{headers}).catch(()=>undefined);
    await a.close(); await b.close(); await learner.close(); await teacher.dispose();
  }
});
