import { expect, test } from "./fixtures";

// The delayed HTTP acknowledgement must pass through Playwright, not a PWA service worker.
test.use({ serviceWorkers: "block" });

const api = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const username = process.env.E2E_TEACHER_USERNAME ?? "professor";
const password = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

test("Arena: pasted activity and timer audio while the tool is closed, mute persists", async ({page}) => {
  test.setTimeout(60_000);
  page.setDefaultTimeout(8000);
  await page.setViewportSize({width:1366,height:768});
  await page.addInitScript(() => {
    // Instrument oscillator starts, not the audible output of physical speakers.
    const original = OscillatorNode.prototype.start;
    const events:number[]=[];
    Object.defineProperty(window,"__timerTones",{value:events});
    OscillatorNode.prototype.start=function(when?:number) {
      events.push(this.frequency.value);
      return original.call(this,when);
    };
  });
  const csrf=await page.request.get(api+"/api/auth/csrf");
  const login=await page.request.post(api+"/api/auth/login",{headers:{"X-XSRF-TOKEN":(await csrf.json()).token},data:{username,password}});
  expect(login.ok()).toBe(true);
  const headers={"X-XSRF-TOKEN":(await (await page.request.get(api+"/api/auth/csrf")).json()).token};
  const stamp=Date.now().toString(36);
  const name="Arena som "+stamp;
  const classroom=await page.request.post(api+"/api/classrooms",{headers,data:{name,code:null}});
  expect(classroom.ok()).toBe(true);
  const id=(await classroom.json()).id;
  const student=await page.request.post(api+"/api/students",{headers,data:{registration:"timer-"+stamp,name:"Aluno sintético",nickname:"Aluno"}});
  expect(student.ok()).toBe(true);
  const studentId=(await student.json()).id;
  expect((await page.request.post(api+"/api/classrooms/"+id+"/students/"+studentId,{headers})).ok()).toBe(true);
  const session=await page.request.post(api+"/api/sessions",{headers,data:{classroomId:id,title:"Teste sonoro",presentStudentIds:[studentId]}});
  expect(session.ok()).toBe(true);

  await page.goto("/teach");
  await expect(page.getByRole("heading",{name:"Turmas",exact:true})).toBeVisible();
  await page.locator("article.overview-class-card").filter({hasText:name}).click();
  await page.getByRole("tab",{name:"Atividades"}).click();
  await page.getByRole("button",{name:"Importar",exact:true}).click();
  await page.getByRole("menuitem",{name:/Colar JSON/}).click();
  const paste=page.getByRole("dialog",{name:"Colar JSON da atividade"});
  const input=paste.getByRole("textbox",{name:"JSON da atividade",exact:true});
  await input.fill("{invalid}");
  await paste.getByRole("button",{name:"Validar e importar"}).click();
  await expect(paste.getByRole("alert")).toContainText("JSON inválido");
  const title="Quiz colado "+stamp;
  const payload=JSON.stringify({version:"1.0",activity:{title,topic:"Programação"},questions:[{type:"TRUE_FALSE",difficulty:"EASY",statement:"O JSON aceita espaços entre tokens.",points:1,answer:true}]});
  await input.fill("```json\n"+payload+"\n```");
  await paste.getByRole("button",{name:"Validar e importar"}).click();
  await expect(page.getByText("O JSON aceita espaços entre tokens.",{exact:true})).toBeVisible();
  await expect(page.getByText("1 questão importada de JSON colado.",{exact:false})).toBeVisible();
  // Reload deliberately discards the synthetic unsaved draft; no activity is persisted.
  await page.goto("/teach");
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Turmas",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Turmas",exact:true})).toBeVisible();
  await page.locator("article.overview-class-card").filter({hasText:name}).click();
  await page.getByRole("tab",{name:"Início",exact:true}).click();
  await page.getByRole("button",{name:/Retomar sessão/}).click();
  // The responsive chrome renders desktop and mobile controls; only one is accessible.
  const timerShortcut=page.getByRole("button",{name:/^Abrir (?:Sincronizando )?Timer(?:$|:| indisponível)/});
  await expect(timerShortcut).toHaveCount(1);
  await timerShortcut.click();
  const timer=page.getByRole("dialog",{name:"Timer"});
  await expect(timer.getByRole("button",{name:"Som do temporizador"})).toHaveAttribute("aria-pressed","true");
  await timer.getByLabel("Minutos",{exact:true}).fill("0");
  await timer.getByLabel("Segundos",{exact:true}).fill("6");
  await timer.getByLabel("Abrir em tela cheia ao iniciar").uncheck();
  // Reproduce a committed start broadcast arriving before its HTTP ACK.
  // Escape must be honored once the in-flight command is reconciled.
  let releaseStart!: () => void;
  const startAck=new Promise<void>(resolve=>{releaseStart=resolve;});
  let committedStart=false;
  await page.route("**/api/sessions/*/timers/*/start",async route=>{
    const response=await route.fetch();
    committedStart=response.ok();
    await startAck;
    await route.fulfill({response});
  });
  try {
    await timer.getByRole("button",{name:"Iniciar agora"}).click();
    await expect.poll(()=>committedStart).toBe(true);
    await expect(timer.getByRole("button",{name:"Pausar",exact:true})).toBeVisible();
    await expect(timer.getByRole("button",{name:"Fechar ferramenta"})).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(timer).toBeVisible();
  } finally { releaseStart(); }
  await expect(timer).not.toBeVisible();
  const tones=()=>page.evaluate(()=>(window as unknown as {__timerTones:number[]}).__timerTones);
  await expect.poll(tones,{timeout:15000}).toContain(1046);
  const played=await tones();
  expect(played.filter(n=>n===880).length).toBeGreaterThanOrEqual(5);
  expect(played.filter(n=>n===1046)).toHaveLength(1);
  await timerShortcut.click();
  await expect(timer.getByRole("button",{name:"Som do temporizador"}).first()).toBeVisible();
  await timer.getByRole("button",{name:"Som do temporizador"}).first().click();
  await expect(timer.getByRole("button",{name:"Som do temporizador"}).first()).toHaveAttribute("aria-pressed","false");
  expect(await page.evaluate(()=>localStorage.getItem("ramuvi:arena:timer-sound"))).toBe("off");
});
