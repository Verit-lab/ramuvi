// Synthetic loopback stack. Real Spring HTTP + real production Next UI + PostgreSQL.
// Only the OIDC provider is a fixture. No route mocks or manufactured API responses.
import { createServer, request as upstreamRequest } from "node:http";
import assert from "node:assert/strict";
import { chromium, webkit, devices, request, expect } from "@playwright/test";

let input = "";
for await (const chunk of process.stdin) input += chunk;
const fixture = JSON.parse(input);
for (const value of [fixture.origin, fixture.backend, fixture.frontend]) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/");
}
assert.ok(["chromium","webkit"].includes(fixture.engine));
const origin = new URL(fixture.origin);
const pending = new Set();
const sockets = new Set();
const proxy = createServer((incoming, outgoing) => {
  const target = new URL(incoming.url.startsWith("/api/") ? fixture.backend : fixture.frontend);
  const upstream = upstreamRequest({hostname:target.hostname,port:target.port,path:incoming.url,
    method:incoming.method,headers:incoming.headers},response=>{
      outgoing.writeHead(response.statusCode,response.headers);
      response.pipe(outgoing);
    });
  upstream.on("error",()=>{if(!outgoing.headersSent)outgoing.writeHead(502);outgoing.end();});
  pending.add(upstream);
  upstream.once("close",()=>pending.delete(upstream));
  incoming.pipe(upstream);
});
proxy.on("connection",socket=>{sockets.add(socket);socket.once("close",()=>sockets.delete(socket));});
await new Promise((resolve,reject)=>{proxy.once("error",reject);proxy.listen(Number(origin.port),origin.hostname,resolve);});
const browser=await (fixture.engine==="chromium"?chromium:webkit).launch({headless:true});
const options=fixture.engine==="webkit"?devices["iPhone 13"]:{viewport:{width:390,height:844}};
const learner=await browser.newContext({...options,baseURL:fixture.origin,serviceWorkers:"block"});
const teacher=await browser.newContext({...options,baseURL:fixture.origin,serviceWorkers:"block"});
const anonymous=await request.newContext({baseURL:fixture.origin});
const path="/api/student-account/study/activities/"+fixture.activityId;
const pub="/api/activities/"+fixture.activityId+"/availability";
const errors=[];
const speculativeIdentityRequests=[];
learner.on("request",req=>{
  const url=new URL(req.url());
  if(url.origin===origin.origin && ["/join","/learn/conta"].includes(url.pathname) && url.searchParams.has("_rsc")){
    // Neither destination is clicked by this flow. Any RSC request to these
    // identity/entry screens is speculative work that must not be started.
    speculativeIdentityRequests.push(url.pathname);
  }
});
for(const context of [learner,teacher])context.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
async function csrf(client){
  const r=await client.get("/api/auth/csrf");
  assert.equal(r.status(),200);
  return {"X-XSRF-TOKEN":(await r.json()).token};
}
async function ok(response,label){
  assert.ok(response.ok(),label+": HTTP "+response.status()+" "+(await response.text()).slice(0,350));
  return response;
}
async function read(client,endpoint){return (await ok(await client.get(endpoint),endpoint)).json();}
async function write(client,method,endpoint,data={}){
  return ok(await client.fetch(endpoint,{method,headers:await csrf(client),data}),endpoint);
}
try{
  const page=await learner.newPage(),teach=await teacher.newPage();
  await page.goto("/api/student-oidc/authorization/google");
  await page.waitForURL("**/learn?connected=1");
  await write(page.request,"POST","/api/student-account/classroom-links/accept",{token:fixture.joinToken});
  assert.ok((await read(page.request,"/api/student-account/session")).studentId);
  const journeyPath="/api/student-account/study/journeys/"+fixture.journeyId;
  const achievementPath="/api/student-account/study/achievements";
  async function assertProgress(percent, achievements){
    assert.equal((await read(page.request,journeyPath)).progress.percent,percent);
    assert.equal((await read(page.request,achievementPath)).unlocked,achievements);
  }
  await assertProgress(0,0);
  assert.equal((await anonymous.get(path)).status(),401);
  assert.equal((await page.request.get(path)).status(),404);
  await page.goto("/learn/activities");
  await expect(page.getByText("Nenhuma atividade disponível nas suas turmas.")).toBeVisible();
  await write(teach.request,"POST","/api/auth/login",{username:fixture.teacherUser,password:fixture.teacherPassword});
  await write(teach.request,"PUT","/api/activities/"+fixture.activityId+"/rubric",{criteria:[{title:"Compreensão de funções",description:"Explica o conceito",maxPoints:10}]});
  await teach.goto("/teach");
  await teach.getByRole("button",{name:"Abrir turma "+fixture.roomName}).click();
  await teach.locator(".classroom-section-tab").filter({hasText:"Atividades"}).click();
  await teach.locator("article").filter({has:teach.getByRole("heading",{name:"Prática de programação",exact:true})}).getByRole("button",{name:"Abrir / editar"}).click();
  await teach.getByRole("button",{name:"Conferir e salvar"}).click();
  const panel=teach.locator(".activity-availability-panel");
  await expect(panel.getByText("Não publicada",{exact:true})).toBeVisible();
  teach.once("dialog",d=>d.accept());
  await panel.getByRole("button",{name:"Publicar janela"}).click();
  await expect(panel.getByText("Janela aberta",{exact:true})).toBeVisible();
  assert.equal((await teach.request.get(path)).status(),403);
  await page.getByRole("button",{name:"Atualizar atividades"}).click();
  await expect(page.getByRole("heading",{name:"Prática de programação"})).toBeVisible();
  const before=await read(page.request,path);
  assert.equal(before.submissionId,null);assert.deepEqual(before.questions,[]);
  await page.getByRole("button",{name:"Abrir atividade",exact:true}).click();
  await expect(page.getByRole("button",{name:"Iniciar atividade",exact:true})).toBeVisible();
  assert.equal((await read(page.request,path)).submissionId,null);
  await page.getByRole("button",{name:"Iniciar atividade",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Atividade Prática de programação"});
  await expect(dialog.getByText("Explique a função.")).toBeVisible();
  const start=await read(page.request,path);
  assert.ok(start.submissionId);assert.ok(start.deadlineAt);
  const answer=dialog.getByRole("textbox",{name:"Sua resposta"});
  await answer.fill("Uma função encapsula comportamento.");
  await answer.blur();
  await expect(dialog.getByRole("status")).toContainText("Salvo");
  await dialog.getByRole("button",{name:"Fechar atividade"}).click();
  await page.reload();
  await page.getByRole("button",{name:"Continuar",exact:true}).click();
  await page.getByRole("button",{name:"Continuar atividade",exact:true}).click();
  await expect(answer).toHaveValue("Uma função encapsula comportamento.");
  const resumed=await read(page.request,path);
  assert.equal(resumed.submissionId,start.submissionId);assert.equal(resumed.deadlineAt,start.deadlineAt);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  }
  page.once("dialog",d=>d.accept());
  await dialog.getByRole("button",{name:"Enviar atividade"}).click();
  await expect(dialog.getByText("Suas respostas foram registradas",{exact:false})).toBeVisible();
  const delivered=await read(page.request,path);
  assert.equal(delivered.submissionStatus,"SUBMITTED");
  await assertProgress(50,1);
  // A new rubric for future attempts must not change the already submitted one.
  await write(teach.request,"PUT","/api/activities/"+fixture.activityId+"/rubric",{criteria:[{title:"Critério futuro",description:"Nova rubrica",maxPoints:20}]});
  const assessment="/api/activities/"+fixture.activityId+"/submissions/"+start.submissionId+"/assessment";
  const sealedAssessment=await read(teach.request,assessment);
  assert.equal(sealedAssessment.maxPoints,10);
  assert.equal(sealedAssessment.criteria[0].title,"Compreensão de funções");
  for(const criterion of sealedAssessment.criteria){
    if(criterion.awardedPoints==null)await write(teach.request,"PUT",assessment+"/criteria/"+criterion.id,{awardedPoints:1,teacherComment:"NOTA_PRIVADA_QA"});
  }
  await write(teach.request,"POST",assessment+"/grade");
  await assertProgress(100,3);
  await write(teach.request,"PUT",assessment+"/feedback/draft",{feedback:"Bom trabalho no exercício."});
  assert.ok(!JSON.stringify(await read(page.request,path)).includes("Bom trabalho no exercício."));
  await write(teach.request,"POST",assessment+"/feedback/publish");
  await dialog.getByRole("button",{name:"Atualizar devolutiva"}).click();
  await expect(dialog.getByText("Bom trabalho no exercício.")).toBeVisible();
  await expect(answer).toBeDisabled();
  teach.once("dialog",d=>d.accept());
  await panel.getByRole("button",{name:"Retirar janela"}).click();
  await expect(panel.getByText("Retirada",{exact:true})).toBeVisible();
  assert.equal((await page.request.get(path)).status(),404);
  await page.goto("/learn/activities");
  await expect(page.getByText("Nenhuma atividade disponível nas suas turmas.")).toBeVisible();
  await page.getByRole("link",{name:"Minhas entregas"}).click();
  await page.getByText("Ver devolutiva",{exact:true}).click();
  await expect(page.getByText("Bom trabalho no exercício.")).toBeVisible();
  assert.ok(!(await page.locator("body").innerText()).includes("NOTA_PRIVADA_QA"));
  assert.equal((await page.request.get(pub)).status(),403);
  await assertProgress(100,3);
  await page.goto("/learn/journeys/"+fixture.journeyId);
  await expect(page.getByRole("progressbar",{name:"Progresso da jornada"})).toHaveAttribute("aria-valuenow","100");
  assert.deepEqual(speculativeIdentityRequests,[],"no speculative requests to other identity surfaces");
  assert.deepEqual(errors,[]);
  console.log("ASYNC_REAL_BROWSER_PASS "+fixture.engine);
}catch(error){
  for(const c of [learner,teacher])for(const p of c.pages())console.log("QA_PAGE",p.url(),(await p.locator("body").innerText().catch(()=>"(closed)")).slice(0,3500));
  throw error;
}finally{
  await anonymous.dispose();
  await browser.close();
  // No outstanding browser operations remain. Destroy both sides of the
  // disposable HTTP proxy, including an interrupted streamed Next response.
  for(const upstream of pending)upstream.destroy();
  for(const socket of sockets)socket.destroy();
  await new Promise(resolve=>{proxy.close(resolve);proxy.closeAllConnections();});
}
