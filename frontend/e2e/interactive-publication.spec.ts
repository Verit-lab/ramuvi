import { expect, test, request, type APIResponse } from "./fixtures";

/** Run only in an isolated stack with explicit publication and live-device study opt-in. */
const api = process.env.E2E_API_URL ?? "http://127.0.0.1:8080";
const username = process.env.E2E_TEACHER_USERNAME ?? "professor";
const password = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

async function json<T>(response: Promise<APIResponse>, label: string): Promise<T> {
  const result = await response;
  expect(result.ok(), label + " (" + result.status() + "): " + await result.text()).toBe(true);
  return await result.json() as T;
}

test("I6b: published pinned simulators, real student study and manual progress", async ({browser}) => {
  test.skip(process.env.E2E_INTERACTIVE_PUBLICATION_ENABLED !== "true", "Explicit isolated publication mode required");
  test.setTimeout(90000);
  const teacher = await request.newContext({baseURL:api});
  const student = await request.newContext({baseURL:api});
  const learner = await browser.newContext();
  let sessionId: string | undefined;
  let headers: Record<string,string> = {};
  try {
    const csrf=await json<{token:string}>(teacher.get("/api/auth/csrf"),"CSRF");
    await json(teacher.post("/api/auth/login",{headers:{"X-XSRF-TOKEN":csrf.token},data:{username,password}}),"Login");
    headers={"X-XSRF-TOKEN":(await json<{token:string}>(teacher.get("/api/auth/csrf"),"CSRF pós-login")).token};
    const stamp=Date.now().toString(36)+Math.random().toString(36).slice(2,5);
    const registration="I6B-"+stamp;
    const classroom=await json<{id:string}>(teacher.post("/api/classrooms",{headers,data:{name:"I6b "+stamp,code:"I"+stamp.slice(-7)}}),"Turma");
    const pupil=await json<{id:string}>(teacher.post("/api/students",{headers,data:{registration,name:"Aluno I6b "+stamp}}),"Aluno");
    expect((await teacher.post("/api/classrooms/"+classroom.id+"/students/"+pupil.id,{headers})).ok()).toBe(true);
    const document={version:1,title:"Simulador fixado "+stamp,states:[{id:"capacity",kind:"integer",min:0,max:100,initial:50}],components:[
      {id:"range",kind:"range",label:"Capacidade",state:"capacity"},{id:"step",kind:"button",label:"Aumentar",action:{kind:"step",state:"capacity",delta:10}}
    ]};
    const resource=await json<{resourceId:string,revision:number}>(teacher.post("/api/library/interactive",{headers,data:document}),"Simulador");
    const material=await json<{id:string}>(teacher.post("/api/library/resources",{headers,data:{title:"Teoria "+stamp,body:"# Teoria I6b",format:"MARKDOWN",sourceType:"MANUAL"}}),"Markdown");
    const journey=await json<{id:string,stages:{id:string}[]}>(teacher.post("/api/journeys",{headers,data:{classroomId:classroom.id,title:"Jornada I6b "+stamp,stages:[
      {title:"Simulador independente",sectionTitle:"Capítulo 1",itemType:"CONTENT",unlockRule:"IMMEDIATE",completionRule:"MANUAL"},
      {title:"Material híbrido",sectionTitle:"Capítulo 2",itemType:"CONTENT",unlockRule:"PREVIOUS_STAGE_COMPLETED",completionRule:"MANUAL",learningResourceId:material.id}
    ]}}),"Jornada");
    const stagePath=(id:string)=>"/api/journeys/"+journey.id+"/stages/"+id+"/interactive";
    for (const [index,stage] of journey.stages.entries()) {
      const path=stagePath(stage.id);
      const view=await json<{updatedAt:string}>(teacher.get(path),"Ler composição");
      const slots=index===0?["main"]:["first","second"];
      await json(teacher.put(path+"/composition",{headers,data:{expectedUpdatedAt:view.updatedAt,bindings:slots.map(slot=>({slot,resourceId:resource.resourceId,revision:resource.revision})),
        markdown:index===0?null:"# Teoria I6b\n\n```ramuvi-interactive\nfirst\n```\n\n```ramuvi-interactive\nsecond\n```"}}),"Vincular revisão");
    }
    await json(teacher.put("/api/library/interactive/"+resource.resourceId+"?expectedRevision=1",{headers,data:{...document,title:"Nova revisão",states:[{...document.states[0],initial:20}]}}),"Revisar original");
    expect((await teacher.post("/api/library/interactive/"+resource.resourceId+"/archive",{headers})).ok()).toBe(true);
    await json(teacher.post("/api/journeys/"+journey.id+"/publish",{headers}),"Publicar Jornada");
    sessionId=(await json<{id:string}>(teacher.post("/api/sessions",{headers,data:{classroomId:classroom.id,title:"Aula I6b",presentStudentIds:[pupil.id]}}),"Sessão")).id;
    const join=await json<{code:string}>(teacher.get("/api/sessions/"+sessionId+"/join-code",{headers}),"Código da sessão");
    const {deviceToken}=await json<{deviceToken:string}>(student.post("/api/join/"+join.code,{data:{identity:registration,rememberDevice:true}}),"Entrada do aluno");
    const redemption=await json<{code:string}>(teacher.post("/api/journeys/"+journey.id+"/redemption/enable",{headers}),"Código da Jornada");
    const claim={"X-Study-Token":deviceToken};
    expect((await student.post("/api/learn/journeys/redeem",{headers:claim,data:{code:redemption.code}})).ok()).toBe(true);
    const base="/api/learn/journeys/"+journey.id;
    const first=journey.stages[0].id,second=journey.stages[1].id;
    const progress=async()=>await json<{progress:{completedContents:number}}>(student.get(base,{headers:claim}),"Progresso");
    const denied=await student.get(base+"/contents/"+second,{headers:claim});
    expect(denied.status()).toBe(409);
    expect(await denied.text()).not.toContain(document.title);
    const learn=await learner.newPage();
    await learn.addInitScript(([key,value])=>localStorage.setItem(key,value),["arena-dev-device:"+classroom.id,deviceToken] as const);
    await learn.goto("/learn/journeys/"+journey.id+"/content/"+first);
    await expect(learn.getByRole("slider")).toHaveValue("50");
    await learn.getByRole("button",{name:"Aumentar",exact:true}).click();
    await expect(learn.getByRole("slider")).toHaveValue("60");
    expect((await progress()).progress.completedContents).toBe(0);
    await learn.getByRole("button",{name:/Concluir/}).click();
    await expect(learn).toHaveURL(new RegExp("/content/"+second+"$"));
    await expect(learn.getByRole("heading",{name:"Teoria I6b"})).toBeVisible();
    const sliders=learn.getByRole("slider");
    await expect(sliders).toHaveCount(2);
    await expect(sliders.first()).toHaveValue("50");
    await expect(sliders.last()).toHaveValue("50");
    await learn.getByRole("button",{name:"Aumentar",exact:true}).first().click();
    await expect(sliders.first()).toHaveValue("60");
    await expect(sliders.last()).toHaveValue("50");
    expect((await progress()).progress.completedContents).toBe(1);
    await learn.getByRole("button",{name:/Concluir/}).click();
    await expect.poll(async()=>(await progress()).progress.completedContents).toBe(2);
  } finally {
    if(sessionId) await teacher.post("/api/sessions/"+sessionId+"/finish",{headers}).catch(()=>undefined);
    await learner.close();
    await teacher.dispose();
    await student.dispose();
  }
});
