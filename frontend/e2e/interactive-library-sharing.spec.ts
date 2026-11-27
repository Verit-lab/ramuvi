import { expect, test } from "./fixtures";

const api=process.env.E2E_BROWSER_API_URL ?? "http://localhost:8080";

test("I6d: compose a Library material and deliver its frozen simulator through a VIEW link", async ({page,browser})=>{
  test.skip(process.env.E2E_INTERACTIVE_PUBLICATION_ENABLED!=="true","Requires isolated enabled publication stack");
  test.setTimeout(120_000);
  const csrf=await page.request.get(api+"/api/auth/csrf");
  const login=await page.request.post(api+"/api/auth/login",{headers:{"X-XSRF-TOKEN":(await csrf.json()).token},data:{
    username:process.env.E2E_TEACHER_USERNAME??"professor",password:process.env.E2E_TEACHER_PASSWORD??"arena-dev-change-me"
  }});
  expect(login.ok()).toBe(true);
  const headers={"X-XSRF-TOKEN":(await (await page.request.get(api+"/api/auth/csrf")).json()).token};
  const suffix=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const document={version:1,title:"Simulador multimodal "+suffix,states:[{id:"capacity",kind:"integer",min:0,max:100,initial:50}],components:[
    {id:"range",kind:"range",state:"capacity",label:"Capacidade"},{id:"step",kind:"button",label:"Aumentar",action:{kind:"step",state:"capacity",delta:10}}
  ]};
  const created=await page.request.post(api+"/api/library/interactive",{headers,data:document});
  expect(created.ok(),await created.text()).toBe(true);
  const pin=await created.json();
  const title="Material multimodal "+suffix;
  const material=await page.request.post(api+"/api/library/resources",{headers,data:{title,body:"# Conceito\n\nTexto de apoio",format:"MARKDOWN",sourceType:"MANUAL"}});
  expect(material.ok(),await material.text()).toBe(true);
  const id=(await material.json()).id;
  await page.goto("/teach?tela=biblioteca");
  await page.getByRole("button",{name:new RegExp(title)}).first().click();
  await page.getByRole("button",{name:/^Ações do material/}).click();
  await page.getByRole("menuitem",{name:"Compor simuladores"}).click();
  const dialog=page.getByRole("dialog",{name:title});
  await dialog.getByLabel("Simulador da Biblioteca").selectOption(pin.resourceId);
  await dialog.getByRole("button",{name:"Inserir simulador"}).click();
  await dialog.getByRole("button",{name:"Inserir simulador"}).click();
  await dialog.getByRole("button",{name:"Salvar composição"}).click();
  await expect(dialog.getByRole("status").filter({hasText:"Material salvo"})).toBeVisible();
  await dialog.getByRole("button",{name:"Fechar composição"}).click();
  await expect(page.getByRole("slider",{name:"Capacidade"})).toHaveCount(2);
  await page.getByRole("button",{name:/^Ações do material/}).click();
  await page.getByTestId("library-share-open").click();
  await page.getByTestId("library-share-dialog").getByLabel(/Somente visualizar/).check();
  await page.getByTestId("library-share-create").click();
  const link=await page.getByTestId("library-share-link").inputValue();
  const visitor=await browser.newContext();
  try{
    const reader=await visitor.newPage();
    await reader.goto(link);
    const materialView=reader.getByTestId("library-material");
    await expect(materialView).toContainText("Texto de apoio");
    const sliders=materialView.getByRole("slider",{name:"Capacidade"});
    await expect(sliders).toHaveCount(2);
    await expect(sliders.first()).toHaveValue("50");
    await materialView.getByRole("button",{name:"Aumentar",exact:true}).first().click();
    await expect(sliders.first()).toHaveValue("60");
    await expect(sliders.last()).toHaveValue("50");
    const revised=await page.request.put(api+"/api/library/interactive/"+pin.resourceId+"?expectedRevision=1",{headers,data:{...document,title:"Revisão nova "+suffix,states:[{...document.states[0],initial:20}]}});
    expect(revised.ok(),await revised.text()).toBe(true);
    await reader.reload();
    await expect(sliders.first()).toHaveValue("50");
    await expect(sliders.last()).toHaveValue("50");
    await expect(materialView).not.toContainText("Revisão nova "+suffix);
    expect(reader.url()).not.toContain("#acesso=");
    const list=page.getByTestId("library-share-list");
    page.once("dialog",d=>d.accept());
    await list.getByRole("button",{name:"Revogar"}).first().click();
    await expect(list).toContainText("Revogado");
    await reader.reload();
    await expect(reader.getByTestId("library-material")).toHaveCount(0);
    await expect(reader.getByText(/indisponível|expirado|revogado/i).first()).toBeVisible();
  }finally{await visitor.close();}
  expect((await page.request.get(api+"/api/library/resources/"+id+"/interactive")).ok()).toBe(true);
});
