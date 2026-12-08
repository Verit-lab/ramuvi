import { expect, test, type Page } from "./fixtures";

test.use({ serviceWorkers: "block" });

async function openSettings(page: Page) {
  await page.route("**/api/auth/session", route => route.fulfill({json:{username:"Professor QA",role:"TEACHER"}}));
  await page.route("**/api/auth/csrf", route => route.fulfill({json:{token:"csrf-qa"}}));
  await page.route("**/api/teacher/capabilities", route => route.fulfill({json:{classroomHub:false,librarySharing:false,interactive:false}}));
  await page.route("**/api/dashboard/bootstrap", route => route.fulfill({json:{classrooms:[],students:[],enrollments:[],sessions:[],sessionParticipants:[],scoreEvents:[],activities:[]}}));
  await page.route("**/api/integrations/connections", route => route.fulfill({json:[]}));
  await page.route("**/api/integrations/microsoft/readiness", route => route.fulfill({json:{provider:"MICROSOFT_TEAMS",applicationCredentialsConfigured:false,delegatedOAuthConfigured:false}}));
  await page.route("**/api/integrations/notion/readiness", route => route.fulfill({json:{provider:"NOTION",delegatedOAuthConfigured:false}}));
  await page.route("**/api/teacher/preferences", route => route.fulfill({json:{sessionTimeoutMinutes:240,defaultSessionTimeoutMinutes:240}}));
  await page.route("**/api/health/ready", route => route.fulfill({json:{status:"UP",database:"UP",version:"0.14.0",buildSha:"qa-build",timestamp:"2026-12-04T12:00:00Z"}}));
}

test("I6.2: preferences recover read failure and reconcile an uncertain save", async ({page,allowedBrowserErrors}) => {
  allowedBrowserErrors.push(/Failed to load resource: (?:the server responded with a status of 503|net::ERR_FAILED)/);
  await openSettings(page);
  let failRead=true, minutes=240, puts=0;
  await page.route("**/api/teacher/preferences",route=>{
    if(route.request().method()==="PUT"){
      puts++;
      expect(route.request().headers()["x-xsrf-token"]).toBe("csrf-qa");
      minutes=route.request().postDataJSON().sessionTimeoutMinutes;
      return route.abort("failed"); // simulated committed mutation; response lost
    }
    return route.fulfill(failRead?{status:503,json:{message:"Consulta indisponível"}}:{json:{sessionTimeoutMinutes:minutes,defaultSessionTimeoutMinutes:240}});
  });
  await page.goto("/teach?tela=configuracoes");
  const section=page.locator("#general-settings-access");
  const select=section.getByRole("combobox",{name:"Encerrar o acesso após inatividade"});
  await expect(section.getByRole("alert")).toContainText("Consulta indisponível");
  await expect(select).toBeDisabled();
  failRead=false;
  await section.getByRole("button",{name:"Consultar preferência novamente"}).click();
  await expect(select).toHaveValue("240");
  await expect(select).toBeEnabled();
  await select.selectOption("120");
  await expect(section.getByRole("alert")).toContainText("Não foi possível confirmar a alteração");
  await expect(select).toBeDisabled();
  expect(puts).toBe(1);
  await section.getByRole("button",{name:"Consultar preferência novamente"}).click();
  await expect(select).toHaveValue("120");
  await expect(select).toBeEnabled();
  await expect(section.getByRole("alert")).toHaveCount(0);
  expect(puts).toBe(1);
});

test("I6.2: integration summary avoids classroom-link lookup and reconciles disconnect",async({page,allowedBrowserErrors})=>{
  allowedBrowserErrors.push(/Failed to load resource: (?:the server responded with a status of 503|net::ERR_FAILED)/);
  await openSettings(page);
  let fail=true, active=true, disconnects=0, links=0;
  // Teacher shell can read links for its own context; count separately after the settings retry.
  await page.route("**/api/integrations/connections/*/classroom-links",route=>{links++;return route.fulfill({json:[]});});
  await page.route("**/api/integrations/connections",route=>route.fulfill({json:[
    {id:"notion-qa",provider:"NOTION",status:active?"ACTIVE":"DISABLED",displayName:"Workspace QA",externalTenantId:null},
    {id:"teams-qa",provider:"MICROSOFT_TEAMS",status:"ACTIVE",displayName:"Teams QA",externalTenantId:"tenant-qa"}
  ]}));
  await page.route("**/api/integrations/microsoft/readiness",route=>route.fulfill(fail?{status:503,json:{message:"Consulta de integrações indisponível"}}:{json:{provider:"MICROSOFT_TEAMS",applicationCredentialsConfigured:false,delegatedOAuthConfigured:false}}));
  await page.route("**/api/integrations/notion/readiness",route=>route.fulfill({json:{provider:"NOTION",delegatedOAuthConfigured:true}}));
  await page.route("**/api/integrations/connections/notion-qa/disable",route=>{
    disconnects++; active=false;
    expect(route.request().method()).toBe("POST");
    return route.abort("failed");
  });
  await page.goto("/teach?tela=configuracoes");
  const section=page.locator("#general-settings-integrations");
  await expect(section.getByRole("alert")).toContainText("Consulta de integrações indisponível");
  const before=links;
  fail=false;
  await section.getByRole("button",{name:"Consultar integrações novamente"}).click();
  const notion=section.locator("article").filter({hasText:"Notion"});
  await expect(notion.getByText("Conectado",{exact:true})).toBeVisible();
  await expect(notion.getByText("Workspace QA")).toBeVisible();
  await expect(section.locator("article").filter({hasText:"Microsoft Teams"}).getByText("Conectado",{exact:true})).toBeVisible();
  expect(links).toBe(before);
  await notion.getByRole("button",{name:"Desconectar",exact:true}).click();
  await expect(section.getByRole("alert")).toContainText("Não foi possível confirmar a desconexão");
  await expect(notion.getByText("Não verificado",{exact:true})).toBeVisible();
  await expect(notion.getByRole("button",{name:"Desconectar",exact:true})).toHaveCount(0);
  expect(disconnects).toBe(1);
  await section.getByRole("button",{name:"Consultar integrações novamente"}).click();
  await expect(notion.getByRole("button",{name:"Conectar Notion"})).toBeVisible();
  expect(disconnects).toBe(1);
});

test("I6.2: health rejects incomplete results and settings retain responsive hierarchy",async({page})=>{
  await openSettings(page);
  let complete=false;
  await page.route("**/api/health/ready",route=>route.fulfill({json:complete?{status:"UP",database:"UP",version:"0.14.0",buildSha:"qa-build",timestamp:"2026-12-04T12:00:00Z"}:{status:"UP"}}));
  await page.goto("/teach?tela=configuracoes");
  const health=page.locator("#general-settings-system");
  await expect(health.getByText("Não foi possível verificar os serviços",{exact:true})).toBeVisible();
  await expect(health.getByText("Não verificado",{exact:true})).toHaveCount(2);
  complete=true;
  await health.getByRole("button",{name:"Verificar novamente"}).click();
  await expect(health.getByText("Serviços disponíveis",{exact:true})).toBeVisible();
  const content=page.locator("#general-settings-content");
  await expect(content.locator(":scope > section")).toHaveCount(6);
  for(const width of [320,390,768,1440,1920]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      expect(await content.locator(":scope > section").evaluateAll(nodes=>nodes.every(n=>Math.abs(n.getBoundingClientRect().width-n.parentElement!.getBoundingClientRect().width)<=1))).toBe(true);
    }
  }
});
