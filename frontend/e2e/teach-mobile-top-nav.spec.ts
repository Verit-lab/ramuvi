import { auditTeamSurface } from "./team-a11y";
import { expect, test, type Page } from "./fixtures";
import type { ClassroomHub } from "@/lib/classroom-hub";

// Presentation-only test: synthetic teacher and classroom responses, no real session or backend.
test.use({ serviceWorkers: "block" });
async function mockTeacher(page: Page, { classroomHub = false, active = true } = {}) {
  const classroom = { id: "11111111-1111-4111-8111-111111111111", name: "Aprendizagem Profissional em Serviços de Vigilância", code: "TEST01", active, themeColor: "teal", themeIcon: "security", studentStudyAccessEnabled: true, createdAt: "2026-11-01T00:00:00Z" };
  await page.route("**/api/auth/session", route => route.fulfill({ json: { username: "Professor de teste", role: "TEACHER" } }));
  await page.route("**/api/teacher/capabilities", route => route.fulfill({ json: { classroomHub, librarySharing: false, interactive: false } }));
  await page.route("**/api/dashboard/bootstrap", route => route.fulfill({ json: { classrooms: [classroom], students: [], enrollments: [], sessions: [], sessionParticipants: [], scoreEvents: [], activities: [] } }));
  await page.route("**/api/student-account-invitations/capabilities", route => route.fulfill({ json: { classroomJoinLinksEnabled: false } }));
  await page.route("**/api/integrations/classrooms/*/summary", route => route.fulfill({ json: { integrations: [] } }));
  await page.route("**/api/journeys?**", route => route.fulfill({ json: [] }));
  await page.route("**/api/session-events?*", route => route.fulfill({ json: [] }));
  await page.route("**/api/integrations/connections", route => route.fulfill({ json: [] }));
  return classroom;
}

test("MOB07: compact top tabs preserve four destinations and content flow", async ({ page }) => {
  const classroom = await mockTeacher(page);
  await page.goto("/teach?tela=turma&turma=" + classroom.id);
  const nav = page.getByRole("navigation", { name: "Navegação da turma" });
  await expect(nav).toBeVisible();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  const hero = page.getByTestId("classroom-home-hero");
  const session = page.getByTestId("classroom-session-panel");
  await expect(session).toBeVisible();
  expect(await hero.evaluate(el => el.nextElementSibling?.getAttribute("data-testid"))).toBe("classroom-session-panel");
  await expect(hero.getByTestId("classroom-session-panel")).toHaveCount(0);
  for (const width of [320, 390, 430, 768, 1023, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
      const geometry = await nav.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const header = document.querySelector(".contextual-topbar")!.getBoundingClientRect();
        const content = el.nextElementSibling!.getBoundingClientRect();
        return { position: getComputedStyle(el).position, top: rect.top, bottom: rect.bottom, headerBottom: header.bottom, contentTop: content.top, overflow: document.documentElement.scrollWidth-innerWidth, items: [...el.querySelectorAll("button")].filter(btn=>btn.getClientRects().length>0).map(btn => { const b = btn.getBoundingClientRect(); return { text: btn.querySelector("strong")?.textContent, width: b.width, height: b.height, left: b.left, right: b.right }; }) };
      });
      expect(await hero.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe("0px");
      expect(await session.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe(width <= 640 ? "0px" : "1px");
      if (width <= 1023) {
        expect(Math.abs(geometry.top - geometry.headerBottom)).toBeLessThanOrEqual(1);
        expect(await nav.evaluate(el => {const c=getComputedStyle(el);return [c.paddingTop,c.paddingBottom];})).toEqual(["8px","8px"]);
      }
      const global = await page.locator(".contextual-topbar").evaluate(el => {
        const brand=el.querySelector(".topbar-brand")!.getBoundingClientRect();
        const nav=el.querySelector(".topbar-global-nav")!.getBoundingClientRect();
        const profile=el.querySelector(".topbar-profile")!.getBoundingClientRect();
        return { sameRow: nav.top < brand.bottom && nav.bottom > brand.top && profile.top < nav.bottom && profile.bottom > nav.top, disjoint:brand.right <= nav.left+1 && nav.right <= profile.left+1, targets:[...el.querySelectorAll(".topbar-global-nav-item")].map(b=>b.getBoundingClientRect().width) };
      });
      expect(global.sameRow,width+" header row").toBe(true);
      expect(global.disjoint,width+" header overlap").toBe(true);
      expect(global.targets.every(w=>w>=44)).toBe(true);
      expect(geometry.position).not.toBe("fixed");
      expect(geometry.top).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
      expect(geometry.bottom).toBeLessThanOrEqual(geometry.contentTop + 1);
      expect(geometry.overflow, width + " " + theme).toBeLessThanOrEqual(1);
      expect(geometry.items.map(item=>item.text)).toEqual(width>=1200?["Início", "Jornadas", "Atividades", "Arena", "Gerenciar turma"]:["Início", "Jornadas", "Atividades", "Arena"]);
      for (const item of geometry.items) {
        expect(item.height).toBeGreaterThanOrEqual(44);
        expect(item.width).toBeGreaterThanOrEqual(44);
        expect(item.left).toBeGreaterThanOrEqual(-1);
        expect(item.right).toBeLessThanOrEqual(width+1);
      }
    }
  }
  await page.setViewportSize({width:390,height:844});
  await nav.getByRole("tab", {name:/Jornadas/}).click();
  await expect(nav.getByRole("tab", {name:/Jornadas/})).toHaveAttribute("aria-selected","true");
  await expect(page).toHaveURL(/aba=jornadas/);
  await nav.getByRole("tab", {name:/Início/}).click();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  const profile = page.getByRole("button", {name:"Abrir menu do professor"});
  await profile.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  for (const item of await menu.getByRole("menuitem").all()) {
    expect(await item.evaluate(el => { const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); })).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(profile).toBeFocused();
});

test("MOB14: hub states use an independent compact panel", async ({ page }) => {
  const classroom = await mockTeacher(page, { classroomHub: true });
  const activeSession = {
    id: "22222222-2222-4222-8222-222222222222",
    title: "Sessão de teste",
    status: "ACTIVE" as const,
    startedAt: "2026-12-03T12:00:00Z",
    endedAt: null,
    participantCount: 1,
    presentCount: 1,
    connectedCount: 1,
    activeMinutes: 10,
    stale: false,
  };
  const hub: ClassroomHub = {
    classroom,
    activeSession: null,
    recentSessions: [],
    totals: { activeStudents: 1, publishedJourneys: 0, draftJourneys: 0, activities: 0, sessions: 0 },
  };
  await page.route("**/api/classrooms/*/hub", route => route.fulfill({ json: hub }));
  for (const state of ["start", "resume", "stale", "disabled"] as const) {
    hub.classroom.active = state !== "disabled";
    hub.activeSession = state === "start" || state === "disabled" ? null : { ...activeSession, stale: state === "stale" };
    await page.goto("/teach?tela=turma&turma=" + classroom.id);
    const hero = page.getByTestId("classroom-home-hero");
    const panel = page.getByTestId("classroom-hub-primary");
    await expect(panel).toHaveAttribute("data-state", state);
    await expect(hero.getByTestId("classroom-hub")).toHaveCount(0);
    expect(await hero.evaluate(el => el.nextElementSibling?.getAttribute("data-testid"))).toBe("classroom-home-operations");
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const theme of ["light", "dark"]) {
        await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
        expect(await page.evaluate(() => document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
        for (const button of await panel.getByRole("button").all()) {
          const box = await button.boundingBox();
          expect(box!.height).toBeGreaterThanOrEqual(44);
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
        }
      }
    }
    if (state === "disabled") await expect(panel.getByRole("button")).toHaveCount(0);
    else if (state === "start") await expect(panel.getByTestId("hub-start").locator('[data-interface-symbol="play"]')).toBeVisible();
    else {
      await expect(panel.getByTestId("hub-resume").locator('[data-interface-symbol="resume"]')).toBeVisible();
      await expect(panel.getByTestId("hub-switch").locator('[data-interface-symbol="stop"]')).toBeVisible();
    }
  }
});

test("MOB20: desktop context is distinct and MOB23 decorative symbol is enlarged", async ({ page }) => {
  const classroom = await mockTeacher(page);
  await page.goto("/teach?tela=turma&turma=" + classroom.id);
  const hero = page.getByTestId("classroom-home-hero");
  const glyph = hero.getByTestId("classroom-home-glyph");
  const switcher = page.getByTestId("classroom-context-switcher");
  for (const width of [320, 390, 768, 1024, 1025, 1280, 1440, 1920]) {
    await page.setViewportSize({width,height:900});
    for (const theme of ["light","dark"]) {
      await page.evaluate(value => document.documentElement.dataset.theme=value, theme);
      await expect(glyph.locator("svg")).toHaveAttribute("data-classroom-symbol","security");
      const geometry = await hero.evaluate(el=>{
        const glyph=el.querySelector('[data-testid="classroom-home-glyph"]')!;
        const g=glyph.getBoundingClientRect(), h=el.getBoundingClientRect();
        return {size:g.width, opacity:getComputedStyle(glyph).opacity, contained:g.top>=h.top-1&&g.bottom<=h.bottom+1, pointer:getComputedStyle(glyph).pointerEvents, overflow:document.documentElement.scrollWidth-innerWidth};
      });
      expect(geometry.size).toBeGreaterThanOrEqual(width<=640?72:88);
      expect(geometry.size).toBeLessThanOrEqual(112);
      expect(Number(geometry.opacity)).toBeCloseTo(.07, 2);
      expect(geometry.pointer).toBe("none");
      expect(geometry.contained).toBe(true);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      await expect(hero.getByRole("button", {name:"Gerenciar turma"})).toHaveCount(0);
      if(width>1024){
        await expect(switcher).toBeVisible();
        await expect(switcher.locator("svg[data-classroom-symbol]")).toHaveAttribute("data-classroom-symbol","security");
        const nav=await page.getByRole("navigation",{name:"Navegação global"}).boundingBox();
        const context=await switcher.boundingBox();
        const profile=await page.getByRole("button",{name:"Abrir menu do professor"}).boundingBox();
        expect(context!.x).toBeGreaterThanOrEqual(nav!.x+nav!.width-1);
        expect(context!.x+context!.width).toBeLessThanOrEqual(profile!.x+1);
        await switcher.getByTitle("Trocar turma").click();
        const list=page.getByRole("listbox");
        await expect(list).toBeVisible();
        await expect(list.getByRole("option")).toHaveCount(1);
        const option=list.getByRole("option");
        expect(await option.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
        await page.keyboard.press("Escape");
        await expect(switcher.getByTitle("Trocar turma")).toBeFocused();
      }
    }
  }
});

async function mockLiveGestureSession(page: Page, participantCount = 1) {
  const classroom = await mockTeacher(page);
  const id = "22222222-2222-4222-8222-222222222222";
  const session = { id, classroomId: classroom.id, classroomName: classroom.name, title: "Sessão QA", status: "ACTIVE", startedAt: new Date().toISOString(), endedAt: null };
  const student = { id: "33333333-3333-4333-8333-333333333333", name: "Aluno QA", nickname: "Aluno", registration: "QA01", active: true };
  const participant = { id: "44444444-4444-4444-8444-444444444444", studentId: student.id, sessionId: id, name: student.name, displayName: "Aluno QA", present: true, connected: true };
  const students = Array.from({length:participantCount},(_,i)=>i===0?student:{...student,id:"33333333-3333-4333-8333-"+String(i+1).padStart(12,"0"),name:"Aluno QA "+(i+1),nickname:"Aluno "+(i+1),registration:"QA"+(i+1)});
  const participants = students.map((s,i)=>({...participant,id:"44444444-4444-4444-8444-"+String(i+1).padStart(12,"0"),studentId:s.id,name:s.name,displayName:s.name}));
  await page.route("**/api/dashboard/bootstrap", route => route.fulfill({ json: { classrooms: [classroom], students, enrollments: students.map(s=>({classroomId:classroom.id,studentId:s.id,active:true})), sessions: [session], sessionParticipants: participants, scoreEvents: [], activities: [] } }));
  await page.route("**/api/sessions/"+id+"**", route => {
    const suffix = new URL(route.request().url()).pathname.split(id)[1];
    if (suffix === "") return route.fulfill({json: session});
    if (suffix === "/join-code") return route.fulfill({json: {code:"QA1234",expiresAt:"2099-01-01T00:00:00Z"}});
    if (suffix === "/participants") return route.fulfill({json:participants});
    if (suffix === "/timers") return route.fulfill({json:[]});
    if (suffix === "/buzzer") return route.fulfill({json:{status:"IDLE",presses:[]}});
    if (suffix === "/mechanics") return route.fulfill({json:{sessionId:id,drawCounts:{},answeredQuestionIds:[],groups:[],groupSize:2,selectorPresentation:"GRID_SPOTLIGHT"}});
    if (suffix === "/mechanics/arena/flow") return route.fulfill({json:{sessionId:id,steps:[],started:false,hasPrevious:false,hasNext:false}});
    if (suffix === "/ranking") return route.fulfill({json:{sessionId:id,presentation:{visible:false,anonymized:true,limit:"TOP_5"},entries:[],hasScoreEvents:false,scoredParticipantCount:0}});
    if (suffix === "/learning-checks/current") return route.fulfill({json:{run:null,options:[],responses:[]}});
    if (suffix === "/contextual-material" || suffix === "/material-presentation") return route.fulfill({json:null});
    if (suffix === "/draw-attempts/state") return route.fulfill({json:{sessionId:id,policy:"ROUND_ROBIN_SHUFFLED",roundNumber:1,revision:1,calledUniqueCount:0,confirmedCount:0,passedCount:0,voidedCount:0,presentCount:participantCount,eligibleCurrentRoundCount:participantCount,canStartNextRound:false,currentAttempt:null,history:[]}});
    if (suffix === "/events") return route.fulfill({json:[]});
    if (suffix === "/quiz" || suffix === "/poll" || suffix === "/word-cloud" || suffix === "/quiz/current" || suffix === "/poll/current" || suffix === "/word-cloud/current") return route.fulfill({json:{round:null}});
    return route.fulfill({status:404});
  });
  await page.route("**/api/learning-targets", route => route.fulfill({json:[]}));
  await page.routeWebSocket(/\/ws\/sessions?\//, ws => ws.onMessage(raw => {
    if (JSON.parse(String(raw)).type==="PING") ws.send(JSON.stringify({type:"PONG"}));
  }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {configurable:true,value:{writeText:async (value:string)=>{(window as Window & {qaClipboard?:string}).qaClipboard=value;}}});
  });
  return classroom;
}

test("MOB24 refinement: teacher session code, dynamics selector, projector and integrated sheet", async ({ page }, testInfo) => {
  const classroom = await mockLiveGestureSession(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const trigger=page.getByRole("button",{name:"Dinâmicas da Arena"});
  const code=page.getByRole("button",{name:"Copiar código da sessão QA1234"});
  const projector=page.getByRole("button",{name:"Ativar projetor"});
  await expect(projector).toBeEnabled();
  await expect(page.locator(".arena-live-topbar").getByText("QA1234")).toHaveCount(0);
  await expect(code).toBeHidden();
  for (const width of [320,390,768]) {
    await page.setViewportSize({width,height:844});
    for (const theme of ["light","dark"]) {
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      const [nav, select, project, brand, context] = await Promise.all([page.locator(".arena-cockpit-nav").boundingBox(),page.locator(".arena-nav-contextual").boundingBox(),page.locator(".arena-nav-mobile-projector").boundingBox(),page.locator(".arena-nav-brand").boundingBox(),page.locator(".arena-nav-mobile-title").boundingBox()]);
      expect(Math.abs(select!.width-nav!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(project!.width-select!.width)).toBeLessThanOrEqual(1);
      expect(select!.y).toBeGreaterThanOrEqual(project!.y+project!.height+7);
      expect(select!.height).toBeGreaterThan(project!.height);
      expect(nav!.x).toBeCloseTo(width <= 430 ? 12 : 16, 0);
      expect(project!.height).toBeGreaterThanOrEqual(43.9);
      expect(context!.x).toBeGreaterThanOrEqual(brand!.x+brand!.width);
      expect(select!.y).toBeGreaterThanOrEqual(context!.y+context!.height);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({width:390,height:844});
  for (const theme of ["light","dark"]) {
    await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
    await expect(projector.locator(".arena-projector-toggle-label")).toHaveText("Projeção");
    await expect(projector).toHaveAccessibleName("Projeção — Ativar projetor");
    await expect(trigger).toContainText("Sorteio");
    const contextNav=page.locator(".arena-nav-mobile-title");
    await expect(contextNav).toContainText(classroom.name);
    await expect(contextNav.getByText("Voltar para a turma",{exact:true})).toHaveCount(0);
    await expect(contextNav.locator('svg[data-interface-symbol="back"]')).toHaveCount(0);
    await expect(contextNav.getByRole("button",{name:`Voltar para a turma ${classroom.name}`})).toBeVisible();
    await expect(trigger.locator('svg[data-interface-symbol="expand"]')).toHaveCount(1);
    await expect(trigger.getByTestId("arena-current-dynamic-icon").locator("svg")).toHaveCount(1);
    await expect(page.locator(".arena-live-topbar")).toBeHidden();
    await trigger.click();
    const sheet=page.getByRole("dialog",{name:"Menu da Arena"});
    await expect(sheet).toBeVisible();
    await expect(trigger.locator('svg[data-interface-symbol="collapse"]')).toHaveCount(1);
    await expect(code).toBeInViewport();
    await expect(sheet.locator("[data-nav-group]")).toHaveCount(4);
    expect(await sheet.locator("[data-nav-group]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("data-nav-group")))).toEqual(["conduct","interactions","content","followup"]);
    await expect(sheet.getByText("GAMIFICAÇÃO",{exact:true})).toHaveCount(0);
    const wide = sheet.getByRole("button",{name:"Nuvem de Palavras",exact:true});
    await expect(wide).toHaveClass(/arena-nav-wide/);
    // Session-specific actions only. Global account navigation remains outside the mobile sheet.
    await expect(sheet.getByRole("button",{name:"Voltar para a turma",exact:true})).toHaveCount(0);
    await expect(sheet.getByRole("button",{name:"Configurações",exact:true})).toHaveCount(0);
    await expect(sheet.getByRole("button",{name:"Sair da conta",exact:true})).toHaveCount(0);
    await expect(sheet.getByText("GERENCIAMENTO",{exact:true})).toHaveCount(0);
    const sessionSection=sheet.locator(".arena-nav-mobile-session");
    await expect(sessionSection.getByText("SESSÃO",{exact:true})).toBeVisible();
    await expect(sessionSection.getByText("Duração da sessão",{exact:true})).toBeVisible();
    await expect(sessionSection.getByRole("button")).toHaveCount(0);
    await expect(sheet.getByRole("button",{name:"Fechar menu da Arena"})).toBeFocused();
    await expect(sheet.getByRole("button",{name:"Fechar menu da Arena"}).locator('svg[data-interface-symbol="close"]')).toHaveCount(1);
    await code.click();
    expect(await page.evaluate(()=>(window as Window & {qaClipboard?:string}).qaClipboard)).toBe("QA1234");
    await sheet.getByRole("button",{name:"Fechar menu da Arena"}).focus();
    await expect(page.locator(".arena-session-workspace")).toHaveAttribute("inert","");
    await expect(sheet.getByRole("button",{name:"Fechar menu da Arena"})).toBeFocused();
    await expect(sheet.getByRole("button",{name:"Sorteio",exact:true})).toHaveAttribute("aria-current","page");
    await page.screenshot({path:testInfo.outputPath("mob24-teacher-"+theme+".png")});
    await sessionSection.scrollIntoViewIfNeeded();
    expect(await sheet.locator(".arena-nav-scroll").evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.locator(".arena-session-workspace")).not.toHaveAttribute("inert","");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await trigger.click();
  await expect(code).toBeInViewport();
  await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Enquete",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Menu da Arena"})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"Enquete",exact:true})).toBeVisible();
  await expect(trigger).toContainText("Enquete");
  await expect(page.getByRole("heading", {name:"Enquete",exact:true})).toHaveCount(1);
  await expect(page.getByTestId("dynamic-header").getByTestId("dynamic-header-icon")).toBeHidden();
  await trigger.click();
  await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Sair da dinâmica",exact:true}).click();
  await expect(trigger).toContainText("Roteiro da Arena");
  await expect(page.getByRole("heading",{name:"Roteiro da Arena",exact:true})).toBeVisible();
  await expect(projector).toBeEnabled();
  await trigger.click();
  await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Sorteio",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Sorteio da turma",exact:true})).toHaveCount(1);
  await expect(page.getByRole("button",{name:"Ajustes do sorteio",exact:true})).toHaveCount(1);
  await page.setViewportSize({width:1440,height:900});
  await expect(trigger).toBeHidden();
  await expect(page.locator(".arena-nav-scroll")).toBeVisible();
  await expect(page.locator(".arena-live-topbar")).toBeVisible();
  await expect(projector).toHaveCount(1);
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("button",{name:`Voltar para a turma ${classroom.name}`}).click();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
});

// I5.6: exactly seven primary entries; Timer, Pontuação rápida and Buzzer in a compact
// secondary block; Boss Battle behind an accessible legacy disclosure, still reachable.
const I56_PRIMARY_OFF = ["Presença e acesso","Sorteio","Organizar turma","Quiz","Enquete","Nuvem de Palavras","Ranking"];
const I56_PRIMARY_ON = ["Presença e acesso","Sorteio","Equipes","Quiz","Enquete","Nuvem de Palavras","Placar"];
const I56_PRIMARY_SELECTOR = ['conduct','interactions','followup'].map(group=>`[data-nav-group="${group}"] > button`).join(",");

async function i56Catalogue(root: ReturnType<Page["locator"]>) {
  return root.evaluate((el, selector) => ({
    primary: [...el.querySelectorAll<HTMLElement>(selector)].map(button=>button.getAttribute("aria-label")),
    sections: [...el.querySelectorAll<HTMLElement>('[data-nav-tier="secondary"]')].map(section=>section.getAttribute("data-nav-section")),
    tools: [...el.querySelectorAll<HTMLElement>('[data-nav-section="tools"] > button')].map(button=>button.getAttribute("aria-label")),
  }), I56_PRIMARY_SELECTOR);
}

test("I5.6: seven primary entries, reachable secondary tools and legacy Boss Battle preserve context and keyboard", async ({ page }) => {
  const classroom = await mockLiveGestureSession(page);
  const id = "22222222-2222-4222-8222-222222222222";
  let timerReads = 0;
  await page.route("**/api/sessions/"+id+"/timers", route => { timerReads++; return route.fulfill({json:[]}); });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const trigger = page.getByRole("button",{name:"Dinâmicas da Arena"});
  await expect(trigger).toContainText("Sorteio");
  const sheet = page.getByRole("dialog",{name:"Menu da Arena"});

  for (const width of [320,390,768]) {
    await page.setViewportSize({width,height:844});
    for (const theme of ["light","dark"]) {
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      await trigger.click();
      await expect(sheet).toBeVisible();
      expect(await i56Catalogue(sheet)).toEqual({ primary: I56_PRIMARY_OFF, sections: ["tools","legacy"], tools: ["Timer","Pontuação rápida","Buzzer"] });
      // Option D groups are unchanged: secondary sections use their own attribute.
      await expect(sheet.locator("[data-nav-group]")).toHaveCount(4);
      const legacy = sheet.getByRole("button",{name:"Dinâmicas legadas",exact:true});
      await expect(legacy).toHaveAttribute("aria-expanded","false");
      await expect(legacy).toHaveAttribute("aria-controls","arena-nav-section-legacy");
      await expect(sheet.getByRole("button",{name:"Boss Battle",exact:true})).toHaveCount(0);
      const geometry = await sheet.evaluate(el => ({
        heights: [...el.querySelectorAll<HTMLElement>('[data-nav-tier="secondary"] > button')].map(button=>button.getBoundingClientRect().height),
        contained: [...el.querySelectorAll<HTMLElement>('[data-nav-tier="secondary"] > button')].every(button=>{const r=button.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1;}),
        overflow: document.documentElement.scrollWidth-innerWidth,
        nestedDialogs: el.querySelectorAll('[data-nav-tier="secondary"] [role="dialog"],[data-nav-tier="secondary"] [role="menu"],[data-nav-tier="secondary"] [aria-haspopup]').length,
        bodyLocked: document.body.style.overflow,
      }));
      expect(geometry.heights).toHaveLength(4);
      for (const height of geometry.heights) expect(height).toBeGreaterThanOrEqual(43.9);
      expect(geometry.contained).toBe(true);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      expect(geometry.nestedDialogs, "no nested menu/modal inside the sheet").toBe(0);
      expect(geometry.bodyLocked).toBe("hidden");
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  }

  // Keyboard: the disclosure toggles in place, keeps focus, and its entry follows in tab order.
  await page.setViewportSize({width:390,height:844});
  await trigger.click();
  const legacy = sheet.getByRole("button",{name:"Dinâmicas legadas",exact:true});
  await legacy.focus();
  await page.keyboard.press("Enter");
  await expect(legacy).toHaveAttribute("aria-expanded","true");
  await expect(legacy).toBeFocused();
  await expect(page.locator(".arena-session-workspace")).toHaveAttribute("inert","");
  expect(await page.evaluate(()=>document.body.style.overflow)).toBe("hidden");
  await page.keyboard.press("Tab");
  const boss = sheet.getByRole("button",{name:"Boss Battle",exact:true});
  await expect(boss).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"Boss Battle",exact:true})).toBeVisible();
  await expect(trigger).toContainText("Boss Battle");
  await expect(trigger).toBeFocused();
  await expect(page.locator(".arena-session-workspace")).not.toHaveAttribute("inert","");
  expect(await page.evaluate(()=>document.body.style.overflow)).not.toBe("hidden");

  // A current legacy dynamic is never hidden; the disclosure stays mounted and
  // keyboard-focusable but cannot collapse a dynamic in use.
  await trigger.click();
  const pinnedLegacy = sheet.getByRole("button",{name:"Dinâmicas legadas",exact:true});
  await expect(pinnedLegacy).toHaveAttribute("aria-expanded","true");
  await expect(pinnedLegacy).toHaveAttribute("aria-disabled","true");
  await pinnedLegacy.focus();
  await page.keyboard.press("Enter");
  await expect(pinnedLegacy).toBeFocused();
  await expect(pinnedLegacy).toHaveAttribute("aria-expanded","true");
  await expect(sheet.getByRole("button",{name:"Boss Battle",exact:true})).toHaveAttribute("aria-current","page");
  // Timer opens over Boss Battle without replacing it.
  await sheet.getByRole("button",{name:"Timer",exact:true}).click();
  const timer = page.getByRole("dialog",{name:"Timer"});
  await expect(timer).toBeVisible();
  await expect.poll(()=>timerReads).toBeGreaterThan(0);
  await expect(trigger).toContainText("Boss Battle");
  await expect(page.getByTestId("dynamic-header")).toHaveAttribute("data-dynamic","boss");
  await page.keyboard.press("Escape");
  await expect(timer).toHaveCount(0);
  await expect(page.getByTestId("dynamic-header")).toHaveAttribute("data-dynamic","boss");

  // Quick score opens the existing drawer and preserves the underlying screen.
  await trigger.click();
  await sheet.getByRole("button",{name:"Pontuação rápida",exact:true}).click();
  const quickScore = page.getByRole("dialog",{name:"Pontuação rápida"});
  await expect(quickScore).toBeVisible();
  await expect(page.getByTestId("dynamic-header")).toHaveAttribute("data-dynamic","boss");
  await page.keyboard.press("Escape");
  await expect(quickScore).toHaveCount(0);
  await expect(page.getByTestId("dynamic-header")).toHaveAttribute("data-dynamic","boss");

  // Buzzer keeps its existing action: it opens its own screen in the main area.
  await trigger.click();
  await sheet.getByRole("button",{name:"Buzzer",exact:true}).click();
  await expect(page.getByTestId("dynamic-header")).toHaveAttribute("data-dynamic","buzzer");
  await expect(trigger).toContainText("Buzzer");
  await trigger.click();
  await expect(sheet.getByRole("button",{name:"Buzzer",exact:true})).toHaveAttribute("aria-current","page");
  // Boss is no longer current: the disclosure comes back with the state the teacher left.
  await expect(sheet.getByRole("button",{name:"Dinâmicas legadas",exact:true})).toHaveAttribute("aria-expanded","true");
  await expect(sheet.getByRole("button",{name:"Dinâmicas legadas",exact:true})).not.toHaveAttribute("aria-disabled","true");
  await page.keyboard.press("Escape");

  // Desktop and tablet rail: same registry, no selector, secondary targets match the primary ones.
  for (const width of [1024,1440]) {
    await page.setViewportSize({width,height:900});
    await expect(trigger).toBeHidden();
    const rail = page.locator(".arena-nav-scroll");
    await expect(rail).toBeVisible();
    expect(await i56Catalogue(rail)).toEqual({ primary: I56_PRIMARY_OFF, sections: ["tools","legacy"], tools: ["Timer","Pontuação rápida","Buzzer"] });
    const parity = await rail.evaluate(el => {
      const primary = el.querySelector<HTMLElement>('[data-nav-group="conduct"] > button')!.getBoundingClientRect();
      return [...el.querySelectorAll<HTMLElement>('[data-nav-tier="secondary"] > button')]
        .filter(button=>button.getClientRects().length>0)
        .map(button=>Math.abs(button.getBoundingClientRect().height-primary.height));
    });
    expect(parity).toHaveLength(4);
    await expect(rail.getByRole("button",{name:"Timer",exact:true})).toBeHidden();
    await expect(page.getByRole("button",{name:/Abrir Timer/})).toBeVisible();
    for (const delta of parity) expect(delta).toBeLessThanOrEqual(1);
    const toggle = rail.getByRole("button",{name:"Dinâmicas legadas",exact:true});
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded","false");
    await expect(rail.getByRole("button",{name:"Boss Battle",exact:true})).toHaveCount(0);
    await toggle.click();
    await expect(rail.getByRole("button",{name:"Boss Battle",exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
});

test("I5.6: Teams ON relabels only Equipes and Placar; the catalogue stays at seven primary entries", async ({ page }) => {
  const classroom = await mockLiveGestureSession(page);
  await page.route("**/api/teacher/capabilities",route=>route.fulfill({json:{sessionTeams:true}}));
  await page.route("**/api/auth/csrf",route=>route.fulfill({json:{token:"qa-csrf"}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
  const sheet = page.getByRole("dialog",{name:"Menu da Arena"});
  expect(await i56Catalogue(sheet)).toEqual({ primary: I56_PRIMARY_ON, sections: ["tools","legacy"], tools: ["Timer","Pontuação rápida","Buzzer"] });
  await expect(sheet.getByRole("button",{name:"Organizar turma",exact:true})).toHaveCount(0);
  await expect(sheet.getByRole("button",{name:"Ranking",exact:true})).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:1440,height:900});
  expect(await i56Catalogue(page.locator(".arena-nav-scroll"))).toEqual({ primary: I56_PRIMARY_ON, sections: ["tools","legacy"], tools: ["Timer","Pontuação rápida","Buzzer"] });
});

test("I7.2: Arena ignores a foreign-session realtime event and retains its own score context", async ({page}) => {
  const classroom = await mockLiveGestureSession(page);
  const id = "22222222-2222-4222-8222-222222222222";
  const foreign = "99999999-9999-4999-8999-999999999999";
  // Override the socket mock and keep the current connection available.
  let emit: ((payload: unknown) => void) | undefined;
  await page.routeWebSocket(/\/ws\/sessions?\//, socket => {
    emit = payload => socket.send(JSON.stringify(payload));
    socket.onMessage(raw => {
      if (JSON.parse(String(raw)).type === "PING") socket.send(JSON.stringify({type:"PONG"}));
    });
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const trigger=page.getByRole("button",{name:"Dinâmicas da Arena"});
  await trigger.click();
  await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Buzzer",exact:true}).click();
  await expect(page.getByRole("button",{name:"Abrir Buzzer",exact:true})).toBeVisible();
  await expect.poll(()=>Boolean(emit)).toBe(true);
  const send = (sessionId: string, name: string, status: "OPEN"|"CLOSED") => emit!({
    type:"BUZZER_STATE", sessionId, occurredAt:"2026-12-04T12:00:00Z",
    payload:{status,presses:[{id:"press-"+name,participantId:"44444444-4444-4444-8444-444444444444",
      studentId:"33333333-3333-4333-8333-333333333333",name,displayName:name,position:1,receivedAt:"2026-12-04T12:00:00Z"}]}
  });
  send(id,"Aluno legítimo da sessão","OPEN");
  await expect(page.locator(".buzzer-podium-list")).toContainText("Aluno legítimo da sessão");
  send(foreign,"IDENTIDADE DE OUTRA SESSÃO","CLOSED");
  // A matching follow-up event proves the socket remained active and delivered
  // after the foreign frame; do not merely assert before the message is processed.
  await expect.poll(()=>page.locator(".buzzer-orb").getAttribute("class")).toContain("open");
  await page.waitForTimeout(100);
  await expect(page.locator(".buzzer-podium-list")).toContainText("Aluno legítimo da sessão");
  await expect(page.getByText("IDENTIDADE DE OUTRA SESSÃO",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Nova rodada",exact:true})).toBeVisible();
  send(id,"Aluno legítimo atualizado","CLOSED");
  await expect(page.locator(".buzzer-podium-list")).toContainText("Aluno legítimo atualizado");
  await expect(page.locator(".buzzer-orb")).toHaveClass(/closed/);
});

test("Teach management relocates roster and history, with old URLs, Home ranking and Back preserved", async ({page}) => {
  const classroom=await mockTeacher(page);
  let historyReads=0;
  await page.route("**/api/session-events?*", route=>{historyReads++; return route.fulfill({json:[]});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const nav=page.getByRole("navigation",{name:"Navegação da turma"});
  await expect(nav.getByRole("tab")).toHaveCount(3);
  await page.getByRole("button",{name:/Ranking da turma/}).click();
  await expect(page.getByRole("heading",{name:"Ranking geral"})).toBeVisible();
  await expect(nav.getByRole("tab",{name:"Início (Ranking aberto)"})).toHaveAttribute("aria-selected","true");
  await page.getByRole("button",{name:"Voltar para Início"}).click();
  await page.getByRole("button",{name:"Adicionar alunos",exact:true}).click();
  await expect(page).toHaveURL(/tela=gerenciar-turma.*aba=alunos/);
  await expect(page.locator("#classroom-settings-students")).toBeVisible();
  await expect(nav).toHaveCount(0);
  expect(historyReads).toBe(0);
  const manage=page.getByRole("navigation",{name:"Seções das configurações da turma"});
  await page.getByRole("button",{name:"Voltar ao gerenciamento"}).click();
  await manage.getByRole("button",{name:"Histórico",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Histórico",exact:true})).toBeVisible();
  await expect(page).toHaveURL(/aba=historico/);
  await expect.poll(()=>historyReads).toBeGreaterThan(0);
  await expect(page.locator("#classroom-settings-students")).toHaveCount(0);
  await page.goBack();
  await expect(manage).toBeVisible();
  await page.goBack();
  await expect(page.locator("#classroom-settings-students")).toBeVisible();
  await page.goForward();
  await expect(manage).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading",{name:"Histórico",exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Histórico",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Voltar ao gerenciamento"}).click();
  await manage.getByRole("button",{name:"Identificação",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Identificação"})).toBeVisible();
  await expect(page.locator("#classroom-settings-history")).toHaveCount(0);
  await page.getByRole("button",{name:"Voltar ao gerenciamento"}).click();
  await page.getByRole("button",{name:/Voltar para a turma/}).click();
  await expect(nav).toBeVisible();
  await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=alunos");
  await expect(page).toHaveURL(/tela=gerenciar-turma.*aba=alunos/);
  await expect(page.locator("#classroom-settings-students")).toBeVisible();
  await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=historico");
  await expect(page).toHaveURL(/tela=gerenciar-turma.*aba=historico/);
  await expect(page.getByRole("heading",{name:"Histórico",exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test("Teach global destinations use one header row and Library returns through browser history", async ({page}) => {
  const classroom=await mockTeacher(page);
  await page.route(/\/api\/library\/resources(?:\?.*)?$/,r=>r.fulfill({json:[]}));
  await page.route("**/api/library/resources/facets",r=>r.fulfill({json:{subjects:[],tags:[],languages:[]}}));
  await page.setViewportSize({width:320,height:700});
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const global=page.getByRole("navigation",{name:"Navegação global"});
  await global.getByRole("button",{name:"Biblioteca"}).click();
  await expect(page.getByRole("heading",{name:"Biblioteca"})).toBeVisible();
  await expect(global.getByRole("button",{name:"Biblioteca"})).toHaveAttribute("aria-current","page");
  await expect(page.getByRole("navigation",{name:"Navegação da turma"})).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  await global.getByRole("button",{name:"Turmas"}).click();
  await expect(page.getByRole("heading",{name:"Turmas",exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test("Home fidelity: full-width management at end, compact Arena and unified descriptive shortcuts", async ({page}, testInfo) => {
  const classroom=await mockTeacher(page);
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const hero=page.getByTestId("classroom-home-hero");
  const footer=page.getByTestId("classroom-management-footer");
  const manage=footer.getByRole("button",{name:"Gerenciar turma"});
  const panel=page.getByTestId("classroom-session-panel");
  const students=page.getByTestId("classroom-summary").getByRole("button",{name:"Adicionar alunos"});
  const activities=page.getByTestId("classroom-summary").getByRole("button",{name:"Preparar atividades"});
  const ranking=page.getByRole("button",{name:"Ranking da turma",exact:true});
  for(const width of [320,390,430,640,768,1440]){
    await page.setViewportSize({width,height:844});
    for(const theme of ["light","dark"]){
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      await expect(hero.getByText("TURMA",{exact:true})).toBeVisible();
      await expect(panel.getByTestId("classroom-session-action")).toBeVisible();
      if(width<=640) await expect(panel.getByText("Sem sessão ativa",{exact:true})).toBeHidden();
      else await expect(panel.getByText("Sem sessão ativa",{exact:true})).toBeVisible();
      const h=await hero.boundingBox(), m=await page.getByRole("button",{name:"Gerenciar turma",exact:true}).boundingBox(), p=await panel.boundingBox();
      expect(m!.height).toBeGreaterThanOrEqual(44);
      await expect(hero.getByRole("button",{name:"Gerenciar turma"})).toHaveCount(0);
      await expect(page.getByRole("button",{name:"Gerenciar turma",exact:true})).toHaveCount(1);
      expect(await footer.evaluate(el=>el.parentElement!.lastElementChild===el)).toBe(true);
      const integrationElement=page.getByTestId("classroom-integration-workspace");
      await expect(integrationElement).toHaveAttribute("data-state","empty");
      const integration=await integrationElement.boundingBox();
      if(width < 1200) expect(m!.y).toBeGreaterThanOrEqual(integration!.y+integration!.height);
      else {
        expect(integration).toBeNull();
        expect(m!.y+m!.height).toBeLessThanOrEqual(h!.y+1);
      }
      expect(await page.getByRole("navigation",{name:"Navegação da turma"}).evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
      if(width<=640){
        expect(Math.abs(m!.width-h!.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(m!.x-h!.x)).toBeLessThanOrEqual(1);
        expect(p!.y-(h!.y+h!.height)).toBeLessThanOrEqual(24);
        const button=await panel.getByTestId("classroom-session-action").boundingBox();
        expect(Math.abs(p!.height-button!.height)).toBeLessThanOrEqual(1);
        expect(Math.abs(p!.width-button!.width)).toBeLessThanOrEqual(1);
        await expect(panel.getByTestId("classroom-session-action").locator("svg")).toBeVisible();
        expect(p!.height).toBeLessThanOrEqual(64);
        expect(integration!.height).toBeLessThanOrEqual(56);
      }
      const boxes=[];
      for(const item of [students,activities,ranking]){
        const box=await item.boundingBox(); boxes.push(box!);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        if(width<1200) expect(Math.abs(box!.width-h!.width)).toBeLessThanOrEqual(1);
        else expect(box!.width).toBeLessThan(h!.width);
        expect(await item.evaluate(el=>{const css=getComputedStyle(el);return css.borderTopWidth==="0px" && css.borderBottomWidth==="1px" && css.backgroundColor==="rgba(0, 0, 0, 0)";})).toBe(true);
      }
      if(width<1200) {
        for(let i=1;i<boxes.length;i++) expect(Math.abs(boxes[i].y-boxes[i-1].y-boxes[i-1].height)).toBeLessThanOrEqual(2);
      } else {
        expect(boxes[2].x).toBeGreaterThan(boxes[0].x+boxes[0].width);
        expect(Math.abs(boxes[2].y-boxes[0].y)).toBeLessThanOrEqual(2);
        expect(boxes[1].y).toBeGreaterThanOrEqual(boxes[0].y+boxes[0].height-1);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      if(width===390) await page.screenshot({path:testInfo.outputPath("home-fidelity-"+theme+".png"),fullPage:true});
    }
  }
  await page.setViewportSize({width:390,height:844});
  await manage.click();
  await expect(page).toHaveURL(/tela=gerenciar-turma/);
  await page.goBack();
  await students.click();
  await expect(page.locator("#classroom-settings-students")).toBeVisible();
});

test("Home compact mobile: active and inactive Arena, integrations states and management deep link", async ({page}) => {
  const classroom=await mockTeacher(page);
  const session={id:"22222222-2222-4222-8222-222222222222",classroomId:classroom.id,title:"Sessão QA",status:"ACTIVE",startedAt:new Date().toISOString(),endedAt:null};
  let active=true;
  let mode:"empty"|"linked"|"attention"="empty";
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms:[{...classroom,active}],students:[],enrollments:[],sessions:active?[session]:[],sessionParticipants:[],scoreEvents:[],activities:[]}}));
  await page.route("**/api/integrations/classrooms/*/summary",r=>r.fulfill({json:{classroomId:classroom.id,integrations:mode==="empty"?[]:[{provider:"MICROSOFT_TEAMS",connectionStatus:mode==="linked"?"ACTIVE":"EXPIRED",connectionName:"QA",linkedStudents:0,mappedActivities:0}]}}));
  await page.setViewportSize({width:390,height:844});
  for (const [state,label] of [["empty","Sem integração"],["linked","Microsoft Teams"],["attention","Integração requer atenção"]] as const){
    mode=state;
    await page.goto("/teach?tela=turma&turma="+classroom.id);
    const panel=page.getByTestId("classroom-session-panel");
    await expect(panel.getByRole("button",{name:"Retomar sessão"})).toBeVisible();
    await expect(panel.getByTestId("classroom-session-action").locator('[data-interface-symbol="resume"]')).toBeVisible();
    await expect(panel.getByText("SESSÃO EM ANDAMENTO",{exact:true})).toBeHidden();
    await expect(page.getByTestId("classroom-integration-workspace")).toHaveAccessibleName("Integrações: "+label);
  }
  mode="empty";
  await page.reload();
  await expect(page.getByTestId("classroom-integration-workspace")).toHaveAccessibleName("Integrações: Sem integração");
  await page.getByTestId("classroom-integration-workspace").click();
  await expect(page).toHaveURL(/tela=gerenciar-turma.*aba=integracoes/);
  const section=page.locator("#classroom-settings-integrations");
  await expect(section.getByRole("heading",{name:"Integrações"})).toBeVisible();
  await expect(section.getByRole("button",{name:"Vincular plataforma"})).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  await expect(page.getByTestId("classroom-integration-workspace")).toHaveAccessibleName("Integrações: Sem integração");
  await page.goForward();
  await expect(section.getByRole("button",{name:"Vincular plataforma"})).toBeVisible();
  await page.reload();
  await expect(section.getByRole("button",{name:"Vincular plataforma"})).toBeVisible();
  active=false;
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  await expect(page.getByTestId("classroom-session-action")).toBeDisabled();
  await expect(page.getByRole("button",{name:"Arena indisponível"})).toBeVisible();
  await expect(page.getByTestId("classroom-integration-workspace")).toHaveAccessibleName("Integrações: Sem integração");
});

test("Home integration request failure is not mistaken for an empty integration", async ({page,allowedBrowserErrors}) => {
  const classroom=await mockTeacher(page);
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  await page.route("**/api/integrations/classrooms/*/summary",r=>r.fulfill({status:503,body:"Unavailable"}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  await expect(page.getByTestId("classroom-integration-workspace")).toHaveAccessibleName("Integrações: Integração não verificada");
});

test("Management: index, isolated sections, long roster, draft and safe administrative actions", async ({page},testInfo) => {
  const classroom=await mockTeacher(page);
  const student={id:"s1",name:"Aluno de teste com nome completo bastante longo",nickname:"Nome de exibição",email:"emailmuitolongoqueprecisaquebrarsemtransbordar@example.test",active:true,createdAt:"2026-11-01T00:00:00Z"};
  const enrollment={id:"en1",classroomId:classroom.id,studentId:student.id,preferredName:"Nome de exibição longo para testar a largura",active:true,joinedAt:"2026-11-01T00:00:00Z"};
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms:[classroom],students:[student],enrollments:[enrollment],sessions:[],sessionParticipants:[],scoreEvents:[{id:"xp1",classroomId:classroom.id,studentId:student.id,points:15,category:"COLLABORATION",description:"Participação",createdAt:"2026-12-03T20:00:00Z"}],activities:[]}}));
  await page.route("**/api/session-events?*",r=>r.fulfill({json:[{id:"event1",sequenceNo:1,classroomId:classroom.id,sessionId:"session1",sessionTitle:"Sessão QA",actor:"TEACHER",eventType:"DRAW_RESOLVED",summary:"Sorteio encerrado: CONFIRMED",payload:{},occurredAt:"2026-12-03T20:01:00Z"}]}));
  const nav=page.getByRole("navigation",{name:"Seções das configurações da turma"});
  const back=page.getByRole("button",{name:"Voltar ao gerenciamento",exact:true});
  const sections=[["Alunos","students"],["Ingresso","entry"],["Histórico","history"],["Identificação","general"],["Aparência","appearance"],["Espaço de estudo","study"],["Integrações","integrations"],["Gerenciamento","status"]] as const;
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=gerenciar-turma&turma="+classroom.id);
  await expect(nav.getByRole("button")).toHaveCount(8);
  await expect(nav.getByRole("button").first()).toHaveAccessibleName("Alunos");
  for(const [label,id] of sections){
    await nav.getByRole("button",{name:label,exact:true}).click();
    await expect(page.locator("#classroom-settings-"+id)).toBeVisible();
    await expect(nav).toBeHidden();
    await expect(back).toBeVisible();
    await expect(page.locator(".management-heading h2")).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await back.click();
    await expect(nav).toBeVisible();
  }
  await page.screenshot({path:testInfo.outputPath("management-index.png"),fullPage:true});
  await nav.getByRole("button",{name:"Identificação",exact:true}).click();
  await page.getByRole("textbox",{name:"Nome da turma"}).fill("Rascunho");
  await back.click();
  await nav.getByRole("button",{name:"Aparência",exact:true}).click();
  await expect(page.getByRole("button",{name:"Salvar alterações"})).toBeEnabled();
  await back.click();
  await nav.getByRole("button",{name:"Identificação",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"Nome da turma"})).toHaveValue("Rascunho");
  await page.getByRole("textbox",{name:"Nome da turma"}).fill(classroom.name);
  await expect(page.getByRole("button",{name:"Salvar alterações"})).toBeDisabled();
  await back.click();
  await nav.getByRole("button",{name:"Alunos",exact:true}).click();
  for(const width of [320,390,768,1024,1280,1920]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const row=page.locator(".student-table-row-v3").first();
      await expect(row).toContainText(student.name);
      const geometry=await row.evaluate(el=>{const r=el.getBoundingClientRect();return {overflow:document.documentElement.scrollWidth-innerWidth,row:el.scrollWidth-el.clientWidth,right:r.right}});
      expect(geometry.overflow,width+" "+theme+" viewport").toBeLessThanOrEqual(1);
      expect(geometry.row,width+" "+theme+" row").toBeLessThanOrEqual(1);
      expect(geometry.right).toBeLessThanOrEqual(width+1);
      await page.getByRole("button",{name:"Mais ações para "+student.name}).click();
      const menu=page.getByRole("menu",{name:"Ações para "+student.name});
      await expect(menu).toBeVisible();
      const rect=await menu.boundingBox();
      expect(rect!.x).toBeGreaterThanOrEqual(0);
      expect(rect!.x+rect!.width).toBeLessThanOrEqual(width+1);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("button",{name:"Mais ações para "+student.name}).click();
  await page.getByRole("menuitem",{name:"Editar nome de exibição"}).click();
  await expect(page.getByRole("textbox",{name:"Nome de exibição de "+student.name})).toBeVisible();
  await page.keyboard.press("Escape");
  await page.screenshot({path:testInfo.outputPath("management-students.png"),fullPage:true});
  await back.click();
  await nav.getByRole("button",{name:"Histórico",exact:true}).click();
  await expect(page.getByText("Sorteio encerrado: Participação confirmada")).toBeVisible();
  await expect(page.getByText("Colaboração",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:/^XP /}).click();
  await expect(page.getByText("Sorteio encerrado: Participação confirmada")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Reverter lançamento de "+student.name})).toBeVisible();
  await back.click();
  await nav.getByRole("button",{name:"Gerenciamento",exact:true}).click();
  const archive=page.getByRole("button",{name:"Arquivar turma",exact:true});
  const del=page.getByRole("button",{name:"Excluir esta turma",exact:true});
  for(const control of [archive,del]){
    const measure=await control.evaluate(el=>{const parent=el.parentElement!,css=getComputedStyle(parent);return {width:el.getBoundingClientRect().width,available:parent.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)}});
    expect(Math.abs(measure.width-measure.available)).toBeLessThanOrEqual(2);
  }
  await archive.click();
  await expect(page.getByRole("button",{name:"Confirmar",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Cancelar",exact:true}).click();
  await del.click();
  const confirm=page.getByRole("button",{name:"Excluir definitivamente"});
  await expect(confirm).toBeDisabled();
  await page.getByRole("textbox",{name:"Nome completo da turma"}).fill(classroom.name);
  await expect(confirm).toBeEnabled();
  await page.getByRole("button",{name:"Cancelar",exact:true}).click();
  await expect(confirm).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath("management-admin.png"),fullPage:true});
  await page.reload();
  await expect(page.locator("#classroom-settings-danger")).toBeVisible();
  await page.setViewportSize({width:1440,height:900});
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("button",{name:"Gerenciamento"})).toHaveAttribute("aria-current","location");
  await nav.getByRole("button",{name:"Aparência",exact:true}).click();
  await expect(page.locator("#classroom-settings-appearance")).toBeVisible();
  await expect(page.locator("#classroom-settings-danger")).toBeVisible();
});


test("Management refinement: single headings, compact controls, optional roster fields and appearance feedback", async ({page},testInfo) => {
  const classroom=await mockTeacher(page);
  const student={id:"s2",name:"Aluno QA",nickname:"",email:null,active:true,createdAt:"2026-11-01T00:00:00Z"};
  const enrollment={id:"en2",classroomId:classroom.id,studentId:student.id,preferredName:"",active:true,joinedAt:"2026-11-01T00:00:00Z"};
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms:[classroom],students:[student],enrollments:[enrollment],sessions:[],sessionParticipants:[],scoreEvents:[],activities:[]}}));
  let reads=0;
  await page.route("**/api/session-events?*",r=>{reads++; return r.fulfill({json:[{id:"event1",sequenceNo:1,classroomId:classroom.id,sessionId:"session1",sessionTitle:"Sessão QA",actor:"TEACHER",eventType:"DRAW_RESOLVED",summary:"Sorteio encerrado: CONFIRMED",payload:{},occurredAt:"2026-12-03T20:01:00Z"}]});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=gerenciar-turma&turma="+classroom.id+"&aba=historico");
  await expect(page.getByRole("heading",{name:"Histórico",exact:true})).toHaveCount(1);
  await expect(page.getByRole("heading",{name:"Histórico de atividades e XP"})).toHaveCount(0);
  const region=page.getByRole("region",{name:"Histórico da turma"});
  const search=region.getByRole("searchbox",{name:"Buscar no histórico"});
  const refresh=region.getByRole("button",{name:"Atualizar eventos"});
  await expect(refresh).toBeEnabled();
  const before=reads;
  await refresh.click();
  await expect.poll(()=>reads).toBeGreaterThan(before);
  await expect(region.getByText("Sorteio encerrado: Participação confirmada")).toBeVisible();
  const searchBox=await search.boundingBox(), refreshBox=await refresh.boundingBox();
  expect(Math.abs(searchBox!.y-refreshBox!.y)).toBeLessThanOrEqual(2);
  expect(refreshBox!.width).toBeGreaterThanOrEqual(44);
  await search.fill("inexistente");
  await expect(region.getByText("Nenhum evento corresponde à busca.")).toBeVisible();
  await search.clear();
  await page.screenshot({path:testInfo.outputPath("history-refined.png"),fullPage:true});
  await page.goto("/teach?tela=gerenciar-turma&turma="+classroom.id+"&aba=alunos");
  await expect(page.getByRole("heading",{name:"Alunos",exact:true})).toHaveCount(1);
  await expect(page.getByRole("heading",{name:"Alunos da turma",exact:true})).toHaveCount(0);
  await expect(page.getByText("1 matrícula",{exact:true})).toBeVisible();
  const row=page.locator(".student-table-row-v3");
  await expect(row.locator(".student-class-name-cell")).toBeHidden();
  await expect(row.getByText("Ativo",{exact:true})).toBeVisible();
  await expect(row.getByText("0 XP",{exact:true})).toBeVisible();
  await row.getByRole("button",{name:"Mais ações para Aluno QA"}).click();
  await page.getByRole("menuitem",{name:"Editar nome de exibição"}).click();
  await expect(row.getByRole("textbox",{name:"Nome de exibição de Aluno QA"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row.locator(".student-class-name-cell")).toBeHidden();
  await page.screenshot({path:testInfo.outputPath("students-refined.png"),fullPage:true});
  await page.goto("/teach?tela=gerenciar-turma&turma="+classroom.id+"&aba=aparencia");
  const symbols=page.getByRole("radiogroup",{name:"Ícone da turma"});
  const colors=page.getByRole("radiogroup",{name:"Cor da turma"});
  const preview=page.locator(".classroom-settings-preview");
  await expect(symbols.getByRole("radio")).toHaveCount(16);
  await expect(colors.getByRole("radio")).toHaveCount(8);
  const save=page.getByRole("button",{name:"Salvar alterações"});
  await expect(save).toBeDisabled();
  await symbols.getByRole("radio",{name:"Segurança",exact:true}).focus();
  await page.keyboard.press("ArrowRight");
  await expect(symbols.getByRole("radio",{name:"Gastronomia",exact:true})).toBeChecked();
  await expect(save).toBeEnabled();
  await symbols.getByRole("radio",{name:"Segurança",exact:true}).click();
  await colors.getByRole("radio",{name:"Azul",exact:true}).click();
  await expect(colors.getByRole("radio",{name:"Azul",exact:true})).toBeChecked();
  await expect(save).toBeEnabled();
  await colors.getByRole("radio",{name:"Turquesa",exact:true}).click();
  await expect(save).toBeDisabled();
  for(const width of [320,390,430,768,1024,1440,1920]) {
    await page.setViewportSize({width,height:900});
    await expect(page.locator(".classroom-management-page")).toHaveAttribute("data-management-layout",width>=1200?"wide":"compact");
    await expect(symbols).toBeVisible();
    for(const theme of ["light","dark"]) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const geometry=await symbols.evaluate(el=>{const items=[...el.querySelectorAll("button")].map(b=>{const r=b.getBoundingClientRect();return {w:r.width,h:r.height,y:r.y,overflow:b.scrollWidth-b.clientWidth};});return {overflow:document.documentElement.scrollWidth-innerWidth,cols:items.filter(i=>Math.abs(i.y-items[0].y)<1).length,items};});
      expect(geometry.overflow,width+" "+theme).toBeLessThanOrEqual(1);
      expect(geometry.cols).toBe(width<360?3:width<1200?4:8);
      expect(geometry.items.every(b=>b.w>=44 && b.h>=44 && b.overflow<=1)).toBe(true);
      const a=await preview.boundingBox(), b=await colors.boundingBox();
      expect(a!.y+a!.height).toBeLessThanOrEqual(b!.y+1);
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:testInfo.outputPath("appearance-refined.png"),fullPage:true});
});

test("Compact filters: students and classrooms, independent ordering and keyboard navigation", async ({page}) => {
  const classroom = await mockTeacher(page);
  const other = {...classroom,id:"22222222-2222-4222-8222-222222222222",name:"A turma arquivada",active:false};
  const student={id:"s1",name:"Aluno Ativo",email:null,active:true};
  const inactive={id:"s2",name:"Aluno Inativo",email:null,active:true};
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms:[classroom,other],students:[student,inactive],enrollments:[{id:"e1",studentId:"s1",classroomId:classroom.id,active:true},{id:"e2",studentId:"s2",classroomId:classroom.id,active:false}],sessions:[],activities:[],scoreEvents:[],sessionParticipants:[]}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=gerenciar-turma&turma="+classroom.id+"&aba=alunos");
  const filter=page.getByRole("button",{name:"Filtrar participantes por situação"});
  await expect(filter).toBeVisible();
  await expect(page.locator(".student-table-row-v3")).toHaveCount(2);
  await filter.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitemradio",{name:"Todos (2)"})).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(filter).toBeFocused();
  await expect(filter).toHaveAttribute("data-filter-active","true");
  await expect(page.locator(".student-table-row-v3")).toHaveCount(1);
  await expect(page.locator(".student-table-row-v3")).toContainText("Aluno Inativo");
  await filter.click();
  await expect(page.getByRole("menuitemradio",{name:"Inativos (1)"})).toHaveAttribute("aria-checked","true");
  await page.keyboard.press("Escape");
  await expect(filter).toBeFocused();
  await filter.click();
  await page.getByRole("menuitemradio",{name:"Todos (2)"}).click();
  await expect(filter).toHaveAttribute("data-filter-active","false");
  await expect(page.locator(".student-table-row-v3")).toHaveCount(2);
  await page.getByRole("button",{name:"Turmas",exact:true}).click();
  const classes=page.getByRole("button",{name:"Filtrar turmas"});
  const sort=page.getByRole("button",{name:"Ordenar cards das turmas"});
  await expect(classes).toBeVisible();
  await expect(sort).toBeVisible();
  await classes.click();
  await page.getByRole("menuitemradio",{name:"Inativas (1)"}).click();
  await expect(page.getByTestId("classroom-overview-card")).toHaveCount(1);
  await expect(page.getByTestId("classroom-overview-card")).toContainText(other.name);
  await sort.click();
  await page.getByRole("menuitemradio",{name:"Nome A–Z"}).click();
  await expect(classes).toHaveAttribute("data-filter-active","true");
  await expect(sort).toHaveAttribute("data-filter-active","true");
  await page.getByRole("button",{name:"Limpar filtros"}).click();
  await expect(classes).toHaveAttribute("data-filter-active","false");
  await expect(page.getByTestId("classroom-overview-card")).toHaveCount(2);
  await expect(page.getByTestId("classroom-overview-card").first()).toContainText(other.name);
  for(const width of [320,390,430,768,1440]) {
    await page.setViewportSize({width,height:844});
    for(const theme of ["light","dark"]) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const boxes=await Promise.all([page.locator(".overview-search").boundingBox(),classes.boundingBox(),sort.boundingBox()]);
      expect(Math.abs(boxes[0]!.y-boxes[1]!.y)).toBeLessThanOrEqual(2);
      expect(Math.abs(boxes[0]!.y-boxes[2]!.y)).toBeLessThanOrEqual(2);
      expect(boxes[1]!.width).toBeGreaterThanOrEqual(44);
      expect(boxes[2]!.width).toBeGreaterThanOrEqual(44);
      await classes.click();
      const menu=page.getByRole("menu",{name:"Filtrar turmas"});
      const box=await menu.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x+box!.width).toBeLessThanOrEqual(width+1);
      await sort.click();
      await expect(menu).toHaveCount(0);
      await expect(page.getByRole("menu",{name:"Ordenar cards das turmas"})).toBeVisible();
      await page.keyboard.press("Escape");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  }
});

test("Teach catalogs: compact actions, grouped metrics and consistent status filters", async ({page}, testInfo) => {
  const classroom = await mockTeacher(page);
  const stamp = "2026-12-03T00:00:00Z";
  const journey = {id:"j1",classroomId:classroom.id,title:"Git e GitHub",description:"Controle de versões",status:"PUBLISHED",stages:[],createdAt:stamp,updatedAt:stamp,copyProtected:false,offlineAllowed:true,releasedChapterCount:null};
  const activity = {id:"a1",classroomId:classroom.id,title:"Revisão Git",topic:"Versionamento",points:10,onTimeBonus:5,questions:[],createdAt:stamp};
  await page.route("**/api/journeys?**",route=>route.fulfill({json:[journey,{...journey,id:"j2",title:"SQL",status:"DRAFT"}]}));
  await page.route("**/api/dashboard/bootstrap",route=>route.fulfill({json:{classrooms:[classroom],students:[],enrollments:[],sessions:[],sessionParticipants:[],scoreEvents:[],activities:[activity]}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=atividades");
  const nav=page.getByRole("navigation",{name:"Navegação da turma"});
  const header=page.locator(".teach-catalog-header");
  const metrics=page.locator(".teach-metric-group");
  const importer=page.getByRole("button",{name:"Importar",exact:true});
  const copy=page.getByRole("button",{name:"Copiar de outra turma"});
  const create=page.getByRole("button",{name:"+ Nova atividade",exact:true});
  await expect(metrics.locator("dd")).toHaveCount(3);
  await expect(metrics.locator("dd").first()).toHaveText("1");
  await expect(header).toContainText(classroom.name);
  await importer.focus();
  await page.keyboard.press("Enter");
  const file=page.getByRole("menuitem",{name:/Importar arquivo/});
  await expect(file).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem",{name:/Colar JSON/})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(importer).toBeFocused();
  await importer.click();
  await page.getByRole("menuitem",{name:/Colar JSON/}).click();
  await expect(page.getByRole("dialog",{name:"Colar JSON da atividade"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog",{name:"Colar JSON da atividade"})).toHaveCount(0);
  await copy.click();
  await expect(page.getByRole("dialog",{name:"Importar atividade de outra turma"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog",{name:"Importar atividade de outra turma"})).toHaveCount(0);
  const kind=page.getByRole("button",{name:"Tipo de atividade"});
  await kind.click();
  await page.getByRole("menuitemradio",{name:"Externas"}).click();
  await expect(page.getByText("Nenhuma atividade corresponde à busca ou ao filtro selecionado.")).toBeVisible();
  await page.getByRole("button",{name:"Limpar filtros"}).click();
  await expect(kind).toHaveAttribute("data-filter-active","false");
  for(const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const geometry=await metrics.evaluate(el=>({height:el.getBoundingClientRect().height,rows:[...el.children].map(c=>c.getBoundingClientRect().y),overflow:document.documentElement.scrollWidth-innerWidth}));
      expect(geometry.height).toBeLessThan(110);
      expect(new Set(geometry.rows).size).toBe(1);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      const [n,h,c,i,p]=await Promise.all([nav.boundingBox(),header.boundingBox(),create.boundingBox(),importer.boundingBox(),copy.boundingBox()]);
      expect(h!.y-(n!.y+n!.height)).toBeGreaterThanOrEqual(18);
      expect(h!.y-(n!.y+n!.height)).toBeLessThanOrEqual(33);
      expect(Math.min(...[c,i,p].map(b=>Math.round(b!.height))), `${width} ${theme} action heights`).toBeGreaterThanOrEqual(44);
      if(width<=640){expect(c!.width).toBeGreaterThan(i!.width);expect(Math.abs(i!.y-p!.y)).toBeLessThanOrEqual(1);}
      await importer.click();
      const menu=page.getByRole("menu");
      const m=await menu.boundingBox();
      expect(m!.x).toBeGreaterThanOrEqual(-1);
      expect(m!.x+m!.width).toBeLessThanOrEqual(width+1);
      expect(await file.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
      await page.keyboard.press("Escape");
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:testInfo.outputPath("activities-compact.png"),fullPage:true});
  await nav.getByRole("tab",{name:/Jornadas/}).click();
  const catalog=page.getByRole("complementary",{name:"Jornadas da turma"});
  const status=catalog.getByRole("button",{name:"Situação da jornada"});
  const search=catalog.getByRole("searchbox",{name:"Buscar jornadas"});
  await expect(catalog.getByRole("button",{name:/Git e GitHub/})).toBeVisible();
  await status.focus();
  await page.keyboard.press("ArrowDown");
  await expect(catalog.getByRole("menuitemradio",{name:"Todos"})).toBeFocused();
  await catalog.getByRole("menuitemradio",{name:"Rascunhos"}).click();
  await expect(status).toHaveAttribute("data-filter-active","true");
  await expect(catalog.getByRole("button",{name:/Git e GitHub/})).toHaveCount(0);
  await expect(catalog.getByRole("button",{name:/SQL/})).toBeVisible();
  await catalog.getByRole("button",{name:"Limpar filtros"}).click();
  await search.fill("controle");
  await expect(catalog.getByRole("button",{name:/Git e GitHub/})).toBeVisible();
  await search.fill("inexistente");
  await expect(catalog.getByText("Nenhuma jornada corresponde aos filtros.")).toBeVisible();
  await catalog.getByRole("button",{name:"Limpar filtros"}).click();
  for(const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const [n,h,s,f]=await Promise.all([nav.boundingBox(),header.boundingBox(),search.boundingBox(),status.boundingBox()]);
      expect(h!.y-(n!.y+n!.height)).toBeGreaterThanOrEqual(18);
      expect(h!.y-(n!.y+n!.height)).toBeLessThanOrEqual(33);
      expect(s!.width).toBeGreaterThan(f!.width);
      expect(s!.height).toBeGreaterThanOrEqual(44);
      expect(f!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      await status.click();
      const menu=catalog.getByRole("menu");
      const m=await menu.boundingBox();
      expect(m!.x).toBeGreaterThanOrEqual(-1);
      expect(m!.x+m!.width).toBeLessThanOrEqual(width+1);
      await page.keyboard.press("Escape");
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:testInfo.outputPath("journeys-compact.png"),fullPage:true});
});

test("Visual hierarchy: neutral Signature, compound library filters and dedicated journey editing", async ({page}) => {
  const classroom = await mockTeacher(page);
  const stamp="2026-12-03T00:00:00Z";
  const colors=["emerald","teal","blue","indigo","violet","amber","orange","rose"];
  const classrooms=colors.map((themeColor,i)=>({...classroom,id:i===0?classroom.id:"class-"+i,name:i===0?classroom.name:"Turma "+themeColor,themeColor}));
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms,students:[],enrollments:[],sessions:[],sessionParticipants:[],scoreEvents:[],activities:[]}}));
  const journey={id:"j1",classroomId:classroom.id,title:"Git e GitHub",description:"Versionamento",status:"DRAFT",stages:[],createdAt:stamp,updatedAt:stamp,copyProtected:false,offlineAllowed:true,releasedChapterCount:null};
  await page.route("**/api/journeys?**",r=>r.fulfill({json:[journey,{...journey,id:"j2",title:"SQL"}]}));
  const resource={id:"r1",title:"Git",summary:"Versionamento",subject:"Tecnologia",tags:["Git"],language:"pt-BR",sourceType:"MANUAL",format:"MARKDOWN",revision:1,updatedAt:stamp,createdAt:stamp,body:"# Git"};
  let lastParams = "";
  await page.route("**/api/library/resources/facets",r=>r.fulfill({json:{subjects:["Tecnologia"],tags:["Git"],languages:["pt-BR"]}}));
  await page.route(/\/api\/library\/resources(?:\?|$)/,r=>{const u=new URL(r.request().url());lastParams=u.search;return r.fulfill({json:u.searchParams.has("archived")?[]:[resource]});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach");
  const cards=page.getByTestId("classroom-overview-card");
  await expect(cards).toHaveCount(8);
  await expect(cards.locator('svg[data-interface-symbol="access-caret"]')).toHaveCount(8);
  await expect(cards.getByText("Sem sessão ativa",{exact:true})).toHaveCount(8);
  for(const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const visual=await cards.evaluateAll(els=>els.map(el=>({bg:getComputedStyle(el).backgroundColor,accent:getComputedStyle(el).borderTopColor,arrow:el.querySelector(".overview-class-card-arrow")!.getBoundingClientRect().width,cornerRight:el.getBoundingClientRect().right-el.querySelector(".overview-class-card-cta")!.getBoundingClientRect().right,cornerBottom:el.getBoundingClientRect().bottom-el.querySelector(".overview-class-card-cta")!.getBoundingClientRect().bottom,overflow:el.scrollWidth-el.clientWidth})));
      expect(new Set(visual.map(v=>v.bg)).size).toBe(1);
      expect(new Set(visual.map(v=>v.accent)).size).toBe(8);
      expect(visual.every(v=>v.arrow>=86&&v.arrow<=90&&Math.abs(v.cornerRight)<=2&&Math.abs(v.cornerBottom)<=2&&v.overflow<=1)).toBe(true);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Biblioteca"}).click();
  await expect(page.getByRole("heading",{name:"Biblioteca",exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:/Git.*Versionamento/})).toBeVisible();
  const filter=page.getByRole("button",{name:/^Filtrar materiais/});
  const sort=page.getByRole("button",{name:"Ordenar materiais"});
  const search=page.getByRole("searchbox",{name:"Buscar materiais"});
  await expect(page.getByLabel("Assunto",{exact:true})).toHaveCount(0);
  await filter.click();
  const dialog=page.getByRole("dialog",{name:"Filtrar materiais"});
  await dialog.getByLabel("Assunto").selectOption("Tecnologia");
  await dialog.getByLabel("Tag").selectOption("Git");
  await dialog.getByLabel("Idioma").selectOption("pt-BR");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(filter).toBeFocused();
  await expect(filter).toHaveAttribute("data-filter-active","false");
  await filter.click();
  await dialog.getByLabel("Assunto").selectOption("Tecnologia");
  await dialog.getByLabel("Tag").selectOption("Git");
  await dialog.getByLabel("Idioma").selectOption("pt-BR");
  await dialog.getByRole("button",{name:"Aplicar filtros"}).click();
  await expect.poll(()=>lastParams).toContain("subject=Tecnologia");
  expect(lastParams).toContain("tag=Git");
  expect(lastParams).toContain("language=pt-BR");
  await sort.click();
  await page.getByRole("menuitemradio",{name:"Título A–Z"}).click();
  await expect.poll(()=>lastParams).toContain("sort=TITLE_ASC");
  await page.getByRole("button",{name:"Limpar filtros"}).click();
  await expect.poll(()=>lastParams).toBe("?sort=TITLE_ASC");
  await expect(sort).toHaveAttribute("data-filter-active","true");
  await filter.click();
  await dialog.getByLabel("Situação").selectOption("archived");
  await dialog.getByRole("button",{name:"Aplicar filtros"}).click();
  await expect(page.getByText("Nenhum material arquivado.",{exact:true})).toBeVisible();
  await expect(page.getByText("Nenhum material corresponde aos filtros.",{exact:true})).toHaveCount(0);
  for(const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:900});
    const [s,f,o]=await Promise.all([search.boundingBox(),filter.boundingBox(),sort.boundingBox()]);
    expect(Math.abs(s!.y-f!.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(s!.y-o!.y)).toBeLessThanOrEqual(2);
    expect(f!.width).toBeGreaterThanOrEqual(44);
    expect(o!.width).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Turmas"}).click();
  await page.getByRole("button",{name:"Abrir turma "+classroom.name}).click();
  await page.getByRole("navigation",{name:"Navegação da turma"}).getByRole("tab",{name:/Jornadas/}).click();
  const catalog=page.getByRole("complementary",{name:"Jornadas da turma"});
  const editor=page.getByRole("region",{name:"Editor de jornada"});
  await expect(catalog.getByRole("button",{name:/Git e GitHub/})).toBeVisible();
  await expect(editor).toBeHidden();
  const journeySearch=catalog.getByRole("searchbox",{name:"Buscar jornadas"});
  await journeySearch.fill("Git");
  await catalog.getByRole("button",{name:/Git e GitHub/}).click();
  await expect(editor).toBeVisible();
  await expect(catalog).toBeHidden();
  const title=editor.getByLabel("Título",{exact:true});
  await title.fill("Git alterado");
  const back=editor.getByRole("button",{name:"Voltar às jornadas"});
  page.once("dialog",d=>d.dismiss());
  await back.click();
  await expect(title).toHaveValue("Git alterado");
  page.once("dialog",d=>d.accept());
  await back.click();
  await expect(catalog).toBeVisible();
  await expect(journeySearch).toHaveValue("Git");
  await expect(catalog.getByRole("button",{name:/Git e GitHub/})).toBeFocused();
  await expect(editor).toBeHidden();
  await page.setViewportSize({width:1440,height:900});
  await expect(editor).toBeVisible();
  await catalog.getByRole("button",{name:/Git e GitHub/}).click();
  await expect(editor.getByLabel("Título",{exact:true})).toHaveValue("Git e GitHub");
  await expect(catalog).toBeVisible();
});

test("Activities empty state preserves internal padding on narrow screens", async ({ page }) => {
  const classroom = await mockTeacher(page);
  await page.goto("/teach?tela=turma&turma=" + classroom.id + "&aba=atividades");
  const empty = page.locator(".teach-activities-workspace > .panel > .empty-state");
  await expect(empty.getByRole("heading", { name: "Nenhuma atividade nesta turma" })).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
      const geometry = await empty.evaluate(el => {
        const r = el.getBoundingClientRect();
        const children = [...el.querySelectorAll("h2,p,button")].map(c => c.getBoundingClientRect());
        return { padding: parseFloat(getComputedStyle(el).paddingLeft), inset: Math.min(...children.map(c => Math.min(c.left-r.left, r.right-c.right))), overflow: document.documentElement.scrollWidth-innerWidth };
      });
      expect(geometry.padding).toBeGreaterThanOrEqual(16);
      expect(geometry.inset).toBeGreaterThanOrEqual(16);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
    }
  }
  await empty.getByRole("button", { name: "Criar atividade" }).click();
  await expect(page.getByRole("region", { name: "Criação de atividade" })).toBeVisible();
});

test("Gesture pilot: compact Arena header, standalone internal history and native browser fallback", async ({ page }) => {
  const classroom = await mockLiveGestureSession(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const home = page.getByTestId("classroom-home-hero");
  const header = page.locator(".arena-nav-mobile-title button");
  const nav = page.getByRole("navigation",{name:"Navegação da turma"});
  const trigger = page.getByRole("button",{name:"Dinâmicas da Arena"});
  await expect(home).toBeVisible();
  async function swipe(selector: string, dx: number, dy = 0, options: {cancel?: boolean; edge?: boolean; mouse?: boolean} = {}) {
    await page.locator(selector).evaluate((el, args) => {
      const r = el.getBoundingClientRect();
      const x = args.options.edge ? 10 : Math.round(r.left + r.width / 2);
      const y = Math.round(r.top + r.height / 2);
      const make = (type: string, cx: number, cy: number) => new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:42,pointerType:args.options.mouse?"mouse":"touch",isPrimary:true,clientX:cx,clientY:cy});
      el.dispatchEvent(make("pointerdown",x,y));
      el.dispatchEvent(make("pointermove",x+args.dx,y+args.dy));
      el.dispatchEvent(make(args.options.cancel?"pointercancel":"pointerup",x+args.dx,y+args.dy));
    }, { dx, dy, options });
  }
  await expect(page.locator("html")).toHaveAttribute("data-teach-gestures","true");
  await nav.getByRole("button",{name:/Arena/}).click();
  await expect(trigger).toBeVisible();
  await expect(header).toHaveAttribute("data-teach-gesture-surface","arena");
  await expect(header).toHaveText(classroom.name);
  await expect(header.locator("svg")).toHaveCount(0);
  const startLength = await page.evaluate(() => history.length);
  await swipe(".arena-nav-mobile-title button",100,0,{cancel:true});
  await expect(trigger).toBeVisible();
  await swipe(".arena-nav-mobile-title button",90,100);
  await expect(trigger).toBeVisible();
  await swipe(".arena-nav-mobile-title button",100,0,{edge:true});
  await expect(trigger).toBeVisible();
  await swipe(".arena-nav-mobile-title button",100,0,{mouse:true});
  await expect(trigger).toBeVisible();
  await swipe(".arena-nav-mobile-title button",100);
  await expect(home).toBeVisible();
  await expect(page).toHaveURL(/tela=turma/);
  await swipe('[data-testid="classroom-home-hero"]',-100);
  await expect(trigger).toBeVisible();
  await expect(header).toHaveAttribute("data-teach-gesture-surface","arena");
  expect(await page.evaluate(() => history.length)).toBe(startLength);
  // A browser Back/Forward traversal uses the same actual history.
  await page.goBack();
  await expect(home).toBeVisible();
  await page.goForward();
  await expect(trigger).toBeVisible();
  await expect(header).toHaveAttribute("data-teach-gesture-surface","arena");
  await trigger.click();
  const sheet = page.getByRole("dialog",{name:"Menu da Arena"});
  await expect(sheet).toBeVisible();
  await expect(header).not.toHaveAttribute("data-teach-gesture-surface","arena");
  await sheet.getByRole("button",{name:"Enquete",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Enquete",exact:true})).toBeVisible();
  await expect(header).not.toHaveAttribute("data-teach-gesture-surface","arena");
  await trigger.click();
  await expect(sheet.getByRole("button",{name:"Voltar para a turma",exact:true})).toHaveCount(0);
  await sheet.getByRole("button",{name:"Fechar menu da Arena"}).click();
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await header.click();
  await expect(home).toBeVisible();
  // Deep link has no known predecessor; gesture cannot exit the app. Visible fallback works.
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  await expect(header).toHaveAttribute("data-teach-gesture-surface","arena");
  await swipe(".arena-nav-mobile-title button",100);
  await expect(trigger).toBeVisible();
  await header.click();
  await expect(home).toBeVisible();
  // Browser mode: no custom recognizer. The native history remains functional.
  await page.evaluate(() => { Object.defineProperty(navigator,"standalone",{configurable:true,value:false}); });
  await page.setViewportSize({width:800,height:844});
  // Wait for the media-query transition before resizing again; WebKit coalesces rapid resizes.
  await expect(page.locator("html")).not.toHaveAttribute("data-teach-gestures","true");
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator("html")).not.toHaveAttribute("data-teach-gestures","true");
  await nav.getByRole("button",{name:/Arena/}).click();
  await expect(header).toHaveAttribute("data-teach-gesture-surface","arena");
  await swipe(".arena-nav-mobile-title button",100);
  await expect(trigger).toBeVisible();
  await page.goBack();
  await expect(home).toBeVisible();
});

test("I4.R5d: saved activity publication is explicit, versioned and feature-gated", async ({page}) => {
  const classroom=await mockTeacher(page);
  const id="44444444-4444-4444-8444-444444444444";
  const activity={id,classroomId:classroom.id,title:"Prática de Python",topic:null,points:10,onTimeBonus:0,resource:{kind:"INTERNAL"},questions:[],createdAt:"2026-12-03T12:00:00Z",updatedAt:"2026-12-03T12:00:00Z",timeLimitMinutes:null};
  let enabled=false, writes=0, reads=0;
  const draft={state:"DRAFT",publishedAt:null,opensAt:null,closesAt:null,revokedAt:null,version:null,canPublish:true,serverNow:"2026-12-03T12:00:00Z"};
  let availability:Record<string,unknown>={...draft};
  await page.route("**/api/teacher/capabilities",route=>route.fulfill({json:{classroomHub:false,librarySharing:false,interactive:false,asyncActivities:enabled}}));
  await page.route("**/api/dashboard/bootstrap",route=>route.fulfill({json:{classrooms:[classroom],students:[],enrollments:[],sessions:[],sessionParticipants:[],scoreEvents:[],activities:[activity]}}));
  await page.route("**/api/activities/"+id,route=>route.fulfill({json:activity}));
  await page.route("**/api/auth/csrf",route=>route.fulfill({json:{token:"test-csrf"}}));
  await page.route("**/api/activities/"+id+"/availability",route=>{reads++;return route.fulfill({json:availability});});
  await page.route("**/api/activities/"+id+"/availability/publish",route=>{
    writes++;
    expect(route.request().method()).toBe("POST");
    const body=route.request().postDataJSON();
    expect(body.opensAt).toBeNull();
    expect(body.closesAt).toMatch(/Z$/);
    availability={...draft,state:"AVAILABLE",publishedAt:"2026-12-03T12:00:00Z",closesAt:body.closesAt,version:0,canPublish:false};
    return route.fulfill({json:availability});
  });
  await page.route("**/api/activities/"+id+"/availability/revoke",route=>{
    writes++;
    expect(route.request().postDataJSON()).toEqual({version:0});
    availability={...availability,state:"REVOKED",revokedAt:"2026-12-03T12:30:00Z",version:1};
    return route.fulfill({json:availability});
  });
  async function openReview(){
    await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=atividades");
    await page.getByRole("button",{name:"Abrir / editar",exact:true}).click();
    await page.getByRole("navigation",{name:"Etapas do cadastro"}).getByRole("button",{name:/Conferir e salvar/}).click();
  }
  await openReview();
  await expect(page.getByText("Disponibilização assíncrona",{exact:true})).toHaveCount(0);
  expect(reads).toBe(0);
  enabled=true;
  await openReview();
  const panel=page.getByRole("group",{name:"Disponibilização assíncrona"});
  await expect(panel.getByText("Não publicada",{exact:true})).toBeVisible();
  expect(writes).toBe(0);
  await panel.getByLabel("Encerramento (opcional)").fill("2099-12-10T18:00");
  await expect(panel.getByRole("button",{name:"Publicar janela"})).toBeEnabled();
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  page.once("dialog",d=>d.dismiss());
  await panel.getByRole("button",{name:"Publicar janela"}).click();
  expect(writes).toBe(0);
  page.once("dialog",d=>d.accept());
  await panel.getByRole("button",{name:"Publicar janela"}).click();
  await expect(panel.getByText("Janela aberta",{exact:true})).toBeVisible();
  page.once("dialog",d=>d.accept());
  await panel.getByRole("button",{name:"Retirar janela"}).click();
  await expect(panel.getByText("Retirada",{exact:true})).toBeVisible();
  await expect(panel.getByRole("button",{name:"Publicar janela"})).toHaveCount(0);
  expect(writes).toBe(2);
});

test("I5.2b: Teams reuses formation, persists identity, and keeps late participants assignable", async ({page}) => {
  const classroom = await mockLiveGestureSession(page);
  const id = "22222222-2222-4222-8222-222222222222";
  const students = Array.from({length:5},(_,i)=>({id:"student-"+(i+1),name:"Aluno "+(i+1),nickname:null,registration:"QA"+i,active:true}));
  const participants = students.map((s,i)=>({id:"participant-"+i,studentId:s.id,sessionId:id,name:s.name,displayName:s.name,present:true,connected:true}));
  const session = {id,classroomId:classroom.id,title:"Sessão Teams",status:"ACTIVE",startedAt:new Date().toISOString(),endedAt:null};
  await page.route("**/api/teacher/capabilities",route=>route.fulfill({json:{sessionTeams:true}}));
  await page.route("**/api/dashboard/bootstrap",route=>route.fulfill({json:{classrooms:[classroom],students,enrollments:students.map(s=>({id:"e"+s.id,classroomId:classroom.id,studentId:s.id,active:true})),sessions:[session],sessionParticipants:participants,scoreEvents:[],activities:[]}}));
  await page.route("**/api/sessions/"+id+"/participants",route=>route.fulfill({json:participants}));
  await page.route("**/api/auth/csrf",route=>route.fulfill({json:{token:"qa-csrf"}}));
  let groups:string[][] = [["student-1","student-2"],["student-3","student-4"]];
  const teamData=()=>groups.map((studentIds,i)=>({id:"team-"+i,name:i===0?"Cometas":"Equipe 2",colorKey:i===0?"petroleo":"ouro",shapeKey:i===0?"circulo":"quadrado",position:i,studentIds}));
  let teams=teamData(), patches=0, saves=0;
  const runtime=()=>({sessionId:id,drawCounts:{},answeredQuestionIds:[],groups,groupSize:Math.max(...groups.map(g=>g.length)),selectorPresentation:"GRID_SPOTLIGHT"});
  await page.route("**/api/sessions/"+id+"/mechanics",route=>route.fulfill({json:runtime()}));
  await page.route("**/api/sessions/"+id+"/teams",route=>route.fulfill({json:teams}));
  await page.route("**/api/sessions/"+id+"/teams/*",route=>{
    patches++;
    expect(route.request().method()).toBe("PATCH");
    const input=route.request().postDataJSON();
    expect(input).toEqual({name:"Orion",colorKey:"violeta",shapeKey:"estrela"});
    teams=teams.map((t,i)=>i===0?{...t,...input}:t);
    return route.fulfill({json:teams[0]});
  });
  await page.route("**/api/sessions/"+id+"/mechanics/groups",route=>{
    saves++;
    expect(route.request().method()).toBe("PUT");
    groups=route.request().postDataJSON().groups;
    expect(groups).toEqual([["student-1","student-2","student-5"],["student-3","student-4"]]);
    teams=teams.map((t,i)=>({...t,studentIds:groups[i]}));
    return route.fulfill({json:{groups,runtime:runtime()}});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
  await page.getByRole("button",{name:"Equipes",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Equipes",exact:true});
  await expect(dialog.getByText("Cometas",{exact:true})).toBeVisible();
  for(const scheme of ["light","dark"] as const){
    await page.emulateMedia({colorScheme:scheme});
    await expect(page.locator('html')).toHaveAttribute('data-theme',scheme);
    await auditTeamSurface(page,'[role="dialog"]');
  }
  await dialog.getByRole("button",{name:"Editar identidade de Cometas"}).click();
  await dialog.getByLabel("Nome",{exact:true}).fill("Orion");
  await dialog.getByRole("combobox",{name:"Cor",exact:true}).selectOption("violeta");
  await dialog.getByRole("combobox",{name:"Forma",exact:true}).selectOption("estrela");
  await dialog.getByRole("button",{name:"Salvar identidade"}).click();
  await expect(dialog.getByRole("button",{name:"Editar identidade de Orion"})).toBeVisible();
  expect(patches).toBe(1);
  await dialog.getByLabel("Atribuir Aluno 5").selectOption("0");
  await expect(dialog.getByText("Salve a composição antes de editar as identidades.")).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Editar identidade de Orion"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"Salvar composição"}).click();
  await expect(dialog.getByRole("button",{name:"Editar identidade de Orion"})).toBeVisible();
  expect(saves).toBe(1);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("I5.2b: disabled capability retains legacy groups without team API", async ({page}) => {
  const classroom=await mockLiveGestureSession(page);
  let reads=0;
  await page.route("**/api/sessions/*/teams",route=>{reads++;return route.fulfill({status:404});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
  await page.getByRole("button",{name:"Organizar turma",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Organizar turma"})).toBeVisible();
  expect(reads).toBe(0);
});

test("I5.3: scoped accessibility audit waits for its surface, not unrelated motion", async ({page}) => {
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.setContent(`<!doctype html><html lang="pt-BR"><head><title>Auditoria de placar</title><style>
    body {background:#fff;color:#000}
    @keyframes outside {from {transform:translateX(0)} to {transform:translateX(12px)}}
    #outside {animation:outside 60s linear;position:absolute;top:100px}
  </style></head><body><div id="outside" aria-hidden="true">Movimento independente</div>
  <main id="container"><section id="ranking" aria-label="Placar"><h2>Equipes</h2><p>Cometas: 25 pontos</p></section></main></body></html>`);
  await expect(page.locator("#outside")).toBeVisible();
  await page.evaluate(() => {
    // Start on demand; never assume a short CSS animation is still running
    // after the test runner has returned from setContent.
    document.querySelector("#container")!.animate([{opacity:.2},{opacity:1}],{duration:600});
    document.querySelector("#ranking p")!.animate([{opacity:.2},{opacity:1}],{duration:800});
  });
  await auditTeamSurface(page,"#ranking");
  expect(await page.locator("#container").evaluate(el=>getComputedStyle(el).opacity)).toBe("1");
  expect(await page.locator("#ranking p").evaluate(el=>getComputedStyle(el).opacity)).toBe("1");
  expect(await page.locator("#outside").evaluate(el=>el.getAnimations().some(a=>a.playState==="running"))).toBe(true);
});

test("I5.3: Teach requires explicit projection and hides on mode change", async ({page}) => {
  const classroom=await mockLiveGestureSession(page);
  const id="22222222-2222-4222-8222-222222222222";
  await page.route("**/api/teacher/capabilities",r=>r.fulfill({json:{sessionTeams:true}}));
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  let revision=1;
  let presentation={mode:"TEAMS",visible:false,anonymized:true,limit:"ALL"};
  const state=()=>({sessionId:id,presentation,hasScoreEvents:true,scoredParticipantCount:2,generatedAt:`2026-12-04T20:00:00.${String(revision).padStart(3,"0")}Z`,
    teams:[{teamId:"t1",name:"Cometas",colorKey:"petroleo",shapeKey:"circulo",score:25,position:1,memberCount:2,hasScoreEvents:true,projectable:true},{teamId:"t2",name:"Solo",colorKey:"ouro",shapeKey:"quadrado",score:10,position:2,memberCount:1,hasScoreEvents:true,projectable:false}],
    entries:[{participantId:"p1",studentId:"s1",fullName:"Aluno privado",displayName:"Aluno privado",score:25,position:1,hasScoreEvents:true,present:true,connected:true}]});
  const commands:unknown[]=[];
  await page.route("**/api/sessions/"+id+"/ranking",r=>r.fulfill({json:state()}));
  await page.route("**/api/sessions/"+id+"/ranking/presentation",r=>{
    const cmd=r.request().postDataJSON();commands.push(cmd);
    presentation={...presentation,...cmd,limit:cmd.mode==="INDIVIDUAL"?"TOP_5":presentation.limit};
    revision++;return r.fulfill({json:state()});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
  await page.getByRole("button",{name:"Placar",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Placar da sessão"});
  await expect(dialog.getByText("Cometas",{exact:true})).toBeVisible();
  for(const scheme of ["light","dark"] as const){
    await page.emulateMedia({colorScheme:scheme,reducedMotion:"reduce"});
    await expect(page.locator("html")).toHaveAttribute("data-theme",scheme);
    await auditTeamSurface(page,'[data-testid="arena-session-ranking"]');
  }
  await expect(dialog.getByText("Aluno privado")).toHaveCount(0);
  await dialog.getByRole("button",{name:"Exibir no projetor"}).click();
  await expect(dialog.getByRole("button",{name:"Ocultar do projetor"})).toBeVisible();
  await dialog.getByRole("button",{name:"Top 5 anônimo"}).click();
  await expect(dialog.getByText("Aluno privado")).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Exibir no projetor"})).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button",{name:"Desativado"}).click();
  await expect(dialog.getByText("Placar desativado",{exact:true})).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Exibir no projetor"})).toHaveCount(0);
  expect(commands).toEqual([{mode:"TEAMS",visible:true},{mode:"INDIVIDUAL",visible:false},{mode:"OFF",visible:false}]);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  }
});

test("Library reader: wide imported tables and code never shrink the mobile page", async ({page}) => {
  await mockTeacher(page);
  const stamp="2026-12-05T00:00:00Z";
  const longToken="reference_"+"abcdefghij".repeat(24);
  const body=["# Git e GitHub","","## Consulta rápida","","| Objetivo | Comando / fluxo | Referência | Observação |",
    "| --- | --- | --- | --- |",
    "| Ver histórico | `git log --oneline --graph --decorate --all` | "+longToken+" | Preservar todos os comandos |",
    "| Abrir commit antigo | `git switch --detach <commit>` | Histórico | Consulte as versões |","","```bash",
    "git log --oneline --graph --decorate --all "+longToken,"```","","Leitura completa sem zoom."].join("\n");
  const resource={id:"r-mobile",title:"Git e GitHub",summary:"Material importado",subject:"Tecnologia",tags:["Git"],language:"pt-BR",sourceType:"MANUAL",format:"MARKDOWN",revision:1,updatedAt:stamp,createdAt:stamp,body,outline:[{anchor:"git",title:"Git e GitHub",level:1,children:[{anchor:"consulta",title:"Consulta rápida",level:2,children:[]}]}]};
  await page.route("**/api/library/resources/facets",r=>r.fulfill({json:{subjects:[],tags:[],languages:[]}}));
  await page.route(/\/api\/library\/resources(?:\?|$)/,r=>r.fulfill({json:[resource]}));
  await page.route("**/api/library/resources/r-mobile",r=>r.fulfill({json:resource}));
  await page.route("**/api/library/resources/r-mobile/usage",r=>r.fulfill({json:{journeys:[]}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach");
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Biblioteca"}).click();
  await page.getByRole("button",{name:/Git e GitHub.*Material importado/}).click();
  const table=page.getByRole("table");
  await expect(table).toBeVisible();
  for (const width of [320,390,430,768,1440]) {
    await page.setViewportSize({width,height:900});
    for (const theme of ["light","dark"]) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const geometry=await page.evaluate(()=>({overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth,
        scale:visualViewport?.scale,client:document.documentElement.clientWidth,inner:innerWidth,
        header:document.querySelector(".app-topbar")?.getBoundingClientRect().width}));
      expect(geometry.overflow,JSON.stringify({width,theme,...geometry})).toBeLessThanOrEqual(1);
      expect(geometry.scale??1).toBeGreaterThanOrEqual(.99);
      expect(geometry.client).toBe(width);
    }
  }
  await page.setViewportSize({width:390,height:844});
  const region=page.getByRole("region",{name:"Tabela do material com rolagem horizontal"});
  await expect(region).toBeVisible();
  await region.focus();
  await expect(region).toBeFocused();
  expect(await region.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await region.evaluate(el=>el.scrollLeft=el.scrollWidth);
  expect(await region.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  const code=page.getByRole("region",{name:"Bloco de código"});
  await expect(code).toBeVisible();
  expect(await code.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
});

test("Management adaptive: continuous desktop, compact tablet/mobile, shared drafts and deep links", async ({page}) => {
  const classroom=await mockTeacher(page);
  const nav=page.getByRole("navigation",{name:"Seções das configurações da turma"});
  const layout=page.locator(".classroom-management-page");
  const ids=["students","entry","history","general","appearance","study","integrations","status","lifecycle","danger"];
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/teach?tela=gerenciar-turma&turma="+classroom.id);
  await expect(layout).toHaveAttribute("data-management-layout","wide");
  for (const id of ids) await expect(page.locator("#classroom-settings-"+id)).toBeVisible();
  const geometry=await layout.evaluate(el=>{
    const sidebar=el.querySelector(".management-sidebar")!, main=el.querySelector(".management-main")!;
    const s=sidebar.getBoundingClientRect(),m=main.getBoundingClientRect();
    return {sideBySide:s.right<m.left,sticky:getComputedStyle(sidebar).position,overflow:document.documentElement.scrollWidth-innerWidth};
  });
  expect(geometry.sideBySide).toBe(true);
  expect(geometry.sticky).toBe("sticky");
  expect(geometry.overflow).toBeLessThanOrEqual(1);
  await nav.getByRole("button",{name:"Identificação",exact:true}).click();
  await expect(page).toHaveURL(/aba=identificacao/);
  await expect(page.locator("#classroom-settings-general")).toBeInViewport();
  await page.getByRole("textbox",{name:"Nome da turma",exact:true}).fill("Rascunho adaptativo");
  await expect(page.getByRole("button",{name:"Salvar alterações"})).toBeEnabled();
  for (const width of [1024,768,390,320]) {
    await page.setViewportSize({width,height:900});
    await expect(layout).toHaveAttribute("data-management-layout","compact");
    await expect(nav).toBeHidden();
    await expect(page.locator("#classroom-settings-general")).toBeVisible();
    await expect(page.locator("#classroom-settings-danger")).toHaveCount(0);
    await expect(page.getByRole("textbox",{name:"Nome da turma",exact:true})).toHaveValue("Rascunho adaptativo");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button",{name:"Voltar ao gerenciamento"}).click();
  await expect(nav).toBeVisible();
  await expect(page.locator("#classroom-settings-content")).toHaveCount(0);
  await page.setViewportSize({width:1280,height:900});
  await expect(layout).toHaveAttribute("data-management-layout","wide");
  await expect(page.getByRole("textbox",{name:"Nome da turma",exact:true})).toHaveValue("Rascunho adaptativo");
  for(const theme of ["light","dark"]) {
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await nav.getByRole("button",{name:"Aparência",exact:true}).click();
  await expect(page.locator("#classroom-settings-appearance")).toBeInViewport();
  await page.reload();
  await expect(layout).toHaveAttribute("data-management-layout","wide");
  await expect(page.locator("#classroom-settings-appearance")).toBeInViewport();
});

test("v0.14 desktop geometry: symmetric navigation, flat actions and contained overview", async ({page}) => {
  const classroom=await mockTeacher(page);
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const nav=page.getByRole("navigation",{name:"Navegação da turma"});
  const panel=page.getByTestId("classroom-session-panel");
  const overview=page.getByTestId("classroom-home-overview");
  await expect(panel).toBeVisible();
  for(const width of [1024,1199,1200,1280,1440,1920,2560]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const g=await nav.evaluate(el=>{
        const n=el.getBoundingClientRect(), c=getComputedStyle(el);
        const arena=el.querySelector<HTMLElement>(".classroom-section-arena")!;
        const manage=el.querySelector<HTMLElement>(".classroom-section-manage")!;
        const a=getComputedStyle(arena), m=getComputedStyle(manage);
        const items=[...el.querySelectorAll("button")].filter(b=>b.getClientRects().length);
        return {padding:[c.paddingTop,c.paddingBottom], centerErrors:items.map(b=>{
          const r=b.getBoundingClientRect();
          return Math.abs((r.top+r.bottom)/2-(n.top+n.bottom-parseFloat(c.borderBottomWidth))/2);
        }), arenaBorder:a.borderTopWidth,arenaBackground:a.backgroundColor,
        manageBorder:[m.borderTopWidth,m.borderRightWidth,m.borderBottomWidth,m.borderLeftWidth]};
      });
      expect(g.padding[0]).toBe(g.padding[1]);
      expect(parseFloat(g.padding[0])).toBeGreaterThan(0);
      expect(Math.max(...g.centerErrors)).toBeLessThanOrEqual(1);
      expect(g.arenaBorder).toBe("0px");
      expect(g.arenaBackground).toBe("rgba(0, 0, 0, 0)");
      if(width>=1200){
        expect(g.manageBorder).toEqual(["0px","0px","0px","1px"]);
        const a=await panel.boundingBox(), o=await overview.boundingBox();
        expect(Math.abs(a!.x-o!.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(a!.width-o!.width)).toBeLessThanOrEqual(1);
        const cols=await overview.locator(":scope > section").evaluateAll(els=>els.map(el=>{
          const r=el.getBoundingClientRect(); return {left:r.left,right:r.right};
        }));
        expect(cols[0].left).toBeGreaterThan(a!.x);
        expect(cols[1].right).toBeLessThan(a!.x+a!.width);
        expect(cols[0].right).toBeLessThan(cols[1].left);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  }
});

test("v0.14 desktop library reading centers editorial width without changing compact and other modes", async ({page}) => {
  await mockTeacher(page);
  const stamp="2026-12-05T00:00:00Z";
  const material={id:"r-layout",title:"Material editorial",summary:"Material de teste",subject:"Tecnologia",tags:[],language:"pt-BR",sourceType:"MANUAL",format:"MARKDOWN",revision:1,updatedAt:stamp,createdAt:stamp,archivedAt:null,outline:[{anchor:"inicio",title:"Introdução",level:1,children:[]}],body:"# Introdução\n\nTexto editorial.\n\n| A | B |\n| --- | --- |\n| C | D |"};
  await page.route(/\/api\/library\/resources(?:\?|$)/,r=>r.fulfill({json:[material]}));
  await page.route("**/api/library/resources/facets",r=>r.fulfill({json:{subjects:[],tags:[],languages:[]}}));
  await page.route("**/api/library/resources/r-layout/usage",r=>r.fulfill({json:{resourceId:material.id,currentRevision:1,journeys:[]}}));
  await page.goto("/teach");
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Biblioteca"}).click();
  await page.getByRole("button",{name:/Material editorial.*Material de teste/}).click();
  const reader=page.getByTestId("library-reading");
  await page.getByRole("button",{name:"Leitura",exact:true}).click();
  for(const width of [390,768,1024,1280,1440,1920,2560]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      await expect(reader).toBeVisible();
      const g=await reader.evaluate(el=>{
        const r=el.getBoundingClientRect(), p=el.parentElement!.getBoundingClientRect();
        return {left:r.left-p.left,right:p.right-r.right,width:r.width,parentWidth:p.width,overflow:document.documentElement.scrollWidth-innerWidth};
      });
      expect(g.overflow).toBeLessThanOrEqual(1);
      if(width>=1024){
        expect(Math.abs(g.left-g.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(g.width-Math.min(1120,g.parentWidth))).toBeLessThanOrEqual(1);
      }else{
        expect(Math.abs(g.width-g.parentWidth)).toBeLessThanOrEqual(1);
      }
      await expect(reader.getByRole("table")).toBeVisible();
    }
  }
  await page.getByRole("button",{name:"Estrutura",exact:true}).click();
  await expect(page.getByRole("region",{name:"Estrutura do conteúdo"})).toBeVisible();
  await expect(reader).toHaveCount(0);
  await page.getByRole("button",{name:"Mapa",exact:true}).click();
  await expect(page.getByRole("button",{name:"Mapa",exact:true})).toHaveAttribute("aria-current","page");
  await expect(reader).toHaveCount(0);
});

test("Contextual management action: desktop on every pedagogical tab, compact Home footer only", async ({page}) => {
  const classroom=await mockTeacher(page);
  const base="/teach?tela=turma&turma="+classroom.id;
  const nav=page.getByRole("navigation",{name:"Navegação da turma"});
  const action=nav.getByRole("button",{name:"Gerenciar turma",exact:true});
  const footer=page.getByTestId("classroom-management-footer");
  await page.setViewportSize({width:1440,height:900});
  await page.goto(base);
  for(const width of [1200,1280,1440,1920]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      for(const tab of ["Início","Jornadas","Atividades"]){
        await nav.getByRole("tab",{name:new RegExp(tab)}).click();
        await expect(action).toBeVisible();
        await expect(nav.getByRole("tab")).toHaveCount(3);
        await expect(nav.getByRole("tablist").getByRole("button",{name:"Gerenciar turma"})).toHaveCount(0);
        await expect(action.locator('svg[data-interface-symbol="settings"]')).toBeVisible();
        await expect(page.getByRole("button",{name:"Gerenciar turma",exact:true})).toHaveCount(1);
        const n=await nav.boundingBox(), a=await action.boundingBox(), arena=await nav.getByTestId("classroom-bottom-nav-arena").boundingBox();
        expect(a!.height).toBeGreaterThanOrEqual(44);
        expect(a!.x).toBeGreaterThanOrEqual(arena!.x+arena!.width+8);
        expect(Math.abs(a!.y+a!.height/2-arena!.y-arena!.height/2)).toBeLessThanOrEqual(1);
        expect(n!.x+n!.width-a!.x-a!.width).toBeLessThanOrEqual(64);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      }
    }
  }
  await action.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tela=gerenciar-turma/);
  await expect(page.locator(".classroom-management-page")).toHaveAttribute("data-management-layout","wide");
  await page.goBack();
  await expect(nav.getByRole("tab",{name:/Atividades/})).toHaveAttribute("aria-selected","true");
  for(const width of [1199,1024,768,390,320]){
    await page.setViewportSize({width,height:900});
    await expect(action).toBeHidden();
    await nav.getByRole("tab",{name:"Início",exact:true}).click();
    const compact=footer.getByRole("button",{name:"Gerenciar turma"});
    await expect(compact).toBeVisible();
    await expect(page.getByRole("button",{name:"Gerenciar turma",exact:true})).toHaveCount(1);
    const f=await footer.boundingBox(), b=await compact.boundingBox();
    expect(Math.abs(f!.width-b!.width)).toBeLessThanOrEqual(1);
    await nav.getByRole("tab",{name:/Jornadas/}).click();
    await expect(page.getByRole("button",{name:"Gerenciar turma",exact:true})).toHaveCount(0);
  }
});

test("Open Workspace: desktop ambient uses C4.3, one gutter and intact compact layout", async ({page},testInfo) => {
  const classroom=await mockTeacher(page);
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const workspace=page.locator(".classroom-workspace");
  const nav=page.getByRole("navigation",{name:"Navegação da turma"});
  await expect(workspace).toBeVisible();
  for(const tab of ["Início","Jornadas","Atividades"]){
    await nav.getByRole("tab",{name:new RegExp(tab)}).click();
    for(const width of [320,390,768,1024,1199,1200,1440,1920,2560,3440]){
      await page.setViewportSize({width,height:900});
      for(const theme of ["light","dark"]){
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        const measured=await workspace.evaluate(el=>{
          const main=el.parentElement!;
          const nav=el.querySelector(".classroom-section-nav")!;
          const child=el.querySelector(":scope > :not(.classroom-section-nav)")!;
          const w=getComputedStyle(el),m=getComputedStyle(main),n=getComputedStyle(nav),c=getComputedStyle(child);
          return {border:w.borderTopWidth,radius:w.borderTopLeftRadius,bg:w.backgroundColor,image:w.backgroundImage,shadow:w.boxShadow,overflow:w.overflow,mainImage:m.backgroundImage,mainSize:m.backgroundSize,mainPad:parseFloat(m.paddingInlineStart),navPad:parseFloat(n.paddingInlineStart),contentPad:parseFloat(c.paddingInlineStart),pageOverflow:document.documentElement.scrollWidth-innerWidth,accent:m.getPropertyValue("--theme-accent").trim()};
        });
        expect(measured.pageOverflow,width+" "+theme+" "+tab).toBeLessThanOrEqual(1);
        if(width>=1200){
          expect(measured.border).toBe("0px");
          expect(measured.radius).toBe("0px");
          expect(measured.bg).toBe("rgba(0, 0, 0, 0)");
          expect(measured.image).toBe("none");
          expect(measured.shadow).toBe("none");
          expect(measured.overflow).toBe("visible");
          expect(measured.mainImage).toContain("radial-gradient");
          expect(measured.accent).toBe(theme==="light"?"#075f60":"#3cc7bf");
          expect(measured.mainSize).toBe("100% 544px");
          expect(measured.mainPad).toBeGreaterThanOrEqual(16);
          expect(measured.navPad).toBe(0);
          expect(measured.contentPad).toBe(0);
          await expect(nav.getByRole("button",{name:"Gerenciar turma"})).toBeVisible();
        }else{
          expect(measured.mainImage).toBe("none");
          expect(measured.contentPad).toBeGreaterThanOrEqual(15);
          expect(measured.border).toBe(width<1024?"0px":"1px");
          await expect(nav.getByRole("button",{name:"Gerenciar turma"})).toHaveCount(0);
        }
        if(tab==="Início"){
          const hero=page.getByTestId("classroom-home-hero");
          const glyph=hero.getByTestId("classroom-home-glyph");
          await expect(glyph.locator("svg")).toHaveAttribute("data-classroom-symbol","security");
          expect(await glyph.evaluate(el=>Number(getComputedStyle(el).opacity))).toBeCloseTo(.07,2);
          const panel=page.getByTestId("classroom-session-panel");
          expect(await panel.evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe(width<=640?"0px":"1px");
          if(width===1440||width===390) await page.screenshot({path:testInfo.outputPath("open-workspace-"+width+"-"+theme+".png"),fullPage:true});
        }
      }
    }
  }
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Turmas"}).click();
  await expect(workspace).toHaveCount(0);
  expect(await page.locator(".app-shell-no-sidebar .content").evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
});

test("Audit I01: manual keyboard tabs, accessible panel association, real Arena navigation", async ({page}) => {
  const classroom=await mockTeacher(page);
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const nav=page.getByRole("navigation",{name:"Navegação da turma"});
  const tabs=nav.getByRole("tab");
  const home=nav.getByRole("tab",{name:"Início",exact:true});
  const journeys=nav.getByRole("tab",{name:"Jornadas",exact:true});
  const activities=nav.getByRole("tab",{name:"Atividades",exact:true});
  await expect(home).toHaveAttribute("tabindex","0");
  await expect(activities).toHaveAttribute("tabindex","-1");
  await expect(activities.locator("small")).toHaveCount(0);
  await home.focus();
  const url=page.url();
  await page.keyboard.press("ArrowRight");
  await expect(journeys).toBeFocused();
  await expect(home).toHaveAttribute("aria-selected","true");
  expect(page.url()).toBe(url);
  await page.keyboard.press("End");
  await expect(activities).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(home).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(activities).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/aba=atividades/);
  await expect(activities).toHaveAttribute("aria-selected","true");
  await expect(activities).toHaveAttribute("tabindex","0");
  await expect(page.getByRole("tabpanel")).toHaveCount(1);
  await expect(page.getByRole("tabpanel")).toHaveAccessibleName("Atividades");
  for(const tab of await tabs.all()){
    const id=await tab.getAttribute("aria-controls");
    await expect(page.locator("#"+id)).toHaveCount(1);
  }
  await page.keyboard.press("Home");
  await expect(home).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  await expect(page.getByTestId("classroom-session-action").locator('[data-interface-symbol="entry"]')).toBeVisible();
  await expect(page.getByTestId("classroom-session-action").locator('[data-interface-symbol="play"]')).toHaveCount(0);
  await page.goBack();
  await expect(activities).toHaveAttribute("aria-selected","true");
  await page.goForward();
  await expect(home).toHaveAttribute("aria-selected","true");
});

test("Audit I02: integration attention survives healthy sibling; responsive empty state", async ({page}) => {
  const classroom=await mockTeacher(page);
  const healthy={provider:"MICROSOFT_TEAMS",connectionStatus:"ACTIVE",connectionName:"Teams",linkedStudents:0,mappedActivities:0};
  const expired={provider:"GOOGLE_CLASSROOM",connectionStatus:"EXPIRED",connectionName:"Classroom",linkedStudents:0,mappedActivities:0};
  let integrations=[healthy,expired];
  await page.route("**/api/integrations/classrooms/*/summary",route=>route.fulfill({json:{classroomId:classroom.id,integrations}}));
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const integration=page.getByTestId("classroom-integration-workspace");
  await expect(integration).toHaveAttribute("data-state","attention");
  await expect(integration).toHaveAccessibleName("Integrações: Integração requer atenção");
  integrations=[healthy];
  await page.reload();
  await expect(integration).toHaveAccessibleName("Integrações: Microsoft Teams");
  integrations=[];
  await page.reload();
  await expect(integration).toHaveAttribute("data-state","empty");
  await expect(integration).toBeHidden();
  await page.setViewportSize({width:1024,height:900});
  await expect(integration).toBeVisible();
  await expect(integration).toHaveAccessibleName("Integrações: Sem integração");
  await page.setViewportSize({width:390,height:844});
  await expect(integration).toBeVisible();
  await integration.click();
  await expect(page).toHaveURL(/tela=gerenciar-turma.*aba=integracoes/);
});

test("Catalog I03: compact metrics, real session state, responsive tracks and single access action", async ({page},testInfo) => {
  const classroom=await mockTeacher(page);
  const all=Array.from({length:8},(_,i)=>({...classroom,id:i===0?classroom.id:`class-${i}`,name:i===0?classroom.name:`Turma ${i}`,code:`CAT-${i}`,active:i!==7}));
  const session={id:"22222222-2222-4222-8222-222222222222",classroomId:classroom.id,title:"Sessão QA",status:"ACTIVE",startedAt:"2026-12-05T12:00:00Z",endedAt:null};
  let classrooms=all;
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms,students:[],enrollments:[],sessions:classrooms.length?[session]:[],sessionParticipants:[],scoreEvents:[],activities:[]}}));
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/teach");
  const metrics=page.locator(".overview-metrics");
  const cards=page.getByTestId("classroom-overview-card");
  const search=page.getByRole("searchbox",{name:"Buscar turma por nome ou código"});
  await expect(cards).toHaveCount(8);
  await expect(metrics.locator(".metric strong")).toHaveText(["7","0","0","1"]);
  await expect(metrics).toHaveAttribute("data-live","true");
  await expect(cards.first().getByText("Sessão em andamento")).toBeVisible();
  await expect(cards.first().locator('[data-interface-symbol="people"]')).toBeVisible();
  await expect(cards.first().locator('[data-interface-symbol="activities"]')).toBeVisible();
  for(const width of [320,360,390,430,640,768,1024,1199,1200,1280,1440,1920,2560,3440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const layout=await metrics.evaluate(el=>({height:el.getBoundingClientRect().height,borders:[...el.querySelectorAll(".metric")].map(c=>getComputedStyle(c).borderRadius),overflow:document.documentElement.scrollWidth-innerWidth}));
      expect(layout.overflow).toBeLessThanOrEqual(1);
      if(width>=1200){expect(layout.height).toBeLessThanOrEqual(100);expect(layout.borders).toEqual(["0px","0px","0px","0px"]);}
      else if(width<=640) expect(layout.height).toBeLessThanOrEqual(114);
      const sizes=await cards.evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {w:r.width,y:r.y,overflow:e.scrollWidth-e.clientWidth};}));
      expect(sizes.every(r=>r.w<=673&&r.overflow<=1)).toBe(true);
      if(width>=2560)expect(sizes.filter(r=>Math.abs(r.y-sizes[0].y)<1).length).toBeGreaterThanOrEqual(4);
      if(width<=640)expect(sizes.filter(r=>Math.abs(r.y-sizes[0].y)<1).length).toBe(1);
      const s=await search.boundingBox();
      const f=await page.getByRole("button",{name:"Filtrar turmas"}).boundingBox();
      expect(s!.width).toBeGreaterThan(75);
      expect(f!.width).toBeGreaterThanOrEqual(44);
      if(width>=1200)expect(s!.width).toBeLessThanOrEqual(580);
    }
    if(width===1440||width===390) await page.screenshot({path:testInfo.outputPath(`catalog-${width}.png`),fullPage:true});
  }
  await page.setViewportSize({width:1440,height:900});
  const first=cards.first().getByRole("button");
  await search.focus();
  await page.keyboard.press("Tab");
  await first.focus();
  await expect(first.locator(".overview-class-access-label")).toBeVisible();
  await expect(cards.first().getByRole("button")).toHaveCount(1);
  await search.fill("CAT-7");
  await expect(cards).toHaveCount(1);
  await expect(cards.first().getByText("Turma inativa")).toBeVisible();
  await expect(metrics.locator(".metric strong")).toHaveText(["7","0","0","1"]);
  await search.fill("inexistente");
  await expect(cards).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Limpar filtros"})).toHaveCount(1);
  await page.getByRole("button",{name:"Limpar filtros"}).click();
  await expect(cards).toHaveCount(8);
  await page.getByRole("button",{name:"Filtrar turmas"}).click();
  await page.getByRole("menuitemradio",{name:/^Inativas/}).click();
  await expect(cards).toHaveCount(1);
  await page.getByRole("button",{name:"Limpar filtros"}).click();
  await page.getByRole("button",{name:"Ordenar cards das turmas"}).click();
  await page.getByRole("menuitemradio",{name:"Nome Z–A"}).click();
  await expect(cards.first()).toContainText("Turma 7");
  classrooms=[];
  await page.reload();
  await expect(page.getByText("Crie sua primeira turma",{exact:true})).toBeVisible();
  await expect(metrics.locator(".metric strong")).toHaveText(["0","0","0","0"]);
  await expect(metrics).toHaveAttribute("data-live","false");
});

test("I04: actual Arena keeps compact presence rail hidden and QR reachable", async ({page}) => {
  const classroom=await mockLiveGestureSession(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const trigger=page.getByRole("button",{name:"Dinâmicas da Arena"});
  const rail=page.locator(".arena-context-rail");
  await expect(trigger).toBeVisible();
  await expect(rail).toHaveCount(1);
  for(const width of [320,390,430,768]){
    await page.setViewportSize({width,height:844});
    await expect(rail).toBeHidden();
    await expect(page.locator(".arena-nav-mobile-title button")).toBeVisible();
    const geometry=await page.locator(".arena-cockpit").evaluate(el=>{
      const main=el.querySelector(".arena-cockpit-main")!.getBoundingClientRect();
      const rail=el.querySelector(".arena-context-rail")!.getBoundingClientRect();
      return {tracks:getComputedStyle(el).gridTemplateColumns.split(" ").length,railHidden:rail.width===0&&rail.height===0,mainInside:main.left>=-1&&main.right<=innerWidth+1};
    });
    expect(geometry).toEqual({tracks:1,railHidden:true,mainInside:true});
    await trigger.click();
    const sheet=page.getByRole("dialog",{name:"Menu da Arena"});
    await expect(sheet.getByRole("button",{name:"Mostrar QR Code da sessão"})).toBeVisible();
    await expect(sheet.getByRole("button",{name:"Presença e acesso",exact:true})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({width:1440,height:900});
  await expect(rail).toBeVisible();
});

test("I04: instrument native history writes under repeated Teach navigation", async ({page},testInfo) => {
  const classroom=await mockTeacher(page);
  await page.addInitScript(()=>{
    const calls: {method:string;at:number}[]=[];
    Object.defineProperty(window,"qaHistoryWrites",{value:calls});
    for(const method of ["pushState","replaceState"] as const){
      const original=History.prototype[method];
      History.prototype[method]=function(this:History,...args:Parameters<History[typeof method]>){
        calls.push({method,at:performance.now()});
        return Reflect.apply(original,this,args);
      };
    }
  });
  await page.goto("/teach?tela=turma&turma="+classroom.id);
  const nav=page.getByRole("navigation",{name:"Navegação da turma"});
  const home=nav.getByRole("tab",{name:"Início",exact:true});
  const activities=nav.getByRole("tab",{name:"Atividades",exact:true});
  await expect(home).toHaveAttribute("aria-selected","true");
  const read=()=>page.evaluate(()=> (window as Window & {qaHistoryWrites?:{method:string;at:number}[]}).qaHistoryWrites ?? []);
  const baseline=await read();
  for(let i=0;i<16;i++){
    const next=i%2===0?activities:home;
    await next.click();
    await expect(next).toHaveAttribute("aria-selected","true");
    await expect(page.getByRole("tabpanel")).toHaveAccessibleName(i%2===0?"Atividades":"Início");
    if(i%2===0) await expect(page).toHaveURL(/aba=atividades/);
    else await expect(page).not.toHaveURL(/aba=atividades/);
  }
  const writes=(await read()).slice(baseline.length);
  const pushes=writes.filter(x=>x.method==="pushState").length;
  const replacements=writes.filter(x=>x.method==="replaceState").length;
  expect(pushes).toBe(16);
  await testInfo.attach("history-native-counts",{body:JSON.stringify({pushes,replacements,elapsedMs:writes.at(-1)!.at-writes[0].at}),contentType:"application/json"});
  console.log(`I04 history native writes: ${testInfo.project.name} push=${pushes} replace=${replacements}`);
  await home.click();
  expect((await read()).filter(x=>x.method==="pushState").length).toBe(baseline.filter(x=>x.method==="pushState").length+16);
  await page.goBack();
  await expect(activities).toHaveAttribute("aria-selected","true");
  await page.goForward();
  await expect(home).toHaveAttribute("aria-selected","true");
});

test("Library I05: catalog loading, error and stale usage isolation; full title and table zoom", async ({page,allowedBrowserErrors}) => {
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  const classroom=await mockTeacher(page);
  const stamp="2026-12-05T00:00:00Z";
  const base={summary:"Material de teste",subject:"Tecnologia",tags:["Git"],language:"pt-BR",sourceType:"MANUAL",format:"MARKDOWN",revision:2,updatedAt:stamp,createdAt:stamp,archivedAt:null,outline:[{anchor:"inicio",title:"Introdução",level:1,children:[]}]};
  const a={...base,id:"r-a",title:"Material A",body:"# Introdução\n\nConteúdo A"};
  const b={...base,id:"r-b",title:"Material B — leitura técnica com título muito longo para verificar a apresentação integral no telefone",body:"# Introdução\n\n| Coluna A | Coluna B | Coluna C |\n| --- | --- | --- |\n| Informação extensa | Informação extensa | Informação extensa |"};
  const link={...base,id:"r-link",title:"Fonte externa",format:"LINK",outline:[],body:null,sourceUrl:"https://example.com/"};
  let bUsageMode="pending"; let listMode="ok"; let facetsMode="error"; let journeyMode="error";
  let releaseUsage:()=>void=()=>{};
  const usageGate=new Promise<void>(resolve=>{releaseUsage=resolve;});
  await page.route("**/api/library/resources/facets",r=>r.fulfill(facetsMode==="error"?{status:503,json:{message:"Indisponível"}}:{json:{subjects:["Tecnologia"],tags:["Git"],languages:["pt-BR"]}}));
  await page.route(/\/api\/library\/resources(?:\?|$)/,async r=>{
    const q=new URL(r.request().url()).searchParams.get("q");
    if(q==="falha" && listMode==="error") return r.fulfill({status:503,json:{message:"Indisponível"}});
    if(q==="falha") return r.fulfill({json:[]});
    return r.fulfill({json:[a,b,link]});
  });
  await page.route("**/api/library/resources/r-a/usage",r=>r.fulfill({json:{resourceId:a.id,currentRevision:2,journeys:[{journeyId:"j1",journeyTitle:"Jornada exclusiva A",journeyStatus:"DRAFT",classroomId:classroom.id,classroomName:classroom.name,stageId:"s1",stageTitle:"Etapa A",snapshotRevision:1,currentRevision:2,updateAvailable:true,refreshAllowed:true}]}}));
  await page.route("**/api/library/resources/r-b/usage",async r=>{
    if(bUsageMode==="pending"){await usageGate;return r.fulfill({status:503,json:{message:"Indisponível"}});}
    return r.fulfill({json:{resourceId:b.id,currentRevision:2,journeys:[]}});
  });
  await page.route("**/api/library/resources/r-link/usage",r=>r.fulfill({json:{resourceId:link.id,currentRevision:2,journeys:[]}}));
  await page.route("**/api/journeys?**",r=>r.fulfill(journeyMode==="error"?{status:503,json:{message:"Indisponível"}}:{json:[]}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach");
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Biblioteca"}).click();
  const rowA=page.getByRole("button",{name:/Material A.*Material de teste/});
  const rowB=page.getByRole("button",{name:/Material B.*Material de teste/});
  await expect(rowA).toBeVisible();
  await expect(rowB.getByText("Revisão 2",{exact:true})).toBeVisible();
  await expect(rowB.locator('svg[data-interface-symbol="forward"]')).toBeVisible();
  const search=page.getByRole("searchbox",{name:"Buscar materiais"});
  const filter=page.getByRole("button",{name:/^Filtrar materiais/});
  await filter.click();
  const filters=page.getByRole("dialog",{name:"Filtrar materiais"});
  await expect(filters.getByRole("alert")).toContainText("Não foi possível carregar as opções");
  facetsMode="ok";
  await filters.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(filters.getByLabel("Assunto").locator('option[value="Tecnologia"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(filters).toHaveCount(0);
  await expect(filter).toBeFocused();
  for(const width of [320,360,390,430,768,1024,1200,1440,1920,2560,3440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      await expect(rowB.getByText("Revisão 2",{exact:true})).toBeVisible();
      const g=await rowB.evaluate(el=>({overflow:document.documentElement.scrollWidth-innerWidth,row:el.scrollWidth-el.clientWidth}));
      expect(g.overflow).toBeLessThanOrEqual(1);expect(g.row).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({width:390,height:844});
  listMode="error";
  await search.fill("falha");
  await expect(rowA).toHaveCount(0);
  await expect(page.getByText("Não foi possível carregar a Biblioteca.",{exact:true})).toBeVisible();
  await expect(page.getByText("Nenhum material corresponde aos filtros.",{exact:true})).toHaveCount(0);
  listMode="ok";
  await page.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.getByText("Nenhum material corresponde aos filtros.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Limpar filtros"}).click();
  await rowA.click();
  const menu=page.getByRole("button",{name:/^Ações do material/});
  await expect(menu).toHaveAccessibleName(/1 atualização disponível/);
  await menu.click();
  await page.getByRole("menuitem",{name:/^Uso em Jornadas/}).click();
  await expect(page.getByText("Jornada exclusiva A",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Fechar uso em Jornadas"}).click();
  await page.getByRole("button",{name:"Voltar à Biblioteca"}).click();
  await rowB.click();
  await expect(menu).toHaveAccessibleName("Ações do material");
  await menu.click();
  await page.getByRole("menuitem",{name:/^Uso em Jornadas/}).click();
  const usage=page.getByRole("dialog",{name:"Uso em Jornadas"});
  await expect(usage.getByRole("status")).toContainText("Consultando uso");
  await expect(usage.getByText("Jornada exclusiva A")).toHaveCount(0);
  releaseUsage();
  await expect(usage.getByRole("alert")).toContainText("Não foi possível consultar");
  await expect(usage.getByText("Este material ainda não foi usado em nenhuma Jornada.")).toHaveCount(0);
  bUsageMode="ok";
  await usage.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(usage.getByText("Este material ainda não foi usado em nenhuma Jornada.")).toBeVisible();
  await page.getByRole("button",{name:"Fechar uso em Jornadas"}).click();
  await menu.click();
  await page.getByRole("menuitem",{name:/Adicionar a uma Jornada/}).click();
  const reuse=page.getByRole("dialog",{name:"Adicionar a uma Jornada"});
  await expect(reuse.getByRole("alert")).toContainText("Não foi possível carregar as Jornadas.");
  await expect(reuse.getByRole("button",{name:"Adicionar snapshot"})).toBeDisabled();
  journeyMode="ok";
  await reuse.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(reuse.getByText(/Nenhuma Jornada em rascunho/)).toBeVisible();
  await reuse.getByRole("button",{name:"Cancelar"}).click();
  const title=page.getByRole("heading",{name:b.title,exact:true});
  await expect(title).toBeVisible();
  expect(await title.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  const zoom=page.getByRole("button",{name:"Ampliar tabela"});
  await zoom.click();
  const dialog=page.getByRole("dialog",{name:"Tabela ampliada"});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("table")).toBeVisible();
  await expect(dialog.getByRole("region",{name:"Tabela ampliada com rolagem"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(zoom).toBeFocused();
  await page.getByRole("button",{name:"Mapa",exact:true}).click();
  await page.getByRole("button",{name:"Voltar à Biblioteca"}).click();
  await page.getByRole("button",{name:/Fonte externa.*Material de teste/}).click();
  await expect(page.getByRole("link",{name:/Abrir fonte/})).toHaveAttribute("href","https://example.com/");
  await expect(page.getByRole("navigation",{name:"Visualizações do material"})).toHaveCount(0);
  await page.getByRole("button",{name:"Voltar à Biblioteca"}).click();
  await rowB.click();
  await expect(page.getByRole("button",{name:"Mapa",exact:true})).toHaveAttribute("aria-current","page");
});

test("Journey I05.2: chapter insertion preserves identity and order; saved structure gates independent writes", async ({page,allowedBrowserErrors}) => {
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  const classroom=await mockTeacher(page);
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  const stamp="2026-12-05T00:00:00Z";
  const sectionA="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", sectionB="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const stage=(id:string,title:string,position:number,sectionId:string,sectionTitle:string)=>({id,title,position,sectionId,sectionTitle,description:null,activityId:null,learningResourceId:null,itemType:"CONTENT",unlockRule:position===0?"IMMEDIATE":"PREVIOUS_STAGE_COMPLETED",completionRule:"MANUAL"});
  let journey={id:"j-qa",classroomId:classroom.id,title:"Jornada QA",description:null,status:"PUBLISHED",stages:[stage("s1","Primeiro conteúdo",0,sectionA,"Fundamentos"),stage("s2","Segundo conteúdo",1,sectionB,"Prática")],createdAt:stamp,updatedAt:stamp,copyProtected:false,offlineAllowed:true,releasedChapterCount:null as number|null};
  const resource={id:"r-qa",title:"Material reutilizável",summary:"Descrição de teste",revision:3};
  let libraryError=true, redemptionError=true, writes=0, releaseWrites=0, sent:Record<string,unknown>|null=null;
  await page.route("**/api/journeys?**",r=>r.fulfill({json:[journey]}));
  await page.route("**/api/journeys/j-qa/redemption",r=>r.fulfill(redemptionError?{status:503,json:{message:"Indisponível"}}:{json:{code:"J-123456",active:true,redeemedCount:2}}));
  await page.route(/\/api\/library\/resources(?:\?|$)/,r=>r.fulfill(libraryError?{status:503,json:{message:"Indisponível"}}:{json:[resource]}));
  await page.route("**/api/journeys/j-qa",async r=>{
    if(r.request().method()!=="PUT") return r.fulfill({json:journey});
    const input=r.request().postDataJSON(); sent=input; writes++;
    const stages=input.stages?input.stages.map((row:typeof journey.stages[number],position:number)=>({...row,id:row.id??"new-"+position,position,description:row.description??null,activityId:row.activityId??null,learningResourceId:row.learningResourceId??null})):journey.stages;
    journey={...journey,...input,stages};
    return r.fulfill({json:journey});
  });
  await page.route("**/api/journeys/j-qa/release",r=>{releaseWrites++;journey={...journey,releasedChapterCount:r.request().postDataJSON().releasedChapterCount};return r.fulfill({json:journey});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=jornadas");
  await page.getByRole("button",{name:/Jornada QA/}).click();
  const editor=page.getByRole("region",{name:"Editor de jornada"});
  await expect(editor.getByText("Código não verificado")).toBeVisible();
  await expect(editor.getByRole("button",{name:"Gerar código"})).toHaveCount(0);
  redemptionError=false;
  await editor.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(editor.getByText("J-123456")).toBeVisible();
  const moduleA=editor.locator("section").filter({has:page.getByRole("textbox",{name:"Título do módulo 1",exact:true})});
  await moduleA.getByRole("button",{name:"Biblioteca",exact:true}).click();
  const picker=page.getByRole("dialog",{name:"Adicionar material"});
  await expect(picker.getByRole("alert")).toContainText("Não foi possível carregar a Biblioteca.");
  libraryError=false;
  await picker.getByRole("button",{name:"Tentar novamente"}).click();
  const search=picker.getByRole("searchbox",{name:"Buscar materiais na Biblioteca"});
  await search.fill("inexistente");
  await expect(picker.getByText("Nenhum material corresponde à busca.")).toBeVisible();
  await picker.getByRole("button",{name:"Limpar busca"}).click();
  await picker.getByRole("button",{name:/Material reutilizável/}).click();
  await expect(editor.getByRole("textbox",{name:"Título do conteúdo 2",exact:true})).toHaveValue(resource.title);
  await expect(editor.getByRole("textbox",{name:"Título do conteúdo 3",exact:true})).toHaveValue("Segundo conteúdo");
  await expect(editor.getByText(/Alterações da estrutura não salvas/)).toBeVisible();
  await expect(editor.getByRole("checkbox",{name:/Permitir acesso offline/})).toBeDisabled();
  await expect(editor.getByRole("checkbox",{name:/Permitir copiar e colar conteúdo/})).toBeDisabled();
  await editor.getByLabel("Modo de liberação").selectOption("teacher");
  await expect(editor.getByRole("button",{name:"Aplicar liberação"})).toBeDisabled();
  expect(writes).toBe(0);expect(releaseWrites).toBe(0);
  await editor.getByRole("button",{name:"Salvar alterações"}).click();
  await expect(editor.getByText(/Alterações da estrutura não salvas/)).toHaveCount(0);
  expect(writes).toBe(1);
  expect(sent).toMatchObject({stages:[{id:"s1",sectionId:sectionA,title:"Primeiro conteúdo"},{sectionId:sectionA,title:resource.title,learningResourceId:resource.id},{id:"s2",sectionId:sectionB,title:"Segundo conteúdo"}]});
  await expect(editor.getByRole("checkbox",{name:/Permitir acesso offline/})).toBeEnabled();
  await expect(editor.getByRole("button",{name:"Aplicar liberação"})).toBeEnabled();
  page.once("dialog",dialog=>dialog.accept());
  await editor.getByRole("button",{name:"Aplicar liberação"}).click();
  await expect(editor.getByText("Liberação de capítulos ainda não aplicada.")).toHaveCount(0);
  expect(releaseWrites).toBe(1);
  await editor.getByRole("button",{name:"+ Adicionar módulo",exact:true}).click();
  const newModule=editor.getByRole("textbox",{name:"Título do módulo 3"});
  await newModule.fill("");
  await newModule.pressSequentially("Novo módulo");
  await expect(newModule).toHaveValue("Novo módulo");
  await expect(newModule).toBeFocused();
  for(const width of [320,390,768,1024,1200,1440,1920,2560,3440]) {
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),width+" "+theme).toBeLessThanOrEqual(1);
    }
  }
  await editor.getByRole("button",{name:"Salvar alterações"}).click();
  await expect(editor.getByText(/Alterações da estrutura não salvas/)).toHaveCount(0);
  expect(writes).toBe(2);
  expect(sent).toMatchObject({stages:[{sectionId:sectionA},{sectionId:sectionA},{sectionId:sectionB},{sectionTitle:"Novo módulo",sectionId:expect.stringMatching(/^[0-9a-f-]{36}$/)}]});
});

test("Activity I05.3: pending questions and failed flow reads cannot be silently persisted", async ({page,allowedBrowserErrors}) => {
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  const classroom=await mockTeacher(page);
  const id="44444444-4444-4444-8444-444444444444";
  const stamp="2026-12-06T00:00:00Z";
  const activity={id,classroomId:classroom.id,title:"Atividade QA",topic:null,points:10,onTimeBonus:5,timeLimitMinutes:null,resource:{kind:"INTERNAL"},questions:[],createdAt:stamp,updatedAt:stamp};
  const persisted={id:"saved-slide",position:0,type:"SLIDE",title:"Slide persistido",slideContent:"Material inicial",instructions:null,questionId:null,wordCloud:null,poll:null};
  let reads=0,writes=0,stepWrites=0,failFlow=true;
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms:[classroom],students:[],enrollments:[],sessions:[],sessionParticipants:[],scoreEvents:[],activities:[activity]}}));
  await page.route("**/api/activities/"+id,r=>{if(r.request().method()==="PUT")writes++;return r.fulfill({json:activity});});
  await page.route("**/api/activities/"+id+"/steps",r=>{
    if(r.request().method()==="PUT"){stepWrites++;return r.fulfill({json:[persisted]});}
    reads++;return r.fulfill(failFlow?{status:503,json:{message:"Indisponível"}}:{json:[persisted]});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=atividades");
  await page.getByRole("button",{name:"Abrir / editar",exact:true}).click();
  const editor=page.getByRole("region",{name:"Editor de atividade"});
  const nav=editor.getByRole("navigation",{name:"Etapas do cadastro"});
  const review=nav.getByRole("button",{name:/Conferir e salvar/});
  await nav.getByRole("button",{name:/Preparar questões/}).click();
  await editor.getByRole("textbox",{name:"Enunciado",exact:true}).fill("Questão não concluída");
  await review.click();
  await expect(editor.getByRole("textbox",{name:"Enunciado",exact:true})).toBeVisible();
  await editor.getByRole("button",{name:"Limpar questão"}).click();
  await editor.getByRole("button",{name:/Adicionar via JSON/}).click();
  await editor.getByLabel("JSON das questões").fill("{\"version\":\"1.0\"}");
  await review.click();
  await expect(editor.getByLabel("JSON das questões")).toBeVisible();
  await editor.getByRole("button",{name:"Limpar JSON"}).click();
  await review.click();
  await editor.getByRole("button",{name:"Editar roteiro da Arena"}).click();
  await expect(editor.getByRole("alert")).toContainText("Não foi possível carregar o roteiro");
  await expect(editor.getByRole("button",{name:"Roteiro não carregado"})).toBeDisabled();
  await expect(editor.getByText("Nenhum bloco no roteiro")).toHaveCount(0);
  expect(writes).toBe(0);expect(stepWrites).toBe(0);
  failFlow=false;
  await editor.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(editor.getByText("Slide persistido",{exact:true})).toBeVisible();
  await editor.getByRole("button",{name:/\+ Slide/}).click();
  await expect(editor.getByRole("button",{name:"Salvar roteiro"})).toBeEnabled();
  page.once("dialog",d=>d.dismiss());
  await editor.getByRole("button",{name:"Voltar à revisão"}).click();
  await expect(editor.getByRole("button",{name:"Salvar roteiro"})).toBeEnabled();
  page.once("dialog",d=>d.accept());
  await editor.getByRole("button",{name:"Voltar à revisão"}).click();
  await editor.getByRole("button",{name:"Editar roteiro da Arena"}).click();
  await expect(editor.getByText("Slide persistido",{exact:true})).toBeVisible();
  await expect(editor.getByRole("button",{name:"Roteiro salvo"})).toBeDisabled();
  expect(reads).toBe(3);expect(writes).toBe(0);expect(stepWrites).toBe(0);
  await editor.getByRole("button",{name:"Voltar à revisão"}).click();
  await editor.getByLabel("XP da entrega").fill("1.5");
  await editor.getByRole("button",{name:"Salvar atividade",exact:true}).click();
  await expect(page.getByText("XP e bônus devem ser números inteiros não negativos.",{exact:true}).first()).toBeVisible();
  expect(writes).toBe(0);
});

test("Activity I05.3: submission read failures hide stale correction actions and compact rows reflow", async ({page,allowedBrowserErrors}) => {
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  const classroom=await mockTeacher(page);
  const id="55555555-5555-4555-8555-555555555555",stamp="2026-12-06T00:00:00Z";
  const activity={id,classroomId:classroom.id,title:"Entregas QA",points:10,onTimeBonus:0,questions:[],resource:{kind:"INTERNAL"},createdAt:stamp};
  const student={enrollmentId:"e1",studentId:"s1",studentName:"Estudante com nome extenso",displayName:"Estudante QA",registration:"QA1",status:"SUBMITTED",submissionId:"sub-1",source:"ARENA",attemptNumber:1,startedAt:stamp,submittedAt:stamp,updatedAt:stamp,itemCount:2};
  let fail=true, batchWrites=0;
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  await page.route("**/api/activities/"+id+"/assessment/batch/ai-suggestions",r=>{batchWrites++;expect(r.request().postDataJSON()).toEqual({submissionIds:["sub-1"]});return r.fulfill({json:{requested:1,succeeded:1,failed:0,items:[]}});});
  await page.route("**/api/dashboard/bootstrap",r=>r.fulfill({json:{classrooms:[classroom],students:[],enrollments:[],sessions:[],sessionParticipants:[],scoreEvents:[],activities:[activity]}}));
  await page.route("**/api/activities/"+id+"/submissions/dashboard",r=>r.fulfill(fail?{status:503,json:{message:"Falha temporária nas entregas"}}:{json:{activityId:id,activityTitle:activity.title,classroomId:classroom.id,summary:{total:1,notStarted:0,inProgress:0,submitted:1,underReview:0,graded:0,returned:0},students:[student]}}));
  await page.route("**/api/activities/"+id+"/integrations",r=>r.fulfill({json:{activityId:id,activityTitle:activity.title,providers:[]}}));
  await page.route("**/api/activities/"+id+"/assessment/batch/queue",r=>r.fulfill({json:{activityId:id,activityTitle:activity.title,total:1,waiting:1,inReview:0,items:[{...student,priority:1}]}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=atividades");
  await page.getByRole("button",{name:"Entregas",exact:true}).click();
  await expect(page.getByText("Falha temporária nas entregas",{exact:true})).toBeVisible();
  await expect(page.getByText("Nenhum aluno neste filtro.")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Corrigir pendências (0)"})).toBeDisabled();
  fail=false;
  await page.getByRole("button",{name:"Atualizar",exact:true}).click();
  const action=page.getByRole("button",{name:"Corrigir",exact:true});
  await expect(action).toBeVisible();
  await expect(page.getByRole("button",{name:"Corrigir pendências (1)"})).toBeEnabled();
  await page.getByRole("checkbox",{name:"Selecionar Estudante QA"}).check();
  await expect(page.getByRole("button",{name:"Preparar IA (1)"})).toBeEnabled();
  for(const width of [320,390,768,1024,1200,1440,1920,2560,3440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      const geometry=await action.evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth};});
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      if(width<=768){expect(geometry.left).toBeGreaterThanOrEqual(-1);expect(geometry.right).toBeLessThanOrEqual(width+1);}
    }
  }
  fail=true;
  await page.getByRole("button",{name:"Atualizar",exact:true}).click();
  await expect(page.getByText("Falha temporária nas entregas",{exact:true})).toBeVisible();
  await expect(action).toHaveCount(0);
  await expect(page.getByText("Estudante QA",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Preparar IA (1)"})).toHaveCount(0);
  fail=false;
  await page.getByRole("button",{name:"Atualizar",exact:true}).click();
  await expect(page.getByRole("checkbox",{name:"Selecionar Estudante QA"})).not.toBeChecked();
  await expect(action).toBeVisible();
  await page.getByRole("checkbox",{name:"Selecionar Estudante QA"}).check();
  await page.getByRole("button",{name:"Preparar IA (1)"}).click();
  await expect(page.getByText("1 sugestão(ões) preparada(s) · 0 falha(s). Nenhuma nota ou feedback foi publicado.",{exact:true})).toBeVisible();
  await expect(action).toBeVisible();
  await expect(page.getByRole("checkbox",{name:"Selecionar Estudante QA"})).not.toBeChecked();
  expect(batchWrites).toBe(1);
});

test("Arena I05.4: synchronization notice reserves stage space at desktop breakpoints", async ({page}) => {
  const classroom = await mockLiveGestureSession(page, 30);
  const id = "22222222-2222-4222-8222-222222222222";
  let degraded = true;
  let reads = 0;
  // A foreign-session response is rejected by the real channel reconciliation.
  // No artificial console exception or timing-dependent network delay.
  await page.route("**/api/sessions/"+id+"/ranking", route => {
    reads++;
    return route.fulfill({json:{
      sessionId:degraded?"99999999-9999-4999-8999-999999999999":id,
      presentation:{visible:false,anonymized:true,limit:"TOP_5"},
      entries:[],hasScoreEvents:false,scoredParticipantCount:0,
      generatedAt:"2026-12-08T00:00:00Z"
    }});
  });
  await page.setViewportSize({width:1536,height:864});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const cockpit = page.locator(".arena-cockpit");
  const notice = page.locator(".arena-cockpit-main > .arena-sync-notice");
  const grid = page.getByTestId("participant-grid-viewport");
  const cards = page.getByTestId("participant-card");
  await expect(cockpit).toHaveAttribute("data-realtime-status","online");
  await expect(notice).toContainText("Sincronização parcial");
  await expect(notice).toContainText("placar");
  await expect(cards).toHaveCount(30);
  await page.evaluate(async () => { await document.fonts.ready; });

  // Read all boxes in the same browser task. The failure must not disappear
  // because another render ran between independent boundingBox() requests.
  async function checkGeometry(withNotice:boolean) {
    for (const viewport of [{width:1366,height:768},{width:1440,height:900},{width:1536,height:864},{width:1920,height:1080}]) {
      await page.setViewportSize(viewport);
      if (withNotice) await expect(notice).toBeVisible();
      else await expect(notice).toHaveCount(0);
      await expect(page.getByRole("button",{name:"Sortear participante",exact:true})).toBeInViewport();
      const boxes = await page.evaluate(() => {
        const main = document.querySelector<HTMLElement>(".arena-cockpit-main")!;
        const stage = document.querySelector<HTMLElement>('[data-testid="participant-selection-experience"]')!;
        const header = document.querySelector<HTMLElement>('[data-testid="dynamic-header"]')!;
        const grid = document.querySelector<HTMLElement>('[data-testid="participant-grid-viewport"]')!;
        const notice = main.querySelector<HTMLElement>(".arena-sync-notice");
        const rail = document.querySelector<HTMLElement>(".arena-context-rail")!;
        return {
          mainBottom:main.getBoundingClientRect().bottom,
          stageBottom:stage.getBoundingClientRect().bottom,
          headerTop:header.getBoundingClientRect().top,
          headerBottom:header.getBoundingClientRect().bottom,
          noticeBottom:notice?.getBoundingClientRect().bottom ?? 0,
          gridTop:grid.getBoundingClientRect().top,
          gridBottom:grid.getBoundingClientRect().bottom,
          gridHeight:grid.clientHeight,
          gridOverflow:grid.scrollHeight-grid.clientHeight,
          mainOverflow:main.scrollHeight-main.clientHeight,
          railOverflow:rail.scrollHeight-rail.clientHeight,
          documentOverflow:document.documentElement.scrollWidth-innerWidth
        };
      });
      const diagnostic = JSON.stringify({viewport,withNotice,boxes});
      expect(boxes.stageBottom,diagnostic).toBeLessThanOrEqual(boxes.mainBottom+1);
      expect(boxes.gridBottom,diagnostic).toBeLessThanOrEqual(boxes.stageBottom+1);
      expect(boxes.headerTop,diagnostic).toBeGreaterThanOrEqual(boxes.noticeBottom-1);
      expect(boxes.gridTop,diagnostic).toBeGreaterThanOrEqual(boxes.headerBottom-1);
      expect(boxes.gridHeight,diagnostic).toBeGreaterThan(0);
      expect(boxes.mainOverflow,diagnostic).toBeLessThanOrEqual(1);
      expect(boxes.railOverflow,diagnostic).toBeLessThanOrEqual(1);
      expect(boxes.documentOverflow,diagnostic).toBeLessThanOrEqual(1);
      await grid.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await expect(cards.last()).toBeInViewport();
      await grid.evaluate(el => { el.scrollTop = 0; });
    }
  }

  await checkGeometry(true);
  degraded = false;
  await notice.getByRole("button",{name:"Sincronizar",exact:true}).click();
  await expect.poll(()=>reads).toBeGreaterThanOrEqual(2);
  await expect(cockpit).toHaveAttribute("data-realtime-status","online");
  await expect(notice).toHaveCount(0);
  await checkGeometry(false);
});

test("Arena I05.4: independent hydration, stale snapshot rejection and timer partial-write reconciliation", async ({page,allowedBrowserErrors}) => {
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  const classroom=await mockLiveGestureSession(page);
  const id="22222222-2222-4222-8222-222222222222";
  const stamp="2026-12-06T00:00:00Z";
  let buzzerReads=0,timerReads=0,creates=0,starts=0,failTimerRead=true,allowStartFailure=true;
  let persisted:Record<string,unknown>|null=null;
  let releaseBuzzer:()=>void=()=>{};
  const delayedBuzzer=new Promise<void>(resolve=>{releaseBuzzer=resolve;});
  let emit:((payload:unknown)=>void)|undefined;
  await page.routeWebSocket(/\/ws\/sessions?\//,socket=>{
    emit=payload=>socket.send(JSON.stringify(payload));
    socket.onMessage(raw=>{if(JSON.parse(String(raw)).type==="PING")socket.send(JSON.stringify({type:"PONG"}));});
  });
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  await page.route("**/api/sessions/"+id+"/buzzer",async r=>{
    buzzerReads++;
    if(buzzerReads===1) return r.fulfill({status:503,json:{message:"Buzzer indisponível"}});
    await delayedBuzzer;
    return r.fulfill({json:{status:"IDLE",presses:[]}});
  });
  await page.route("**/api/sessions/"+id+"/timers",r=>{
    if(r.request().method()==="POST"){
      creates++;
      const input=r.request().postDataJSON();
      persisted={id:"timer-qa",sessionId:id,title:input.title,status:"READY",durationSeconds:input.durationSeconds,remainingSeconds:input.durationSeconds,createdAt:stamp,updatedAt:stamp};
      return r.fulfill({json:persisted});
    }
    timerReads++;
    return r.fulfill(failTimerRead?{status:503,json:{message:"Timer indisponível"}}:{json:persisted?[persisted]:[]});
  });
  await page.route("**/api/sessions/"+id+"/timers/timer-qa/start",r=>{
    starts++;
    if(allowStartFailure)return r.fulfill({status:503,json:{message:"Início não confirmado"}});
    persisted={...persisted,status:"RUNNING",startedAt:new Date().toISOString(),endsAt:new Date(Date.now()+600000).toISOString()};
    return r.fulfill({json:persisted});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const trigger=page.getByRole("button",{name:"Dinâmicas da Arena"});
  async function tool(name:string){await trigger.click();await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name,exact:true}).click();}
  await expect(page.getByRole("button",{name:/Ativar projetor/})).toBeEnabled();
  await expect.poll(()=>timerReads).toBe(1);
  await expect(page.getByText("Sincronização parcial",{exact:true})).toBeVisible();
  await tool("Timer");
  const timer=page.getByRole("dialog",{name:"Timer"});
  await expect(timer.getByRole("alert")).toContainText("Não foi possível confirmar o temporizador");
  await expect(timer.getByRole("button",{name:"Iniciar agora"})).toHaveCount(0);
  failTimerRead=false;
  await timer.getByRole("button",{name:"Sincronizar Timer"}).click();
  await expect(timer.getByRole("button",{name:"Iniciar agora"})).toBeEnabled();
  await timer.getByLabel("Abrir em tela cheia ao iniciar").uncheck();
  await timer.getByRole("button",{name:"Iniciar agora"}).click();
  await expect(timer.getByRole("button",{name:"Iniciar",exact:true})).toBeEnabled();
  await expect(timer.getByRole("button",{name:"Iniciar agora"})).toHaveCount(0);
  await expect(timer.getByRole("alert")).toContainText("Início não confirmado");
  expect(creates).toBe(1);expect(starts).toBe(1);expect(timerReads).toBe(3);
  allowStartFailure=false;
  await timer.getByRole("button",{name:"Iniciar",exact:true}).click();
  await expect(timer.getByRole("button",{name:"Pausar",exact:true})).toBeEnabled();
  expect(creates).toBe(1);expect(starts).toBe(2);
  await page.keyboard.press("Escape");
  await expect(timer).toHaveCount(0);
  await tool("Buzzer");
  await expect(page.getByText("Estado da dinâmica não confirmado",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Sincronizar dinâmica"}).click();
  await expect.poll(()=>buzzerReads).toBe(2);
  await expect.poll(()=>timerReads).toBe(4);
  await expect.poll(()=>Boolean(emit)).toBe(true);
  emit!({type:"BUZZER_STATE",sessionId:id,occurredAt:new Date().toISOString(),payload:{status:"OPEN",presses:[{id:"press-qa",studentId:"33333333-3333-4333-8333-333333333333",name:"Evento mais recente",displayName:"Evento mais recente",position:1,receivedAt:stamp}]}});
  await expect(page.locator(".buzzer-podium-list")).toContainText("Evento mais recente");
  const oldResponse=page.waitForResponse(r=>r.url().endsWith("/buzzer")&&r.status()===200);
  releaseBuzzer();await oldResponse;
  await expect(page.locator(".buzzer-orb")).toHaveClass(/open/);
  await expect(page.locator(".buzzer-podium-list")).toContainText("Evento mais recente");
  await expect(page.getByText("Sincronização parcial",{exact:true})).toHaveCount(0);
  await tool("Timer");
  await expect(timer.getByRole("button",{name:"Pausar",exact:true})).toBeEnabled();
  expect(timerReads).toBe(4);expect(creates).toBe(1);expect(starts).toBe(2);
});

test("Arena I05.4: projector pending is scoped to the current access code", async ({page})=>{
  const classroom=await mockLiveGestureSession(page);
  const id="22222222-2222-4222-8222-222222222222";
  await page.addInitScript(()=>{window.open=(()=>null) as typeof window.open;});
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  await page.route("**/api/sessions/"+id+"/join-code/rotate",r=>r.fulfill({json:{code:"QA5678",expiresAt:"2099-01-01T00:00:00Z"}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const projector=page.getByRole("button",{name:/Ativar projetor/});
  await expect(projector).toBeEnabled();await projector.click();
  await expect(page.getByRole("button",{name:"Conectando projetor"})).toBeDisabled();
  const trigger=page.getByRole("button",{name:"Dinâmicas da Arena"});
  await trigger.click();await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Presença e acesso",exact:true}).click();
  const access=page.getByRole("dialog",{name:"Presença e acesso"});
  await access.getByRole("button",{name:"Gerar novo código"}).click();
  await expect(access.getByText("QA5678",{exact:true})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(projector).toBeEnabled();
});

test("Arena I05.4: reconnect preserves an unpublished poll draft while blocking unconfirmed controls", async ({page,allowedBrowserErrors})=>{
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  const classroom=await mockLiveGestureSession(page);
  const id="22222222-2222-4222-8222-222222222222";
  let fail=false, reads=0, disconnect:(()=>void)|undefined;
  await page.routeWebSocket(/\/ws\/sessions?\//,socket=>{
    disconnect=()=>socket.close();
    socket.onMessage(raw=>{if(JSON.parse(String(raw)).type==="PING")socket.send(JSON.stringify({type:"PONG"}));});
  });
  await page.route("**/api/sessions/"+id+"/poll",r=>{reads++;return r.fulfill(fail?{status:503,json:{message:"Enquete indisponível"}}:{json:{round:null}});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
  await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Enquete",exact:true}).click();
  const question=page.getByRole("textbox",{name:"Pergunta",exact:true});
  await question.fill("Rascunho preservado na reconexão");
  await expect.poll(()=>Boolean(disconnect)).toBe(true);
  fail=true;disconnect!();
  await expect.poll(()=>reads).toBeGreaterThanOrEqual(2);
  await expect(page.getByText("Estado da dinâmica não confirmado",{exact:true})).toBeVisible();
  await expect(question).toBeHidden();
  fail=false;
  await page.getByRole("button",{name:"Sincronizar dinâmica"}).click();
  await expect(question).toBeVisible();
  await expect(question).toHaveValue("Rascunho preservado na reconexão");
});

test("Transversal I05.6: menu keyboard exit, modal background isolation and mandatory reauthentication", async ({page})=>{
  const classroom=await mockTeacher(page);
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  await page.route("**/api/auth/login",r=>r.fulfill({json:{username:"Professor de teste",role:"TEACHER"}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=turma&turma="+classroom.id+"&aba=atividades");
  const importer=page.getByRole("button",{name:"Importar",exact:true});
  await importer.focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menuitem",{name:/Colar JSON/})).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Copiar de outra turma"})).toBeFocused();
  await importer.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem",{name:/Importar arquivo/})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(importer).toBeFocused();
  await importer.click();
  await page.getByRole("menuitem",{name:/Colar JSON/}).click();
  const modal=page.getByRole("dialog",{name:"Colar JSON da atividade"});
  await expect(modal).toBeVisible();
  expect(await importer.evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
  await modal.evaluate(el=>{(el as HTMLElement).focus();});
  await page.keyboard.press("Shift+Tab");
  expect(await modal.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  for(let i=0;i<8;i++){
    await page.keyboard.press("Tab");
    expect(await modal.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  }
  const input=modal.getByRole("textbox");
  await input.fill("{\"draft\":true}");
  await page.evaluate(()=>window.dispatchEvent(new Event("arena-auth-required")));
  const login=page.getByRole("dialog",{name:"Entre de novo para continuar"});
  await expect(login).toBeVisible();
  const username=login.getByLabel("Usuário");
  await expect(username).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(login).toBeVisible();
  expect(await modal.evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
  await username.fill("qa");
  await login.getByLabel("Senha",{exact:true}).fill("senha-qa");
  await login.getByRole("button",{name:"Entrar",exact:true}).click();
  await expect(login).toHaveCount(0);
  await expect(modal).toBeVisible();
  await expect(input).toHaveValue("{\"draft\":true}");
  expect(await modal.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await expect(importer).toBeFocused();
  expect(await importer.evaluate(el=>Boolean(el.closest('[inert]')))).toBe(false);
});

test("Transversal I05.6: Timer nested overlay owns Escape and preserves the drawer", async ({page})=>{
  const classroom=await mockLiveGestureSession(page);
  const id="22222222-2222-4222-8222-222222222222",stamp=new Date().toISOString();
  await page.route("**/api/sessions/"+id+"/timers",r=>r.fulfill({json:[{id:"timer-qa",sessionId:id,title:"Timer QA",status:"READY",durationSeconds:600,remainingSeconds:600,createdAt:stamp,updatedAt:stamp}]}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
  await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Timer",exact:true}).click();
  const drawer=page.getByRole("dialog",{name:"Timer",exact:true});
  const full=drawer.getByRole("button",{name:/Tela cheia/});
  await expect(full).toBeVisible();
  await full.click();
  const overlay=page.getByRole("dialog",{name:"Temporizador Timer QA"});
  await expect(overlay).toBeVisible();
  await expect(overlay.getByRole("button",{name:"Minimizar temporizador"})).toBeFocused();
  for(let i=0;i<8;i++){
    await page.keyboard.press("Tab");
    expect(await overlay.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0);
  await expect(drawer).toBeVisible();
  await expect(full).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  expect(await page.locator("body").evaluate(el=>el.style.overflow)).not.toBe("hidden");
});

test("Transversal I05.6: sharing cannot close or duplicate its one-time link while generation is pending",async({page,allowedBrowserErrors})=>{
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  await mockTeacher(page);
  const stamp="2026-12-06T00:00:00Z";
  const resource={id:"r-share-qa",title:"Material compartilhável QA",summary:"Descrição de teste",subject:"Tecnologia",tags:[],language:"pt-BR",sourceType:"MANUAL",format:"MARKDOWN",revision:1,updatedAt:stamp,createdAt:stamp,archivedAt:null,outline:[],body:"# Material QA"};
  await page.route("**/api/teacher/capabilities",r=>r.fulfill({json:{classroomHub:false,librarySharing:true,interactive:false}}));
  await page.route(/\/api\/library\/resources(?:\?|$)/,r=>r.fulfill({json:[resource]}));
  await page.route("**/api/library/resources/facets",r=>r.fulfill({json:{subjects:[],tags:[],languages:[]}}));
  await page.route("**/api/library/resources/r-share-qa/usage",r=>r.fulfill({json:{resourceId:resource.id,currentRevision:1,journeys:[]}}));
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  let writes=0,release:()=>void=()=>{};
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/api/library/resources/r-share-qa/shares",async r=>{
    if(r.request().method()==="GET")return r.fulfill({json:[]});
    writes++;await gate;
    return r.fulfill({json:{id:"share-qa",permission:"VIEW",label:null,createdAt:stamp,expiresAt:"2026-12-20T00:00:00Z",revision:1,token:"qa-token",path:"/learn/library/shared#qa-token"}});
  });
  await page.route("**/api/library/shares/qr",r=>r.fulfill({status:503,json:{message:"QR indisponível"}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach");
  await page.getByRole("navigation",{name:"Navegação global"}).getByRole("button",{name:"Biblioteca"}).click();
  await page.getByRole("button",{name:/Material compartilhável QA.*Descrição de teste/}).click();
  const opener=page.getByRole("button",{name:/Ações do material/});
  await opener.click();await page.getByTestId("library-share-open").click();
  const dialog=page.getByTestId("library-share-dialog");
  await expect(dialog).toBeVisible();
  const generate=dialog.getByRole("button",{name:"Gerar link"});
  await generate.click();
  await expect.poll(()=>writes).toBe(1);
  await expect(dialog.getByRole("button",{name:"Fechar compartilhamento"})).toBeDisabled();
  await expect(dialog.getByRole("button",{name:"Cancelar",exact:true})).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  await expect(dialog.getByRole("button",{name:"Gerando..."})).toBeDisabled();
  release();
  await expect(dialog.getByTestId("library-share-link")).toHaveValue(/qa-token$/);
  await expect(dialog.getByRole("button",{name:"Fechar compartilhamento"})).toBeEnabled();
  expect(writes).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("Transversal I05.6: session preference waits for verification after an ambiguous write",async({page,allowedBrowserErrors})=>{
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/);
  await mockTeacher(page);
  await page.route("**/api/auth/csrf",r=>r.fulfill({json:{token:"qa-csrf"}}));
  await page.route("**/api/integrations/microsoft/readiness",r=>r.fulfill({json:{delegatedOAuthConfigured:false,applicationCredentialsConfigured:false}}));
  await page.route("**/api/integrations/notion/readiness",r=>r.fulfill({json:{configured:false}}));
  await page.route("**/api/health/ready",r=>r.fulfill({json:{status:"UP",database:"UP",version:"0.14.0",buildSha:"qa"}}));
  let reads=0,writes=0,minutes=60;
  await page.route("**/api/teacher/preferences",r=>{
    if(r.request().method()==="GET"){reads++;return r.fulfill({json:{sessionTimeoutMinutes:minutes,defaultSessionTimeoutMinutes:60}});}
    writes++;minutes=r.request().postDataJSON().sessionTimeoutMinutes;
    return r.fulfill({status:503,json:{message:"Resposta perdida"}});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach");
  await page.getByRole("button",{name:"Abrir menu do professor"}).click();
  await page.getByRole("menuitem",{name:"Configurações",exact:true}).click();
  const preference=page.getByLabel("Encerrar o acesso após inatividade");
  await expect(preference).toHaveValue("60");
  await preference.selectOption("120");
  await expect(preference).toBeDisabled();
  await expect(page.getByText("Não foi possível confirmar a alteração. Consulte a preferência atual antes de tentar novamente.",{exact:true})).toBeVisible();
  expect(writes).toBe(1);expect(reads).toBe(1);
  await page.getByRole("button",{name:"Consultar preferência novamente"}).click();
  await expect(preference).toHaveValue("120");
  await expect(preference).toBeEnabled();
  expect(writes).toBe(1);expect(reads).toBe(2);
});

test("I09: compact journey entry, unified import and review retention", async ({ page }) => {
  const classroom = await mockTeacher(page);
  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { token: "qa-csrf" } }));
  const requests: Record<string, unknown>[] = [];
  let fileRequests = 0;
  const draftFor = (source: string, body = "# Aula\n\n## Módulo\n\n### Conteúdo\nTexto") => ({
    title: "Aula", description: "Material para revisão", source, sourceLabel: "Teste",
    sections: [{ title: "Módulo", description: null, items: [{ title: "Conteúdo", description: null, type: "CONTENT", body, sourceUrl: null }] }],
  });
  await page.route("**/api/content-ingestion/capabilities", route => route.fulfill({ json: { aiConfigured: false, templates: ["SEQUENCE"], directTextSources: ["MARKDOWN", "TEXT"], supportedFileExtensions: ["MD", "PDF"], externalUrlSupported: true, notionLinkSupported: true } }));
  await page.route("**/api/library/ingestion/capabilities", route => route.fulfill({ json: { notionConfigured: false } }));
  await page.route("**/api/integrations/notion/readiness", route => route.fulfill({ json: { delegatedOAuthConfigured: false } }));
  await page.route("**/api/content-ingestion/preview", route => {
    const data = route.request().postDataJSON();
    requests.push(data);
    return route.fulfill({ json: draftFor(data.source, data.content) });
  });
  await page.route("**/api/content-ingestion/file-preview", route => {
    fileRequests++;
    return route.fulfill({ json: draftFor("FILE") });
  });
  await page.goto("/teach?tela=turma&turma=" + classroom.id + "&aba=jornadas");
  await page.getByRole("button", { name: "+ Nova jornada" }).click();
  const entry = page.getByTestId("journey-start-options");
  await expect(entry.getByRole("button")).toHaveCount(3);
  await expect(entry.getByRole("button", { name: /Criar com IA/ })).toHaveCount(0);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await entry.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    for (const action of await entry.getByRole("button").all()) {
      expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  }
  await page.getByRole("button", { name: /Importar material/ }).click();
  const screen = page.getByRole("region", { name: "Importar material" });
  await expect(screen.getByLabel("Organização do material")).not.toBeVisible();
  await expect(screen.getByLabel("Cole seu material")).toBeVisible();
  const paste = screen.getByLabel("Cole seu material");
  const md = "# Aula\n\n## Módulo\n\n### Conteúdo\nTexto";
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
      expect(await screen.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
  }
  await paste.fill(md);
  await expect(screen.getByText(/Markdown reconhecido/)).toBeVisible();
  await screen.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Revise a estrutura sugerida" })).toBeVisible();
  expect(requests[0]).toMatchObject({ source: "MARKDOWN", content: md, importOrganization: "AUTO", classroomId: classroom.id });
  await page.getByLabel("Título da jornada sugerida").fill("Título revisado");
  await page.getByRole("button", { name: "Refazer" }).click();
  await expect(paste).toHaveValue(md);
  await page.getByRole("button", { name: "Retomar revisão" }).click();
  await expect(page.getByLabel("Título da jornada sugerida")).toHaveValue("Título revisado");
  await page.getByRole("button", { name: "Refazer" }).click();
  await paste.fill("https://example.org/aula");
  await expect(screen.getByText(/Link reconhecido/)).toBeVisible();
  page.once("dialog", d => d.accept());
  await screen.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Revise a estrutura sugerida" })).toBeVisible();
  expect(requests[1]).toMatchObject({ source: "URL", sourceUrl: "https://example.org/aula" });
  expect(requests[1]).not.toHaveProperty("importOrganization");
  await page.getByRole("button", { name: "Refazer" }).click();
  await paste.fill("https://www.notion.so/123");
  await expect(screen.getByText(/Página do Notion reconhecida/)).toBeVisible();
  page.once("dialog", d => d.accept());
  await screen.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Revise a estrutura sugerida" })).toBeVisible();
  expect(requests[2]).toMatchObject({ source: "NOTION", sourceUrl: "https://www.notion.so/123", importOrganization: "AUTO" });
  await page.getByRole("button", { name: "Refazer" }).click();
  await screen.getByText("Opções de importação", { exact: true }).click();
  await screen.getByLabel("Organização do material").selectOption("CUSTOM");
  page.once("dialog", d => d.accept());
  await screen.locator('input[type="file"]').setInputFiles({ name: "aula.md", mimeType: "text/markdown", buffer: Buffer.from(md) });
  await expect(page.getByRole("heading", { name: "Revise a estrutura sugerida" })).toBeVisible();
  expect(fileRequests).toBe(1);
  await page.getByRole("button", { name: "Refazer" }).click();
  await expect(screen.getByText("aula.md", { exact: true })).toBeVisible();
});

test("I09: blank editor exposes models and gates AI by capability", async ({ page }) => {
  const classroom = await mockTeacher(page);
  let aiConfigured = false;
  await page.route("**/api/content-ingestion/capabilities", route => route.fulfill({ json: { aiConfigured, templates: ["SEQUENCE"], directTextSources: [], supportedFileExtensions: [], externalUrlSupported: true, notionLinkSupported: true } }));
  await page.route("**/api/library/ingestion/capabilities", route => route.fulfill({ json: { notionConfigured: false } }));
  await page.route("**/api/integrations/notion/readiness", route => route.fulfill({ json: { delegatedOAuthConfigured: false } }));
  await page.goto("/teach?tela=turma&turma=" + classroom.id + "&aba=jornadas");
  await page.getByRole("button", { name: "+ Nova jornada" }).click();
  await page.getByRole("button", { name: /^Criar jornada/ }).click();
  await expect(page.getByRole("heading", { name: "Nova jornada", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Usar um modelo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar com IA", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Usar um modelo" }).click();
  await expect(page.getByRole("heading", { name: "Usar um modelo" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Sequência de estudo/ })).toBeVisible();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nova jornada", exact: true })).toBeVisible();
  // A different capability response must be honored after reopening the screen.
  aiConfigured = true;
  await page.reload();
  await page.getByRole("button", { name: "+ Nova jornada" }).click();
  await page.getByRole("button", { name: /^Criar jornada/ }).click();
  await expect(page.getByRole("button", { name: "Criar com IA", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Criar com IA", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Criar com IA" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gerar rascunho" })).toBeDisabled();
});

test("I10.1: mobile operational controls, compact settings, and safe confirmation", async ({page, allowedBrowserErrors}, testInfo) => {
  allowedBrowserErrors.push(/Failed to load resource: the server responded with a status of 503/);
  const classroom = await mockLiveGestureSession(page);
  const id="22222222-2222-4222-8222-222222222222";
  const session={id,classroomId:classroom.id,classroomName:classroom.name,title:"Sessão QA",status:"ACTIVE",startedAt:new Date().toISOString(),endedAt:null};
  let posts=0, reads=0, reconcileMode="unknown";
  const policy="ROUND_ROBIN_SHUFFLED";
  await page.route("**/api/auth/csrf",route=>route.fulfill({json:{token:"qa-csrf"}}));
  await page.route("**/api/sessions/"+id,route=>{
    reads++;
    return reconcileMode==="unknown"&&posts>0 ? route.fulfill({status:503}) : route.fulfill({json:session});
  });
  await page.route("**/api/sessions/"+id+"/finish",async route=>{
    posts++;
    await new Promise(resolve=>setTimeout(resolve,350));
    return route.fulfill({status:503});
  });
  const drawState=()=>({sessionId:id,policy,roundNumber:1,revision:1,calledUniqueCount:0,confirmedCount:0,passedCount:0,voidedCount:0,presentCount:1,eligibleCurrentRoundCount:1,canStartNextRound:false,currentAttempt:null,history:[]});
  await page.route("**/api/sessions/"+id+"/draw-attempts/state",route=>route.fulfill({json:drawState()}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const stop=page.getByRole("button",{name:"Encerrar sessão da Arena",exact:true});
  const selector=page.getByRole("button",{name:"Dinâmicas da Arena"});
  const settings=page.getByRole("button",{name:"Ajustes do sorteio",exact:true});
  const draw=page.getByRole("button",{name:"Sortear participante",exact:true});
  const projector=page.getByRole("button",{name:"Ativar projetor"});
  await expect(draw).toBeVisible();
  await expect(draw).toHaveAccessibleDescription("0 de 1 chamados nesta rodada");
  await expect(selector).toHaveText("Sorteio da turma");
  await expect(projector.locator(".arena-projector-toggle-label")).toHaveText("Projeção");
  await expect(projector.locator(".arena-projector-toggle-state")).toHaveAttribute("data-state","inactive");
  for(const width of [320,375,390,430,768,769,1024,1440,1920]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      if(width<=768){
        const [a,b,c,d]=await Promise.all([selector.boundingBox(),settings.boundingBox(),stop.boundingBox(),projector.boundingBox()]);
        expect(Math.abs(a!.height-b!.height)).toBeLessThanOrEqual(1);
        expect(a!.x).toBeCloseTo(width<=430?13:17,0);
        expect(Math.abs(c!.height-d!.height)).toBeLessThanOrEqual(1);
        expect(c!.width).toBeGreaterThanOrEqual(44);
        expect(c!.height).toBeGreaterThanOrEqual(44);
        expect(a!.y).toBeGreaterThan(d!.y+d!.height);
        expect(a!.x).toBeCloseTo(width<=430?13:17,0);
        expect(a!.height).toBeGreaterThanOrEqual(60);
        expect(Math.abs(a!.x+a!.width-b!.x)).toBeLessThanOrEqual(1);
        await expect(settings.locator('[data-interface-symbol="expand"]')).toHaveCount(0);
      }else{
        await expect(stop).toHaveCount(0);
        await expect(page.getByRole("button",{name:"Encerrar sessão",exact:true})).toBeVisible();
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({width:390,height:844});
  await settings.click();
  const panel=page.getByRole("region",{name:"Ajustes do sorteio"});
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("Critério")).toHaveValue(policy);
  await expect(panel.getByLabel("Apresentação")).toHaveValue("grid-spotlight");
  expect((await panel.boundingBox())!.height).toBeLessThan(260);
  await expect(panel.getByText("Entenda as regras")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(settings).toBeFocused();
  await page.screenshot({path:testInfo.outputPath("i101-mobile.png")});
  await stop.click();
  const dialog=page.getByRole("dialog",{name:"Encerrar sessão da Arena?"});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Cancelar",exact:true})).toBeFocused();
  expect(posts).toBe(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(stop).toBeFocused();
  expect(posts).toBe(0);
  await stop.click();
  const confirm=dialog.getByRole("button",{name:"Encerrar sessão",exact:true});
  await confirm.click();
  await expect(dialog.getByRole("button",{name:"Encerrando..."})).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Sincronize a sessão");
  expect(posts).toBe(1);
  expect(reads).toBeGreaterThan(0);
  reconcileMode="active";
  await dialog.getByRole("button",{name:"Sincronizar sessão"}).click();
  await expect(dialog.getByRole("alert")).toContainText("continua ativa");
  await expect(confirm).toBeEnabled();
  expect(posts).toBe(1);
  await dialog.getByRole("button",{name:"Cancelar",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(stop).toBeFocused();
  await page.setViewportSize({width:1440,height:900});
  await page.getByRole("button",{name:"Encerrar sessão",exact:true}).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:"Cancelar",exact:true}).click();
  expect(posts).toBe(1);
});

for (const count of [0,1,12,30,100]) {
  test("I10.2: sticky draw dock reserves actual height for "+count+" participants",async({page},testInfo)=>{
    const classroom=await mockLiveGestureSession(page,count);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/teach?tela=arena&turma="+classroom.id);
    const dock=page.getByTestId("arena-draw-dock");
    const cards=page.getByTestId("participant-card");
    await expect(dock).toBeVisible();
    await expect(cards).toHaveCount(count);
    await expect(page.getByRole("button",{name:"Sortear participante",exact:true})).toHaveCount(1);
    for(const size of [{width:320,height:568},{width:390,height:844},{width:768,height:900},{width:667,height:375}]){
      await page.setViewportSize(size);
      await page.evaluate(()=>window.scrollTo(0,0));
      await expect.poll(async()=>{const b=await dock.boundingBox();return Math.abs(b!.y+b!.height-size.height);}).toBeLessThanOrEqual(1);
      await expect.poll(()=>dock.evaluate(el=>{
        const section=el.closest<HTMLElement>('[data-testid="participant-selection-experience"]')!;
        return Math.abs(parseFloat(getComputedStyle(section).getPropertyValue("--draw-dock-height"))-el.getBoundingClientRect().height);
      })).toBeLessThanOrEqual(1);
      const initial=await dock.boundingBox();
      if(count){
        await cards.last().evaluate(el=>el.scrollIntoView({block:"end"}));
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        await expect.poll(async()=>{
          const end=await cards.last().boundingBox(),fixed=await dock.boundingBox();
          return fixed!.y-end!.y-end!.height;
        }).toBeGreaterThanOrEqual(8);
        const end=await cards.last().boundingBox(), fixed=await dock.boundingBox();
        expect(end!.y).toBeGreaterThanOrEqual(0);
        expect(fixed!.y).toBeCloseTo(initial!.y,0);
        expect(await cards.last().evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width:1440,height:900});
    expect(await dock.evaluate(el=>getComputedStyle(el).position)).not.toBe("fixed");
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:testInfo.outputPath("i102-dock-"+count+".png")});
    if(count===0) await expect(dock.getByRole("button")).toBeDisabled();
  });
}

test("I10.2: global Timer opens existing panel without mutation",async({page})=>{
  const classroom=await mockLiveGestureSession(page,12);
  const id="22222222-2222-4222-8222-222222222222", stamp=new Date().toISOString();
  let posts=0;
  const timer={id:"timer-i102",sessionId:id,title:"Timer QA",status:"RUNNING",durationSeconds:300,remainingSeconds:300,createdAt:stamp,updatedAt:stamp,endsAt:new Date(Date.now()+300000).toISOString()};
  await page.route("**/api/sessions/"+id+"/timers",r=>{if(r.request().method()!=="GET")posts++;return r.fulfill({json:[timer]});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/teach?tela=arena&turma="+classroom.id);
  const shortcut=page.getByRole("button",{name:/Abrir Timer/});
  await expect(shortcut).toHaveCount(1);
  await expect(shortcut).toHaveAttribute("data-state","RUNNING");
  for(const width of [320,390,768,769,1024,1440]){
    await page.setViewportSize({width,height:844});
    const projector=page.getByRole("button",{name:"Ativar projetor"});
    const stop=page.getByRole("button",{name:width<=768?"Encerrar sessão da Arena":"Encerrar sessão",exact:true});
    await expect(shortcut).toHaveCount(1);
    await expect(projector).toBeVisible();
    await expect(stop).toBeVisible();
    const [t,p,s]=await Promise.all([shortcut.boundingBox(),projector.boundingBox(),stop.boundingBox()]);
    expect(t!.x+t!.width).toBeLessThanOrEqual(p!.x+1);
    expect(p!.x+p!.width).toBeLessThanOrEqual(s!.x+1);
    expect(Math.abs(t!.y+t!.height/2-p!.y-p!.height/2)).toBeLessThanOrEqual(2);
    expect(t!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({width:390,height:844});
  const before=await shortcut.innerText();
  await expect.poll(()=>shortcut.innerText()).not.toBe(before);
  await shortcut.click();
  const panel=page.getByRole("dialog",{name:"Timer",exact:true});
  await expect(panel).toBeVisible();
  expect(posts).toBe(0);
  await panel.getByRole("button",{name:"Fechar ferramenta"}).click();
  await expect(panel).toHaveCount(0);
  await expect(shortcut).toHaveAttribute("data-state","RUNNING");
  await page.getByRole("button",{name:"Dinâmicas da Arena"}).click();
  await page.getByRole("dialog",{name:"Menu da Arena"}).getByRole("button",{name:"Enquete",exact:true}).click();
  await expect(page.getByTestId("arena-draw-dock")).toHaveCount(0);
  await expect(shortcut).toHaveAttribute("data-state","RUNNING");
  await page.setViewportSize({width:1440,height:900});
  await expect(shortcut).toHaveCount(1);
  await shortcut.click();
  await expect(panel).toBeVisible();
  expect(posts).toBe(0);
});
