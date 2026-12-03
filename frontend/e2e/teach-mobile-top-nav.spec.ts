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
  await page.route("**/api/integrations/connections", route => route.fulfill({ json: [] }));
  return classroom;
}

test("MOB07: compact top tabs preserve five destinations and content flow", async ({ page }) => {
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
        return { position: getComputedStyle(el).position, top: rect.top, bottom: rect.bottom, headerBottom: header.bottom, contentTop: content.top, overflow: document.documentElement.scrollWidth-innerWidth, items: [...el.querySelectorAll("button")].map(btn => { const b = btn.getBoundingClientRect(); return { text: btn.querySelector("strong")?.textContent, width: b.width, height: b.height, left: b.left, right: b.right }; }) };
      });
      expect(await hero.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe("0px");
      expect(await session.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe("1px");
      expect(geometry.position).not.toBe("fixed");
      expect(geometry.top).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
      expect(geometry.bottom).toBeLessThanOrEqual(geometry.contentTop + 1);
      expect(geometry.overflow, width + " " + theme).toBeLessThanOrEqual(1);
      expect(geometry.items.map(item=>item.text)).toEqual(["Início", "Jornadas", "Atividades", "Alunos", "Arena"]);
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
        const g=glyph.getBoundingClientRect(), title=el.querySelector("h2")!.getBoundingClientRect(), manage=el.querySelector("button")!.getBoundingClientRect();
        const overlaps=(a:DOMRect,b:DOMRect)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
        return {size:g.width, opacity:getComputedStyle(glyph).opacity, overlaps:overlaps(title,manage), pointer:getComputedStyle(glyph).pointerEvents, overflow:document.documentElement.scrollWidth-innerWidth};
      });
      expect(geometry.size).toBeGreaterThanOrEqual(width<=640?72:88);
      expect(geometry.size).toBeLessThanOrEqual(112);
      expect(Number(geometry.opacity)).toBeCloseTo(.07, 2);
      expect(geometry.pointer).toBe("none");
      expect(geometry.overlaps).toBe(false);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      expect(await hero.getByRole("button", {name:"Gerenciar turma"}).evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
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
