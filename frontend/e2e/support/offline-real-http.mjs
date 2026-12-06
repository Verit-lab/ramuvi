// Opt-in test-only browser harness started by SelectiveOfflineBrowserIT.
// The loopback proxy forwards all API requests to the actual Spring HTTP server,
// and all pages/assets to the existing production frontend. No Playwright route mocks.
import { createServer, request as upstreamRequest } from "node:http";
import assert from "node:assert/strict";
import { chromium, request, expect } from "@playwright/test";

let input = "";
for await (const chunk of process.stdin) input += chunk;
const fixture = JSON.parse(input);
for (const value of [fixture.origin, fixture.backend, fixture.frontend]) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/");
}
const origin = new URL(fixture.origin);
const proxy = createServer((incoming, outgoing) => {
  const target = new URL(incoming.url.startsWith("/api/") ? fixture.backend : fixture.frontend);
  const upstream = upstreamRequest({
    hostname: target.hostname, port: target.port, path: incoming.url,
    method: incoming.method, headers: incoming.headers,
  }, response => {
    outgoing.writeHead(response.statusCode, response.headers);
    response.pipe(outgoing);
  });
  upstream.on("error", () => { if (!outgoing.headersSent) outgoing.writeHead(502); outgoing.end(); });
  incoming.pipe(upstream);
});
await new Promise((resolve, reject) => {
  proxy.once("error", reject);
  proxy.listen(Number(origin.port), origin.hostname, resolve);
});
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ baseURL: fixture.origin, serviceWorkers: "allow" });
const teacher = await request.newContext({ baseURL: fixture.origin });
const anonymous = await request.newContext({ baseURL: fixture.origin });
const path = "/api/student-account/study/offline/journeys/" + fixture.journeyId + "/v3";
const secret = "senha-sintetica-offline-browser";
async function csrf(client) {
  const response = await client.get("/api/auth/csrf");
  assert.equal(response.status(), 200);
  return { "X-XSRF-TOKEN": (await response.json()).token };
}
async function ok(response, label) {
  assert.ok(response.ok(), label + ": HTTP " + response.status());
  return response;
}
// Keep worker lifecycle failures bounded and report only non-sensitive state.
async function controlledReader(page, label) {
  const workerState = () => page.evaluate(async () => ({
    controlled: Boolean(navigator.serviceWorker.controller),
    registrations: (await navigator.serviceWorker.getRegistrations()).map(r => ({
      active: r.active?.state ?? null, installing: r.installing?.state ?? null, waiting: r.waiting?.state ?? null,
    })),
    caches: await caches.keys(),
  }));
  try {
    await expect.poll(async () => (await workerState()).controlled, { timeout: 15_000, message: label }).toBe(true);
  } catch (error) {
    console.log("WORKER_CONTROL_FAILED", label, JSON.stringify(await workerState()));
    throw error;
  }
  console.log("WORKER_CONTROL_PASS", label);
}

try {
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(20_000);
  await page.goto("/api/student-oidc/authorization/google");
  await page.waitForURL("**/learn?connected=1");
  const session = await (await ok(await page.request.get("/api/student-account/session"), "OIDC session")).json();
  assert.ok(session.accountId);
  const join = await ok(await page.request.post("/api/student-account/classroom-links/accept", {
    headers: await csrf(page.request), data: { token: fixture.joinToken },
  }), "join");
  assert.equal((await join.json()).status, "JOINED_NEW_STUDENT");
  const linked = await (await ok(await page.request.get("/api/student-account/session"), "linked session")).json();
  assert.ok(linked.studentId);
  assert.equal((await anonymous.get(path)).status(), 401);
  const original = await (await ok(await page.request.get(path), "manifest")).json();
  assert.equal(original.schemaVersion, 3);
  assert.equal(original.contents.length, 4);
  assert.equal(original.assets.length, 1);
  assert.equal(original.contents.filter(c => c.completionAllowed).length, 2);
  assert.ok(!JSON.stringify(original).includes("JSON_NUNCA_OFFLINE"));
  assert.ok(!JSON.stringify(original).includes("CONTEUDO_PRIVADO_BLOQUEADO"));
  console.log("REAL_OIDC_JOIN_AND_MANIFEST_PASS");
  await controlledReader(page, "initial OIDC page");
  const missingOnline = "/api/student-account/study/journeys/" + fixture.journeyId
    + "/contents/00000000-0000-4000-8000-000000000000/complete";
  const headers = await csrf(page.request);
  const direct = await page.request.post(missingOnline, { headers, data: {} });
  const online = await page.evaluate(async ({ path, headers }) => (await fetch(path, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
  })).status, { path: missingOnline, headers });
  assert.equal(online, direct.status());
  assert.notEqual(online, 426);
  await page.goto("/learn/offline?journey=" + fixture.journeyId);
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible({ timeout: 15_000 });
  const guarded = await page.evaluate(async ({ legacy, online, headers }) => {
    const read = await fetch(legacy, { cache: "no-store" });
    const write = await fetch(online, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
    });
    return [read.status, write.status, read.headers.get("cache-control"), write.headers.get("cache-control")];
  }, { legacy: path.slice(0, -3), online: missingOnline, headers });
  assert.deepEqual(guarded, [426, 426, "no-store, private", "no-store, private"]);
  console.log("LEGACY_WORKER_GUARD_AND_ONLINE_PASSTHROUGH_PASS");
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await controlledReader(page, "downloaded reader");
  await context.setOffline(true);
  await page.goto("/learn/offline");
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText("PRIMEIRO_TEXTO")).toBeVisible();
  await expect(page.getByText("SEGUNDO_TEXTO")).toBeVisible();
  await expect(page.getByText("TEXTO_HIBRIDO")).toBeVisible();
  // The managed image only mounts after the figure approaches the viewport.
  const figure = page.getByRole("figure", { name: "Figura real offline" });
  await figure.scrollIntoViewIfNeeded();
  await expect(figure).toHaveAttribute("data-asset-state", "ready");
  const image = figure.getByRole("img", { name: "Figura real offline" });
  await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBe(1);
  await expect(page.getByText("Recurso interativo indisponível.")).toBeVisible();
  await expect(page.getByText("Esta etapa exige conexão.")).toBeVisible();
  await expect(page.getByText("CONTEUDO_PRIVADO_BLOQUEADO")).toHaveCount(0);
  const complete = page.getByRole("button", { name: "Concluir neste dispositivo" });
  await expect(complete).toHaveCount(2);
  await complete.first().click();
  await expect(page.locator("#pending")).toContainText("1 conclusão");
  await complete.first().click();
  await expect(page.locator("#pending")).toContainText("2 conclusão");
  console.log("REAL_OFFLINE_READER_PASS");

  await ok(await teacher.post("/api/auth/login", { headers: await csrf(teacher),
    data: { username: fixture.teacherUser, password: fixture.teacherPassword } }), "teacher login");
  assert.equal((await teacher.get(path)).status(), 403);
  const editPath = "/api/journeys/" + fixture.journeyId + "/stages/" + fixture.secondId + "/content";
  const prior = await (await ok(await teacher.get(editPath), "stage")).json();
  await ok(await teacher.put(editPath, { headers: await csrf(teacher),
    data: { body: "# Teoria B\n\nTEXTO_REVISADO", expectedUpdatedAt: prior.updatedAt } }), "stage edit");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Sincronizar progresso e verificar atualizações" }).click();
  await expect(page.getByText(/Pacote atualizado. Há conclusões pendentes/)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#pending")).toContainText("1 conclusão");
  await expect(page.getByText("TEXTO_REVISADO")).toBeVisible();
  const latest = await (await ok(await page.request.get(path), "updated manifest")).json();
  assert.equal(latest.contents.find(c => c.id === fixture.firstId).state, "COMPLETED");
  assert.notEqual(latest.contents.find(c => c.id === fixture.secondId).state, "COMPLETED");
  const firstRevision = original.contents.find(c => c.id === fixture.firstId).revision;
  await ok(await page.request.post(path + "/contents/" + fixture.firstId + "/complete", {
    headers: await csrf(page.request), data: { revision: firstRevision },
  }), "idempotent replay");
  console.log("REAL_REVISION_CONFLICT_AND_REPLAY_PASS");
  await ok(await teacher.patch("/api/classrooms/" + fixture.roomId + "/students/" + linked.studentId, {
    headers: await csrf(teacher), data: { active: false },
  }), "revoke enrollment");
  await page.getByRole("button", { name: "Sincronizar progresso e verificar atualizações" }).click();
  await expect(page.getByText(/Acesso offline revogado/)).toBeVisible();
  await expect(page.locator("#saved-list .stored")).toHaveCount(0);
  await expect(page.getByText("PRIMEIRO_TEXTO")).toHaveCount(0);
  console.log("REAL_REVOCATION_PASS");
} finally {
  await anonymous.dispose();
  await teacher.dispose();
  await browser.close();
  proxy.closeAllConnections();
  await new Promise(resolve => proxy.close(resolve));
}
