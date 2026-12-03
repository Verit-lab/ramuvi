import { expect, test } from "./fixtures";

const api = process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";
const username = process.env.E2E_TEACHER_USERNAME ?? "professor";
const password = process.env.E2E_TEACHER_PASSWORD ?? "arena-dev-change-me";

// This suite only runs against an explicitly enabled, disposable stack.
test("v0.13.4 I4: import, literal rendering, local transitions, revision isolation", async ({ page }) => {
  test.setTimeout(120_000);
  const csrf = await page.request.get(api + "/api/auth/csrf");
  expect(csrf.ok()).toBe(true);
  const { token } = await csrf.json() as { token: string };
  const login = await page.request.post(api + "/api/auth/login", {
    headers: { "X-XSRF-TOKEN": token }, data: { username, password },
  });
  expect(login.ok()).toBe(true);
  const capabilities = await page.request.get(api + "/api/teacher/capabilities");
  expect(capabilities.ok()).toBe(true);
  const enabled = (await capabilities.json()).interactive === true;
  if (process.env.E2E_INTERACTIVE_ENABLED !== "true") {
    test.skip(!enabled, "Interactive Library flag is OFF in this stack");
  }
  expect(enabled).toBe(true);
  await page.goto("/teach");
  await expect(page.getByRole("heading", { name: "Turmas", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Navegação global" }).getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Recursos interativos" }).click();
  await expect(page.getByRole("heading", { name: "Recursos interativos" })).toBeVisible();
  const editor = page.getByLabel("Documento JSON");
  const title = "Simulador E2E " + Date.now().toString(36);
  const literal = '<img src="/api/interactive-canary" onerror="alert(1)">';
  const data = {
    version: 1, title, states: [
      { id: "capacity", kind: "integer", min: 0, max: 100, initial: 50 },
      { id: "active", kind: "boolean", initial: false },
      { id: "mode", kind: "choice", initial: "normal", options: [{ id: "normal", label: "Normal" }, { id: "eco", label: "Econômico" }] },
    ],
    components: [
      { id: "literal", kind: "text", text: literal },
      { id: "capacity", kind: "range", state: "capacity", label: "Capacidade" },
      { id: "active", kind: "checkbox", state: "active", label: "Ativo" },
      { id: "mode", kind: "select", state: "mode", label: "Modo" },
      { id: "value", kind: "value", state: "capacity", label: "Valor atual" },
      { id: "raise", kind: "button", label: "Aumentar", action: { kind: "step", state: "capacity", delta: 10 } },
    ],
  };
  await editor.fill(JSON.stringify({ ...data, script: "synthetic" }));
  await page.getByRole("button", { name: "Validar e importar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Recurso interativo inválido" })).toBeVisible();
  await editor.fill(JSON.stringify(data));
  await page.getByRole("button", { name: "Validar e importar" }).click();
  await expect(page.getByRole("heading", { name: "Revisão 1" })).toBeVisible();
  // Fixture uses the teacher API to pin the same original in two draft stages.
  const freshToken = (await (await page.request.get(api + "/api/auth/csrf")).json()).token;
  const headers = { "X-XSRF-TOKEN": freshToken };
  const duplicate = await page.request.post(api + "/api/library/interactive", { headers, data });
  expect(duplicate.status()).toBe(200);
  const resourceId = (await duplicate.json()).resourceId as string;
  const classroomResponse = await page.request.post(api + "/api/classrooms", { headers, data: { name: title + " turma", code: null } });
  expect(classroomResponse.ok()).toBe(true);
  const classroomId = (await classroomResponse.json()).id;
  const placements: { journeyId: string; stageId: string; name: string }[] = [];
  for (const suffix of ["A", "B"]) {
    const name = title + " Jornada " + suffix;
    const response = await page.request.post(api + "/api/journeys", {
      headers, data: { classroomId, title: name, stages: [{ title: "Etapa", itemType: "CONTENT", unlockRule: "IMMEDIATE", completionRule: "MANUAL" }] },
    });
    expect(response.ok()).toBe(true);
    const journey = await response.json();
    const stageId = journey.stages[0].id;
    const path = api + "/api/journeys/" + journey.id + "/stages/" + stageId + "/interactive";
    const initial = await page.request.get(path);
    expect(initial.ok()).toBe(true);
    const bound = await page.request.put(path, { headers, data: {
      expectedUpdatedAt: (await initial.json()).updatedAt,
      bindings: [{ slot: "main", resourceId, revision: 1 }],
    } });
    expect(bound.ok()).toBe(true);
    placements.push({ journeyId: journey.id, stageId, name });
  }
  let canaryRequests = 0;
  page.on("request", req => { if (req.url().includes("/api/interactive-canary")) canaryRequests++; });
  await page.getByRole("button", { name: "Abrir prévia" }).click();
  const renderer = page.getByRole("region", { name: title });
  await expect(renderer.getByText(literal, { exact: true })).toBeVisible();
  await expect(renderer.locator("img, iframe, script, a")).toHaveCount(0);
  const slider = renderer.getByRole("slider", { name: "Capacidade" });
  await expect(slider).toHaveValue("50");
  await renderer.getByRole("button", { name: "Aumentar" }).click();
  await expect(slider).toHaveValue("60");
  await renderer.getByRole("checkbox", { name: "Ativo" }).check();
  await renderer.getByRole("combobox", { name: "Modo" }).selectOption("eco");
  await renderer.getByRole("button", { name: "Reiniciar interação" }).click();
  await expect(slider).toHaveValue("50");
  await expect(renderer.getByRole("checkbox", { name: "Ativo" })).not.toBeChecked();
  await expect(renderer.getByRole("combobox", { name: "Modo" })).toHaveValue("normal");
  expect(canaryRequests).toBe(0);

  const revised = { ...data, title: title + " revisado" };
  await editor.fill(JSON.stringify(revised));
  await expect(page.getByRole("button", { name: "Abrir prévia" })).toBeDisabled();
  await page.getByRole("button", { name: "Salvar nova revisão" }).click();
  await expect(page.getByRole("heading", { name: "Revisão 2" })).toBeVisible();
  await page.getByRole("button", { name: "Abrir prévia" }).click();
  await expect(page.getByRole("region", { name: revised.title })).toBeVisible();
  await expect(page.getByRole("region", { name: revised.title }).getByRole("slider")).toHaveValue("50");
  const usage = page.getByRole("region", { name: "Uso nas Jornadas" });
  await expect(usage.getByText("Atualização disponível", { exact: true })).toHaveCount(2);
  const first = usage.getByRole("checkbox", { name: new RegExp(placements[0].name) });
  await first.check();
  page.once("dialog", dialog => dialog.accept());
  await usage.getByRole("button", { name: "Atualizar selecionados (1)" }).click();
  await expect(usage.getByText("1 vínculo(s) atualizado(s).")).toBeVisible();
  await expect(usage.getByText("Atualização disponível", { exact: true })).toHaveCount(1);
  const remaining = usage.getByRole("checkbox", { name: new RegExp(placements[1].name) });
  await remaining.check();
  page.once("dialog", dialog => dialog.accept());
  await usage.getByRole("button", { name: "Atualizar selecionados (1)" }).click();
  await expect(usage.getByText("Atualizado", { exact: true })).toHaveCount(2);
  for (const placement of placements) {
    const response = await page.request.get(api + "/api/journeys/" + placement.journeyId + "/stages/" + placement.stageId + "/interactive");
    expect(response.ok()).toBe(true);
    expect((await response.json()).bindings[0].revision).toBe(2);
  }
  await page.getByRole("button", { name: "Arquivar", exact: true }).click();
  await page.getByRole("button", { name: "Arquivados", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(revised.title) }).click();
  await expect(page.getByRole("button", { name: "Restaurar", exact: true })).toBeVisible();
});


test("v0.13.4 I5.2: teacher composes independent and hybrid stages from the Library", async ({page}) => {
  test.setTimeout(120_000);
  const csrf = await page.request.get(api + "/api/auth/csrf");
  const login = await page.request.post(api + "/api/auth/login", {headers: {"X-XSRF-TOKEN": (await csrf.json()).token},data:{username,password}});
  expect(login.ok()).toBe(true);
  const capabilities = await page.request.get(api + "/api/teacher/capabilities");
  const enabled = (await capabilities.json()).interactive === true;
  if (process.env.E2E_INTERACTIVE_ENABLED !== "true") test.skip(!enabled,"Interactive flag OFF");
  expect(enabled).toBe(true);
  const headers = {"X-XSRF-TOKEN": (await (await page.request.get(api + "/api/auth/csrf")).json()).token};
  const stamp = Date.now().toString(36);
  const title = "Composição " + stamp;
  const resource = await page.request.post(api + "/api/library/interactive",{headers,data:{
    version:1,title,states:[{id:"capacity",kind:"integer",min:0,max:100,initial:50}],
    components:[{id:"range",kind:"range",state:"capacity",label:"Capacidade"},{id:"step",kind:"button",label:"Aumentar",action:{kind:"step",state:"capacity",delta:10}}]
  }});
  expect(resource.ok()).toBe(true);
  const resourceId = (await resource.json()).resourceId as string;
  const material = await page.request.post(api + "/api/library/resources",{headers,data:{title:"Teoria "+stamp,body:"# Teoria original",format:"MARKDOWN",sourceType:"MANUAL"}});
  expect(material.ok()).toBe(true);
  const materialId = (await material.json()).id;
  const classroom = await page.request.post(api + "/api/classrooms",{headers,data:{name:"Composição turma "+stamp,code:null}});
  expect(classroom.ok()).toBe(true);
  const classroomId=(await classroom.json()).id;
  const journey = await page.request.post(api + "/api/journeys",{headers,data:{classroomId,title:"Jornada "+stamp,stages:[
    {title:"Independente",itemType:"CONTENT",unlockRule:"IMMEDIATE",completionRule:"MANUAL"},
    {title:"Híbrida",itemType:"CONTENT",unlockRule:"PREVIOUS_STAGE_COMPLETED",completionRule:"MANUAL",learningResourceId:materialId}
  ]}});
  expect(journey.ok()).toBe(true);
  const j=await journey.json();
  await page.goto("/teach?journey="+j.id);
  await expect(page.getByRole("textbox",{name:"Título",exact:true})).toHaveValue("Jornada "+stamp);
  const controls=page.getByRole("button",{name:"Simuladores",exact:true});
  await expect(controls).toHaveCount(2);
  await controls.first().click();
  let dialog=page.getByRole("dialog",{name:"Independente"});
  await dialog.getByLabel("Simulador da Biblioteca").selectOption(resourceId);
  await dialog.getByRole("button",{name:"Ver simulador",exact:true}).click();
  await expect(dialog.getByRole("region",{name:title})).toBeVisible();
  await dialog.getByRole("button",{name:"Inserir simulador"}).click();
  await dialog.getByRole("button",{name:"Salvar composição"}).click();
  await expect(dialog.getByText("Composição salva.",{exact:false})).toBeVisible();
  await dialog.getByRole("button",{name:"Prévia da composição salva"}).click();
  await expect(dialog.getByRole("region",{name:"Prévia da composição"}).getByRole("slider")).toHaveValue("50");
  await dialog.getByRole("button",{name:"Fechar composição"}).click();

  await controls.last().click();
  dialog=page.getByRole("dialog",{name:"Híbrida"});
  await expect(dialog.getByLabel("Markdown da etapa")).toHaveValue("# Teoria original");
  await dialog.getByLabel("Simulador da Biblioteca").selectOption(resourceId);
  await dialog.getByRole("button",{name:"Inserir simulador"}).click();
  await dialog.getByRole("button",{name:"Inserir simulador"}).click();
  await dialog.getByRole("button",{name:"Salvar composição"}).click();
  await expect(dialog.getByText("Composição salva.",{exact:false})).toBeVisible();
  await dialog.getByRole("button",{name:"Prévia da composição salva"}).click();
  const preview=dialog.getByRole("region",{name:"Prévia da composição"});
  await expect(preview.getByRole("heading",{name:"Teoria original"})).toBeVisible();
  const sliders=preview.getByRole("slider");
  await expect(sliders).toHaveCount(2);
  await preview.getByRole("button",{name:"Aumentar"}).first().click();
  await expect(sliders.first()).toHaveValue("60");
  await expect(sliders.last()).toHaveValue("50");
  const source=await page.request.get(api + "/api/library/resources/"+materialId);
  expect(source.ok()).toBe(true);
  expect((await source.json()).body).toBe("# Teoria original");
  await dialog.getByRole("button",{name:"Fechar composição"}).click();
  await page.goto("/learn/journeys/"+j.id+"/content/"+j.stages[1].id+"?preview=teacher");
  await expect(page.getByText("Prévia do professor",{exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Teoria original"})).toBeVisible();
  const contextualSliders=page.getByRole("slider");
  await expect(contextualSliders).toHaveCount(2);
  await page.getByRole("button",{name:"Aumentar"}).first().click();
  await expect(contextualSliders.first()).toHaveValue("60");
  await expect(contextualSliders.last()).toHaveValue("50");
  // Reset is scoped to one instance, including when both use the same pin.
  await page.getByRole("button",{name:"Aumentar"}).last().click();
  await expect(contextualSliders.last()).toHaveValue("60");
  await page.getByRole("button",{name:"Reiniciar interação"}).first().click();
  await expect(contextualSliders.first()).toHaveValue("50");
  await expect(contextualSliders.last()).toHaveValue("60");
  const publication=await page.request.post(api + "/api/journeys/"+j.id+"/publish",{headers});
  // CI runs this scenario in AUTHORING first. The isolated ENABLED run must
  // instead publish successfully; never infer the expected status from the response.
  if (process.env.E2E_INTERACTIVE_PUBLICATION_ENABLED === "true") {
    expect(publication.status()).toBe(200);
    expect((await publication.json()).status).toBe("PUBLISHED");
  } else {
    expect(publication.status()).toBe(409);
  }
});
