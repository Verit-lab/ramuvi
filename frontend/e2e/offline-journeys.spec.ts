import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Unlike account-only tests, this exercises the REAL PWA Service Worker.
test.use({ serviceWorkers: "allow" });

const journeyId = "11111111-1111-4111-8111-111111111111";
const contentId = "22222222-2222-4222-8222-222222222222";
const classroomId = "33333333-3333-4333-8333-333333333333";
const accountId = "44444444-4444-4444-8444-444444444444";
const secret = "segredo-offline-forte-2026";

const revision = "a".repeat(64);

function snapshot(completed = false) {
  return {
    schemaVersion: 3,
    journey: {
      id: journeyId, title: "Jornada SQL privada", description: "Material protegido",
      progress: { completedContents: completed ? 1 : 0, totalContents: 1, percent: completed ? 100 : 0 },
      releasedChapterCount: null, newlyUnlockedAchievements: [],
      modules: [{
        id: null, title: "Módulo SQL", description: null,
        contents: [{ id: contentId, title: "Conteúdo do aluno", description: null,
          state: completed ? "COMPLETED" : "CURRENT", resourceId: null, hasExternalSource: false }],
      }],
    },
    contents: [{
      id: contentId, title: "Conteúdo do aluno", description: null,
      state: completed ? "COMPLETED" : "CURRENT",
      body: "# SQL privado\nSELECT nome FROM alunos;", format: "MARKDOWN",
      sourceUrl: null, sourceLabel: null, copyProtected: true,
      availability: "FULL", completionAllowed: true, revision, notice: null,
    }],
    assets: [],
    updatedAt: "2026-11-18T00:00:00Z",
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

async function mockAccount(page: import("@playwright/test").Page,
                           state: { completed: boolean; downloads: number; writes: number; enabled: boolean }) {
  await page.route("**/api/student-account/session", (route) =>
    route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ accountId, studentId: "55555555-5555-4555-8555-555555555555", role: "STUDENT" }) }));
  await page.route("**/api/student-account/study/journeys", (route) =>
    route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify([{ id: journeyId, title: "Jornada SQL privada", description: null,
        progress: { completedContents: 0, totalContents: 1, percent: 0 },
        currentContentId: contentId, currentContentTitle: "Conteúdo do aluno", started: false,
        lastStudiedAt: null, classroomId, classroomName: "Turma SQL", classroomCode: "SQL",
        offlineAllowed: state.enabled }]) }));
  await page.route("**/api/student-account/study/offline/capabilities", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: '{"enabled":true,"schemaVersions":[2,3]}' }));
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", (route) => {
    state.downloads += 1;
    return route.fulfill({ status: state.enabled ? 200 : 403,
      contentType: "application/json", body: JSON.stringify(snapshot(state.completed)) });
  });
  await page.route("**/api/auth/csrf", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: '{"token":"csrf-offline"}' }));
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3/contents/" + contentId + "/complete", (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ revision });
    expect(route.request().headers()["x-xsrf-token"]).toBe("csrf-offline");
    expect(route.request().headers()["x-study-token"]).toBeUndefined();
    state.completed = true; state.writes += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snapshot(true).journey) });
  });
}

test("download autorizado, leitura offline criptografada e sincronização explícita", async ({ page, context, browserName }) => {
  test.skip(browserName === "webkit", "WebKit Service Worker bypasses Playwright API mocks; separate real offline WebKit test below.");
  const state = { completed: false, downloads: 0, writes: 0, enabled: true };
  await mockAccount(page, state);
  await page.goto("/learn/journeys");
  await expect(page.getByText("Jornada SQL privada")).toBeVisible();
  await expect(page.getByRole("link", { name: "Disponibilizar offline" })).toBeVisible();

  // The worker must cache the entire standalone reader before going offline.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise<void>((resolve) =>
      navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true }));
  });
  const offlineShellReady = await page.evaluate(async () => {
    const cacheKeys = await caches.keys();
    for (const key of cacheKeys) {
      const cache = await caches.open(key);
      // v0.13.0 I8: the reader is the prerendered /learn/offline page; the old URL redirects to it.
      if (await cache.match("/offline-journeys.html") && await cache.match("/learn/offline")) return true;
    }
    return false;
  });
  expect(offlineShellReady).toBe(true);
  await page.getByRole("link", { name: "Disponibilizar offline" }).click();
  await expect(page.getByRole("heading", { name: "Disponibilizar Jornada offline" })).toBeVisible();
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible();
  expect(state.downloads).toBe(1);

  // The database must contain ciphertext, not the readable lesson or token.
  const noClearText = await page.evaluate(async (expectedAccountId) => {
    const request = indexedDB.open("ramuvi-offline-v1");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction("journeys", "readonly");
      const result = tx.objectStore("journeys").getAll();
      result.onsuccess = () => resolve(result.result);
      result.onerror = () => reject(result.error);
    });
    db.close();
    return !JSON.stringify(value).includes("SQL privado")
      && !JSON.stringify(value).includes("SELECT nome")
      && !JSON.stringify(value).includes(expectedAccountId);
  }, accountId);
  expect(noClearText).toBe(true);
  await context.setOffline(true);
  await page.goto("/offline-journeys.html");
  await expect(page.getByRole("heading", { name: "Suas Jornadas, mesmo sem conexão" })).toBeVisible();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill("senha-errada");
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText(/Senha incorreta/)).toBeVisible();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByRole("heading", { name: "Jornada SQL privada" })).toBeVisible();
  await expect(page.getByText("SELECT nome FROM alunos;")).toBeVisible();
  await page.getByRole("button", { name: "Concluir neste dispositivo" }).click();
  await expect(page.getByText(/1 conclusão\(ões\) aguardando sincronização/)).toBeVisible();
  expect(state.writes).toBe(0);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Sincronizar progresso e verificar atualizações" }).click();
  await expect(page.getByText(/Progresso sincronizado e pacote atualizado/)).toBeVisible();
  await expect(page.getByText("Nenhuma conclusão pendente.")).toBeVisible();
  expect(state.writes).toBe(1);
});

test("professor que desabilita o download não disponibiliza a ação", async ({ page }) => {
  const state = { completed: false, downloads: 0, writes: 0, enabled: false };
  await mockAccount(page, state);
  await page.goto("/learn/journeys");
  await expect(page.getByText("Jornada SQL privada")).toBeVisible();
  await expect(page.getByRole("link", { name: "Disponibilizar offline" })).toHaveCount(0);
  expect(state.downloads).toBe(0);
});

test("o Service Worker nunca armazena resposta acadêmica em Cache API", async ({ page }) => {
  await page.goto("/learn/journeys");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const domainCached = await page.evaluate(async () => {
    const names = await caches.keys();
    for (const name of names) {
      const cache = await caches.open(name);
      if (await cache.match("/api/student-account/study/offline/journeys/" + "11111111-1111-4111-8111-111111111111")) return true;
    }
    return false;
  });
  expect(domainCached).toBe(false);
});


async function seedPackage(page: import("@playwright/test").Page, manifest: ReturnType<typeof snapshot>, pending: string[] = []) {
  await page.evaluate(async (input) => {
    const encoder = new TextEncoder();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(input.account)));
    const localKey = [...hash].map((part) => part.toString(16).padStart(2, "0")).join("") + ":" + input.snapshot.journey.id;
    const packet = { schemaVersion: input.snapshot.schemaVersion, localKey, ownerAccountId: input.account, snapshot: input.snapshot, pending: input.pending, pendingRevisions: input.snapshot.schemaVersion === 3 ? {} : undefined };
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const imported = await crypto.subtle.importKey("raw", encoder.encode(input.secret), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" },
      imported, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    const payload = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv },
      key, encoder.encode(JSON.stringify(packet))));
    await new Promise<void>((resolve, reject) => {
      // Current version (the v0.13 reader upgrades the database to add the media store).
      const req = indexedDB.open("ramuvi-offline-v1");
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("journeys"))
          req.result.createObjectStore("journeys", { keyPath: "id" });
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("journeys", "readwrite");
        tx.objectStore("journeys").put({ id: localKey, salt, iv, payload,
          expiresAt: input.snapshot.expiresAt, savedAt: new Date().toISOString() });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
  }, { account: accountId, snapshot: manifest, secret, pending });
}

test("I8.2: WebKit: página e conteúdo criptografado são legíveis no modo avião e progresso persiste", async ({ page, context, browserName }) => {
  test.skip(browserName !== "webkit", "Safari engine coverage; Chromium exercises the backend download and sync.");
  await page.goto("/offline-journeys.html");
  // Seed a previously authorized and encrypted package without API interception.
  // This isolates the actual WebKit Service Worker, IndexedDB and WebCrypto.
  await seedPackage(page, snapshot(false));
  await page.reload();
  await expect(page.getByRole("button", { name: "Desbloquear" })).toBeVisible();
  const controlledAndCached = await page.evaluate(async () => {
    const controlled = Boolean(navigator.serviceWorker.controller);
    const names = await caches.keys();
    let cached = false;
    for (const name of names) {
      const store = await caches.open(name);
      // v0.13.0 I8: prerendered reader route + legacy redirect.
      if (await store.match("/offline-journeys.html") && await store.match("/learn/offline")) cached = true;
    }
    return { controlled, cached };
  });
  expect(controlledAndCached).toEqual({ controlled: true, cached: true });
  await context.setOffline(true);
  // WebKit Playwright reports "internal error" on offline cold navigation
  // and "Load failed" on fetch() despite an active controller. Validate local
  // cached assets and offline IndexedDB/WebCrypto separately. Real iPhone
  // cold-launch remains an explicit unpassed release gate.
  const cacheIsLocal = await page.evaluate(async () => {
    const keys = await caches.keys();
    for (const key of keys) {
      const cache = await caches.open(key);
      if (await cache.match("/offline-journeys.html") && await cache.match("/learn/offline")) return true;
    }
    return false;
  });
  expect(cacheIsLocal).toBe(true);
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByRole("heading", { name: "Jornada SQL privada" })).toBeVisible();
  await expect(page.getByText("SELECT nome FROM alunos;")).toBeVisible();
  await page.getByRole("button", { name: "Concluir neste dispositivo" }).click();
  await expect(page.getByText(/1 conclusão\(ões\) aguardando sincronização/)).toBeVisible();
  // Online reload validates durable persistence after marking completed offline.
  await context.setOffline(false);
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText(/1 conclusão\(ões\) aguardando sincronização/)).toBeVisible();
});


test("permissão revogada remove o pacote na próxima sincronização autenticada", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "API mocks under a controlling WebKit SW are not intercepted in this test runner.");
  const state = { completed: false, downloads: 0, writes: 0, enabled: true };
  await mockAccount(page, state);
  await page.goto("/offline-journeys.html?journey=" + journeyId);
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  state.enabled = false;
  await page.getByRole("button", { name: "Sincronizar progresso e verificar atualizações" }).click();
  await expect(page.getByText(/Acesso offline revogado. O pacote foi removido/)).toBeVisible();
  await expect(page.getByText("Nenhuma Jornada foi baixada neste dispositivo.")).toBeVisible();
  expect(state.writes).toBe(0);
});

test("duas contas guardam separadamente a mesma Jornada no dispositivo", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "API mocks under a controlling WebKit SW are not intercepted in this test runner.");
  let userId = accountId;
  await page.route("**/api/student-account/session", (route) =>
    route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ accountId: userId, studentId: "99999999-9999-4999-8999-999999999999", role: "STUDENT" }) }));
  await page.route("**/api/student-account/study/offline/capabilities", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: '{"enabled":true,"schemaVersions":[2,3]}' }));
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snapshot(false)) }));
  await page.goto("/offline-journeys.html?journey=" + journeyId);
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible();
  userId = "88888888-8888-4888-8888-888888888888";
  await page.locator("#download-secret").fill("senha-distinta-segura-2026");
  await page.locator("#download-confirm").fill("senha-distinta-segura-2026");
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  // v0.13.0 I8 (F-10): with the second account signed in, only its own package is listed.
  await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible();
  await expect(page.locator("#saved-list .stored")).toHaveCount(1);
  await expect(page.getByText("Mostrando apenas os pacotes da conta conectada.")).toBeVisible();
  await page.locator("#saved-list .stored").getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill("senha-distinta-segura-2026");
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByRole("heading", { name: "Jornada SQL privada" })).toBeVisible();
  await page.getByRole("button", { name: "Bloquear", exact: true }).click();
  // Back to the first account: its package is still there, separate, and opens with its own password.
  userId = accountId;
  await page.getByRole("button", { name: "Atualizar lista" }).click();
  await expect(page.locator("#saved-list .stored")).toHaveCount(1);
  await page.locator("#saved-list .stored").getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByRole("heading", { name: "Jornada SQL privada" })).toBeVisible();
});

// I8.2: package v3 with media; the offline reader is the shared renderer.
test("I8.2: pacote v3 com imagem, tabela, link, H5, diagrama e HTML estático legíveis sem rede", async ({ page, context, browserName }) => {
  test.skip(browserName === "webkit", "API mocks under a controlling WebKit SW are not intercepted in this test runner.");
  const assetId = "66666666-6666-4666-8666-666666666666";
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
  const body = [
    "# Aula rica",
    "| Coluna A | Coluna B |", "| --- | --- |", "| 1 | 2 |", "",
    "Veja [a documentação](https://example.com/docs).", "",
    "##### Detalhe H5", "",
    `![Esquema offline](ramuvi-asset:${assetId} "Figura offline")`, "",
    "```mermaid\n%% alt: Fluxo offline\nflowchart TD\n  A[Início] --> B[Fim]\n```", "",
    "```html-static\n<details><summary>Ver resposta</summary><p>Resposta offline</p></details>\n```",
  ].join("\n");
  const rich = { ...snapshot(false), schemaVersion: 3,
    contents: [{ ...snapshot(false).contents[0], body, copyProtected: false }],
    assets: [{ contentId, assetId, mimeType: "image/png", sizeBytes: png.length }] };
  const state = { completed: false, downloads: 0, writes: 0, enabled: true };
  await mockAccount(page, state);
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rich) }));
  let mediaRequests = 0;
  await page.route(`**/api/student-account/study/journeys/${journeyId}/contents/${contentId}/assets/${assetId}`, (route) => {
    mediaRequests += 1;
    return route.fulfill({ status: 200, contentType: "image/png", body: png });
  });

  await page.goto("/learn/offline?journey=" + journeyId);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible({ timeout: 20_000 });
  expect(mediaRequests).toBe(1);

  // Media is stored encrypted: no PNG signature in IndexedDB.
  const clearMedia = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ramuvi-offline-v1");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<{ payload: ArrayBuffer }[]>((resolve, reject) => {
      const result = db.transaction("media", "readonly").objectStore("media").getAll();
      result.onsuccess = () => resolve(result.result as { payload: ArrayBuffer }[]);
      result.onerror = () => reject(result.error);
    });
    db.close();
    return { count: rows.length, plainPng: rows.some((row) => new Uint8Array(row.payload)[1] === 0x50
      && new Uint8Array(row.payload)[2] === 0x4e && new Uint8Array(row.payload)[3] === 0x47) };
  });
  expect(clearMedia).toEqual({ count: 1, plainPng: false });

  await context.setOffline(true);
  await page.goto("/offline-journeys.html");
  await expect(page).toHaveURL(/\/learn\/offline/);
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  const reader = page.locator("#reader");
  await expect(reader.getByRole("table")).toContainText("Coluna B");
  await expect(reader.getByRole("link", { name: "a documentação" })).toHaveAttribute("href", "https://example.com/docs");
  await expect(reader.getByRole("heading", { level: 5, name: "Detalhe H5" })).toBeVisible();
  const image = reader.getByRole("img", { name: "Esquema offline" });
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(1);
  await expect(reader.getByRole("figure", { name: "Figura offline" })).toBeVisible();
  const diagram = reader.getByRole("img", { name: "Fluxo offline" });
  await diagram.scrollIntoViewIfNeeded();
  await expect.poll(() => diagram.evaluate((element) => (element as HTMLImageElement).naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  await reader.getByText("Ver resposta").click();
  await expect(reader.getByText("Resposta offline")).toBeVisible();
  expect(mediaRequests).toBe(1); // nothing fetched while offline
  await context.setOffline(false);
});

test("I8.2: manifesto misto, revisão alterada e resolução explícita de pendência", async ({ page, context, browserName }) => {
  test.skip(browserName === "webkit", "HTTP mocks with real SW require Chromium.");
  const state = { completed: false, downloads: 0, writes: 0, enabled: true };
  await mockAccount(page, state);
  const hybridId = "77777777-7777-4777-8777-777777777777";
  const standaloneId = "88888888-8888-4888-8888-888888888888";
  let currentRevision = revision;
  let oldRouteCalls = 0;
  let replayCalls = 0;
  await page.route("**/api/student-account/study/journeys/**/complete", (route) => {
    oldRouteCalls++;
    return route.fulfill({ status: 500 });
  });
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3/contents/**/complete", (route) => {
    replayCalls++;
    return route.fulfill({ status: 409 });
  });
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", (route) => {
    const manifest = snapshot();
    const original = manifest.contents[0];
    const hybrid = { ...original, id: hybridId, title: "Aula híbrida", body: "Teoria local\n\n```ramuvi-interactive\nmain\n```", availability: "PARTIAL", completionAllowed: false, revision: null };
    const standalone = { ...hybrid, id: standaloneId, title: "Simulador independente", body: null, format: null, availability: "ONLINE_ONLY" };
    return route.fulfill({ status: 200, json: { ...manifest,
      journey: { ...manifest.journey, modules: [{ ...manifest.journey.modules[0],
        contents: [...manifest.journey.modules[0].contents, { id: hybridId }, { id: standaloneId }] }] },
      contents: [{ ...original, revision: currentRevision }, hybrid, standalone] } });
  });
  await page.goto("/learn/offline?journey=" + journeyId);
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await context.setOffline(true);
  await expect(page.getByText("Teoria local")).toBeVisible();
  await expect(page.getByText("Recurso interativo indisponível.")).toBeVisible();
  await expect(page.getByText("Esta etapa exige conexão.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Concluir neste dispositivo" })).toHaveCount(1);
  await page.getByRole("button", { name: "Concluir neste dispositivo" }).click();
  await expect(page.locator("#pending")).toContainText("1 conclusão");
  await context.setOffline(false);
  currentRevision = "b".repeat(64);
  await page.getByRole("button", { name: "Sincronizar progresso e verificar atualizações" }).click();
  await expect(page.getByText(/Pacote atualizado. Há conclusões pendentes/)).toBeVisible();
  expect(replayCalls).toBe(0);
  expect(oldRouteCalls).toBe(0);
  await page.getByRole("button", { name: "Bloquear", exact: true }).click();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.locator("#pending")).toContainText("1 conclusão");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Remover pendência local" }).click();
  await expect(page.getByText("Nenhuma conclusão pendente.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Concluir neste dispositivo" })).toHaveCount(1);
});

test("I8.2: legado abre para leitura, conserva pendência e nunca envia conclusão sem revisão", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "HTTP mocks with real SW require Chromium.");
  const state = { completed: false, downloads: 0, writes: 0, enabled: true };
  await mockAccount(page, state);
  let oldRouteCalls = 0;
  await page.route("**/api/student-account/study/journeys/**/complete", (route) => {
    oldRouteCalls++;
    return route.fulfill({ status: 500 });
  });
  await page.goto("/learn/offline");
  const modern = snapshot();
  const legacy = { ...modern, schemaVersion: 2 };
  await seedPackage(page, legacy, [contentId]);
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText(/Pacote antigo: leitura preservada/)).toBeVisible();
  await expect(page.getByText("SELECT nome FROM alunos;")).toBeVisible();
  await expect(page.getByRole("button", { name: "Concluir neste dispositivo" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sincronizar progresso e verificar atualizações" }).click();
  await expect(page.getByText(/Pacote atualizado. Há conclusões pendentes/)).toBeVisible();
  await expect(page.locator("#pending")).toContainText("1 conclusão");
  expect(state.writes).toBe(0);
  expect(oldRouteCalls).toBe(0);
});

test("I8.3: duas abas não sobrescrevem progresso local", async ({ page, context, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks; WebKit storage coverage separately.");
  await mockAccount(page, { completed: false, downloads: 0, writes: 0, enabled: true });
  const secondId = "99999999-9999-4999-8999-999999999999";
  const manifest = snapshot();
  manifest.contents.push({ ...manifest.contents[0], id: secondId, title: "Segunda etapa", revision: "c".repeat(64) });
  manifest.journey.modules[0].contents.push({ ...manifest.journey.modules[0].contents[0], id: secondId, title: "Segunda etapa" });
  await page.goto("/learn/offline");
  await seedPackage(page, manifest);
  await page.reload();
  const other = await context.newPage();
  await mockAccount(other, { completed: false, downloads: 0, writes: 0, enabled: true });
  await other.goto("/learn/offline");
  for (const tab of [page, other]) {
    await tab.getByRole("button", { name: "Desbloquear" }).click();
    await tab.locator("#unlock-secret").fill(secret);
    await tab.getByRole("button", { name: "Abrir minha Jornada" }).click();
    await expect(tab.getByRole("button", { name: "Concluir neste dispositivo" })).toHaveCount(2);
  }
  await page.getByRole("button", { name: "Concluir neste dispositivo" }).first().click();
  await expect(page.locator("#pending")).toContainText("1 conclusão");
  // A second open reader must not overwrite the first pending with its stale copy.
  const staleButton = other.getByRole("button", { name: "Concluir neste dispositivo" }).last();
  if (await staleButton.isVisible()) await staleButton.click();
  await expect(other.locator("#status")).toContainText(/outra aba|desatualizad/i);
  await other.reload();
  await other.getByRole("button", { name: "Desbloquear" }).click();
  await other.locator("#unlock-secret").fill(secret);
  await other.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(other.locator("#pending")).toContainText("1 conclusão");
  await expect(other.getByRole("button", { name: "Concluir neste dispositivo" })).toHaveCount(1);
  await other.getByRole("button", { name: "Concluir neste dispositivo" }).click();
  await expect(other.locator("#pending")).toContainText("2 conclusão");
});

test("I8.3: expiração encerra leitura já aberta", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Clock-controlled Chromium regression.");
  await page.clock.install();
  await page.goto("/learn/offline");
  const manifest = snapshot();
  manifest.expiresAt = new Date(Date.now() + 60_000).toISOString();
  await seedPackage(page, manifest);
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText("SELECT nome FROM alunos;")).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(page.getByText(/O pacote expirou/)).toBeVisible({ timeout: 2500 });
  await expect(page.getByText("SELECT nome FROM alunos;")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Concluir neste dispositivo" })).toHaveCount(0);
});

test("I8.3: quota insuficiente e download interrompido preservam a cópia anterior", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks.");
  await mockAccount(page, { completed: false, downloads: 0, writes: 0, enabled: true });
  const assetId = "66666666-6666-4666-8666-666666666666";
  const missingId = "77777777-7777-4777-8777-777777777777";
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
  let mediaRequests = 0;
  const newContentId = "99999999-9999-4999-8999-999999999999";
  const base = snapshot();
  const manifest = { ...base, assets: [assetId, missingId].map(id => ({ contentId: newContentId, assetId: id, mimeType: "image/png", sizeBytes: png.length })) };
  manifest.journey.modules[0].contents.push({ ...manifest.journey.modules[0].contents[0], id: newContentId, title: "Nova etapa" });
  manifest.contents.push({ ...manifest.contents[0], id: newContentId, title: "Nova etapa", body: "Nova cópia\n\n![A](ramuvi-asset:" + assetId + ")\n\n![B](ramuvi-asset:" + missingId + ")" });
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", route => route.fulfill({ status: 200, json: manifest }));
  await page.route("**/assets/" + assetId, route => { mediaRequests++; return route.fulfill({ status: 200, contentType: "image/png", body: png }); });
  await page.route("**/assets/" + missingId, route => { mediaRequests++; return route.abort("failed"); });
  await page.goto("/learn/offline?journey=" + journeyId);
  await seedPackage(page, snapshot());
  await page.reload();
  await page.evaluate(() => {
    Object.defineProperty(navigator.storage, "estimate", { configurable: true, value: async () => ({ quota: 0, usage: 0 }) });
  });
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.locator("#status")).toContainText("Espaço insuficiente");
  expect(mediaRequests).toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(navigator.storage, "estimate", { configurable: true, value: async () => ({ quota: 100_000_000, usage: 0 }) });
  });
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.locator("#status")).toContainText(/Failed to fetch|imagem|Download não concluído/i);
  expect(mediaRequests).toBe(2);
  const counts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ramuvi-offline-v1");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const count = (store: string) => new Promise<number>((resolve, reject) => {
      const request = db.transaction(store, "readonly").objectStore(store).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const result = { journeys: await count("journeys"), media: await count("media") };
    db.close();
    return result;
  });
  expect(counts).toEqual({ journeys: 1, media: 0 });
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText("SELECT nome FROM alunos;")).toBeVisible();
  await expect(page.getByText("Nova cópia")).toHaveCount(0);
});

test("I8.3-A: novo download com acesso revogado remove a cópia anterior", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks.");
  await mockAccount(page, { completed: false, downloads: 0, writes: 0, enabled: false });
  await page.goto("/learn/offline?journey=" + journeyId);
  await seedPackage(page, snapshot());
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText("SELECT nome FROM alunos;")).toBeVisible();
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.locator("#status")).toContainText("Acesso offline revogado");
  await expect(page.getByText("SELECT nome FROM alunos;")).toHaveCount(0);
  await expect(page.locator("#saved-list .stored")).toHaveCount(0);
});

test("I8.3-A: atualização interrompida após retirada de etapa bloqueia a leitura antiga", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks.");
  await mockAccount(page, { completed: false, downloads: 0, writes: 0, enabled: true });
  const secondId = "99999999-9999-4999-8999-999999999999";
  const assetId = "66666666-6666-4666-8666-666666666666";
  const old = snapshot();
  old.contents.push({ ...old.contents[0], id: secondId, title: "Etapa retirada", body: "CONTEUDO_RETIRADO" });
  old.journey.modules[0].contents.push({ ...old.journey.modules[0].contents[0], id: secondId, title: "Etapa retirada" });
  const newer = { ...snapshot(), contents: [{ ...snapshot().contents[0], body: "Nova versão\n\n![A](ramuvi-asset:" + assetId + ")" }],
    assets: [{ contentId, assetId, mimeType: "image/png", sizeBytes: 4 }] };
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", route => route.fulfill({ status: 200, json: newer }));
  await page.route("**/assets/" + assetId, route => route.fulfill({ status: 503 }));
  await page.goto("/learn/offline?journey=" + journeyId);
  await seedPackage(page, old);
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText("CONTEUDO_RETIRADO")).toBeVisible();
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.locator("#status")).toContainText("Uma imagem");
  await expect(page.getByText("CONTEUDO_RETIRADO")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await expect(page.getByText("Leitura indisponível. Verifique as permissões online.")).toBeVisible();
  await expect(page.getByText("CONTEUDO_RETIRADO")).toHaveCount(0);
});

test("I8.3-C: sincronização em andamento impede descarte concorrente em outra aba", async ({ page, context, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks.");
  const state = { completed: false, downloads: 0, writes: 0, enabled: true };
  await mockAccount(page, state);
  let release!: () => void;
  let started!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  const inFlight = new Promise<void>(resolve => { started = resolve; });
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3/contents/" + contentId + "/complete", async route => {
    started();
    await barrier;
    state.completed = true;
    state.writes++;
    await route.fulfill({ status: 200, json: snapshot(true).journey });
  });
  await page.goto("/learn/offline");
  await seedPackage(page, snapshot());
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  await page.getByRole("button", { name: "Concluir neste dispositivo" }).click();
  await expect(page.locator("#pending")).toContainText("1 conclusão");
  await page.getByRole("button", { name: "Sincronizar progresso e verificar atualizações" }).click();
  await inFlight;
  try {
    const other = await context.newPage();
    await mockAccount(other, state);
    await other.goto("/learn/offline");
    await other.getByRole("button", { name: "Desbloquear" }).click();
    await other.locator("#unlock-secret").fill(secret);
    await other.getByRole("button", { name: "Abrir minha Jornada" }).click();
    await expect(other.getByText("Leitura indisponível. Verifique as permissões online.")).toBeVisible();
    await expect(other.locator("#pending")).toContainText("1 conclusão");
    other.once("dialog", dialog => dialog.accept());
    await other.getByRole("button", { name: "Remover pendência local" }).click();
    await expect(other.locator("#status")).toContainText(/em uso em outra aba/);
  } finally { release(); }
  await expect(page.locator("#status")).toContainText("Progresso sincronizado");
  expect(state.writes).toBe(1);
});

test("I8.3-C: quota durante commit real aborta manifesto e mídias atomicamente", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks.");
  await mockAccount(page, { completed: false, downloads: 0, writes: 0, enabled: true });
  const assetId = "66666666-6666-4666-8666-666666666666";
  const manifest = { ...snapshot(), contents: [{ ...snapshot().contents[0], body: "Texto\n\n![Imagem](ramuvi-asset:" + assetId + ")" }],
    assets: [{ contentId, assetId, mimeType: "image/png", sizeBytes: 4 }] };
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", route => route.fulfill({ status: 200, json: manifest }));
  await page.route("**/assets/" + assetId, route => route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from([1, 2, 3, 4]) }));
  await page.goto("/learn/offline?journey=" + journeyId);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      if (this.name === "media") throw new DOMException("Synthetic quota fault", "QuotaExceededError");
      return original.call(this, value, key);
    };
  });
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.locator("#status")).toContainText("Espaço insuficiente para gravar o pacote");
  await expect(page.locator("#saved-list .stored")).toHaveCount(0);
  const counts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("ramuvi-offline-v1");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const counts = await Promise.all(["journeys", "media"].map(name => new Promise<number>((resolve, reject) => {
      const req = db.transaction(name, "readonly").objectStore(name).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    })));
    db.close();
    return counts;
  });
  expect(counts).toEqual([0, 0]);
});

test("I8.3-C: troca de conta durante download não persiste material em nenhuma conta", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks.");
  await mockAccount(page, { completed: false, downloads: 0, writes: 0, enabled: true });
  let currentId = accountId;
  await page.route("**/api/student-account/session", route => route.fulfill({ status: 200,
    json: { accountId: currentId, studentId: "55555555-5555-4555-8555-555555555555" } }));
  const assetId = "66666666-6666-4666-8666-666666666666";
  const manifest = { ...snapshot(), contents: [{ ...snapshot().contents[0], body: "Texto\n\n![Imagem](ramuvi-asset:" + assetId + ")" }],
    assets: [{ contentId, assetId, mimeType: "image/png", sizeBytes: 4 }] };
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", route => route.fulfill({ status: 200, json: manifest }));
  await page.route("**/assets/" + assetId, route => {
    currentId = "99999999-9999-4999-8999-999999999999";
    return route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from([1, 2, 3, 4]) });
  });
  await page.goto("/learn/offline?journey=" + journeyId);
  await page.locator("#download-secret").fill(secret);
  await page.locator("#download-confirm").fill(secret);
  await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
  await expect(page.locator("#status")).toContainText("A conta mudou durante o download");
  await page.getByRole("button", { name: "Atualizar lista" }).click();
  await expect(page.locator("#saved-list .stored")).toHaveCount(0);
  currentId = accountId;
  await page.getByRole("button", { name: "Atualizar lista" }).click();
  await expect(page.locator("#saved-list .stored")).toHaveCount(0);
});

test("I8.3-C: mídia cifrada corrompida é baixada novamente com autorização", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Chromium HTTP mocks.");
  await mockAccount(page, { completed: false, downloads: 0, writes: 0, enabled: true });
  const assetId = "66666666-6666-4666-8666-666666666666";
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
  const manifest = { ...snapshot(), contents: [{ ...snapshot().contents[0], body: "Texto\n\n![Imagem reparada](ramuvi-asset:" + assetId + ")" }],
    assets: [{ contentId, assetId, mimeType: "image/png", sizeBytes: png.length }] };
  let mediaRequests = 0;
  await page.route("**/api/student-account/study/offline/journeys/" + journeyId + "/v3", route => route.fulfill({ status: 200, json: manifest }));
  await page.route("**/assets/" + assetId, route => {
    mediaRequests++;
    return route.fulfill({ status: 200, contentType: "image/png", body: png });
  });
  await page.goto("/learn/offline?journey=" + journeyId);
  for (let i = 0; i < 2; i++) {
    await page.locator("#download-secret").fill(secret);
    await page.locator("#download-confirm").fill(secret);
    await page.getByRole("button", { name: "Baixar conteúdo permitido" }).click();
    // The previous success message may remain visible during a second download.
    // Wait for the current successful commit, which resets the password fields.
    await expect(page.locator("#download-secret")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Baixar conteúdo permitido" })).toBeEnabled();
    await expect(page.getByText(/Jornada baixada e criptografada/)).toBeVisible();
    if (i === 0) {
      await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("ramuvi-offline-v1");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("media", "readwrite");
          const cursor = tx.objectStore("media").openCursor();
          cursor.onsuccess = () => {
            if (cursor.result) {
              const row = cursor.result.value;
              new Uint8Array(row.payload)[0] ^= 1;
              cursor.result.update(row);
            }
          };
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        });
        db.close();
      });
    }
  }
  expect(mediaRequests).toBe(2);
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await page.locator("#unlock-secret").fill(secret);
  await page.getByRole("button", { name: "Abrir minha Jornada" }).click();
  const image = page.getByRole("img", { name: "Imagem reparada" });
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1);
});

test("I8.3: WebKit: lock de escrita em outra aba protege o pacote cifrado", async ({ page, context, browserName }) => {
  test.skip(browserName !== "webkit", "WebKit storage and Web Locks without HTTP mocks.");
  await page.goto("/learn/offline");
  await seedPackage(page, snapshot());
  await page.reload();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("ramuvi-offline-v1");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const req = db.transaction("journeys", "readonly").objectStore("journeys").getAllKeys();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    await new Promise<void>((resolve, reject) => {
      void navigator.locks.request("ramuvi-offline:" + keys[0], async () => {
        await new Promise<void>(release => {
          window.addEventListener("release-offline-test-lock", () => release(), { once: true });
          resolve();
        });
      }).catch(reject);
    });
  });
  try {
    const other = await context.newPage();
    await other.goto("/learn/offline");
    await other.getByRole("button", { name: "Desbloquear" }).click();
    await other.locator("#unlock-secret").fill(secret);
    await other.getByRole("button", { name: "Abrir minha Jornada" }).click();
    await other.getByRole("button", { name: "Concluir neste dispositivo" }).click();
    await expect(other.locator("#status")).toContainText("Pacote em uso em outra aba");
  } finally { await page.evaluate(() => window.dispatchEvent(new Event("release-offline-test-lock"))); }
});

for (const theme of ["dark", "light"] as const) {
  test(`I8.3: WebKit/Chromium: acessibilidade do leitor offline — ${theme}`, async ({ page, context }) => {
    await context.addInitScript((value) => localStorage.setItem("arena-dev-theme", value), theme);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/learn/offline?journey=" + journeyId);
    const manifest = snapshot();
    manifest.contents[0].body = "# SQL privado\n\nSELECT nome FROM alunos;\n\n| Coluna extensa | Valor |\n| --- | --- |\n| abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz | 42 |\n\n" + "palavralonga".repeat(30);
    await seedPackage(page, manifest);
    await page.reload();
    const trigger = page.getByRole("button", { name: "Desbloquear" });
    await trigger.focus();
    await trigger.press("Enter");
    const password = page.locator("#unlock-secret");
    await expect(password).toBeFocused();
    await password.fill("senha-incorreta");
    await password.press("Enter");
    await expect(page.locator("#status").getByRole("alert")).toContainText(/senha|pacote/i);
    await expect(password).toBeFocused();
    await password.fill(secret);
    await password.press("Enter");
    await expect(page.locator("#journey-title")).toBeFocused();
    await expect(page.getByText("SELECT nome FROM alunos;")).toBeVisible();
    const colors = await page.evaluate(() => {
      const main = document.querySelector("#main")!;
      const style = getComputedStyle(main.parentElement!);
      return { background: style.backgroundColor, scheme: style.colorScheme, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    expect(colors.scheme).toBe(theme);
    expect(colors.overflow).toBe(false);
    await page.addScriptTag({ content: readFileSync(resolve(process.cwd(), "node_modules/axe-core/axe.min.js"), "utf8") });
    const violations = await page.evaluate(async () => {
      const axe = (window as unknown as { axe: { run: (options: object) => Promise<{ violations: Array<{ id: string; nodes: Array<{ target: string[] }> }> }> } }).axe;
      const results = await axe.run({ runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
      return results.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }));
    });
    expect(violations).toEqual([]);
    const complete = page.getByRole("button", { name: "Concluir neste dispositivo" });
    await complete.focus();
    await complete.press("Enter");
    await expect(page.locator("#pending")).toContainText("1 conclusão");
    await expect(page.locator("#status")).toBeFocused();
    const lock = page.getByRole("button", { name: "Bloquear", exact: true });
    await lock.focus();
    await lock.press("Enter");
    await expect(trigger).toBeFocused();
    await expect(page.locator("#reader")).toHaveCount(0);
  });
}
