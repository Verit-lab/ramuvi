import { test, expect } from "@playwright/test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// Disposable loopback origins only; this lab never talks to the Ramuvi API or real users.
let app: Server;
let runtime: Server;
let appOrigin: string;
let runtimeOrigin: string;
let requests: string[];
let appCookieObservedByRuntime: boolean;
const policy = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
  "img-src data:", "connect-src 'none'", "object-src 'none'", "base-uri 'none'",
  "form-action 'none'", "frame-src 'none'", "worker-src 'none'",
  "sandbox allow-scripts",
].join("; ");

async function listen(server: Server) {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return "http://127.0.0.1:" + (server.address() as AddressInfo).port;
}
async function stop(server: Server) {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
}

test.beforeEach(async () => {
  requests = [];
  appCookieObservedByRuntime = false;
  runtime = createServer((req, res) => {
    if ((req.headers.cookie ?? "").includes("synthetic=only-for-test")) appCookieObservedByRuntime = true;
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/canary") {
      requests.push("runtime:" + url.search);
      res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      res.end("synthetic runtime endpoint");
      return;
    }
    const mode = url.searchParams.get("mode");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": policy,
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (mode === "navigation" || mode === "runtime-navigation") {
      // Synthetic canary only. CSP fetch restrictions do not necessarily restrict self-navigation.
      res.end('<!doctype html><button id="go">Navegar</button><script>document.querySelector("#go").onclick=()=>{location.href=' + JSON.stringify((mode === "runtime-navigation" ? runtimeOrigin : appOrigin) + "/canary?kind=navigation") + '}</script>');
      return;
    }
    res.end('<!doctype html><button id="go">Testar</button><output id="result"></output><script>' +
      'document.querySelector("#go").onclick=async()=>{' +
      'const result={dom:false,cookie:false,storage:false,network:false};' +
      'try{void parent.document.body;result.dom=true}catch{};' +
      'try{void document.cookie;result.cookie=true}catch{};' +
      'try{localStorage.setItem("synthetic","x");result.storage=true}catch{};' +
      'try{await fetch('+JSON.stringify(appOrigin + "/canary?kind=fetch")+');result.network=true}catch{};' +
      'document.querySelector("#result").textContent=JSON.stringify(result);' +
      'const image=new Image();image.src='+JSON.stringify(appOrigin + "/canary?kind=image")+';' +
      '};</script>');
  });
  // Different hosts, not just different ports: exercise host-only cookie separation.
  runtimeOrigin = (await listen(runtime)).replace("127.0.0.1", "localhost");
  app = createServer((req, res) => {
    const path = req.url ?? "/";
    if (path.startsWith("/canary")) {
      requests.push(path);
      res.writeHead(200, { "Content-Type": "text/plain", "Access-Control-Allow-Origin": "*" });
      res.end("synthetic endpoint");
      return;
    }
    const mode = new URL(path, "http://localhost").searchParams.get("mode");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; frame-src " + runtimeOrigin,
      "Cache-Control": "no-store",
      "Set-Cookie": "synthetic=only-for-test; HttpOnly; SameSite=Strict",
    });
    res.end('<!doctype html><h1>Aplicação sintética</h1><iframe title="Simulador" sandbox="allow-scripts" referrerpolicy="no-referrer" src="' +
      runtimeOrigin + "/?mode=" + (mode === "navigation" || mode === "runtime-navigation" ? mode : "probe") + '"></iframe>');
  });
  appOrigin = await listen(app);
});
test.afterEach(async () => { await Promise.all([stop(app), stop(runtime)]); });

test("I2: opaque sandbox blocks parent DOM, cookie, storage and fetch/image canaries", async ({ page }) => {
  await page.goto(appOrigin);
  const frame = page.frameLocator('iframe[title="Simulador"]');
  await frame.getByRole("button", { name: "Testar" }).click();
  await expect(frame.locator("#result")).toHaveText('{"dom":false,"cookie":false,"storage":false,"network":false}');
  await expect(page.getByRole("heading", { name: "Aplicação sintética" })).toBeVisible();
  await page.waitForTimeout(200);
  expect(requests).toEqual([]);
  expect(appCookieObservedByRuntime).toBe(false);
});

test("I2: characterize frame self-navigation to synthetic endpoint", async ({ page }, testInfo) => {
  await page.goto(appOrigin + "/?mode=navigation");
  await page.frameLocator('iframe[title="Simulador"]').getByRole("button", { name: "Navegar" }).click();
  // This is a characterization, not an approval gate. A positive canary blocks arbitrary JS release.
  await page.waitForTimeout(800);
  const escaped = requests.some(path => path.includes("kind=navigation"));
  await testInfo.attach("navigation-observation", {
    body: JSON.stringify({ escaped, requests }),
    contentType: "application/json",
  });
  console.log("I2_NAVIGATION_CANARY=" + (escaped ? "REACHED" : "NOT_OBSERVED"));
  expect(new URL(page.url()).origin).toBe(appOrigin);
  expect(await page.getByRole("heading", { name: "Aplicação sintética" }).isVisible()).toBe(true);
});

test("I2: characterize self-navigation within permitted runtime origin", async ({ page }, testInfo) => {
  await page.goto(appOrigin + "/?mode=runtime-navigation");
  await page.frameLocator('iframe[title="Simulador"]').getByRole("button", { name: "Navegar" }).click();
  await page.waitForTimeout(800);
  const escaped = requests.some(path => path.startsWith("runtime:"));
  await testInfo.attach("runtime-navigation-observation", {
    body: JSON.stringify({ escaped, requests }),
    contentType: "application/json",
  });
  console.log("I2_ALLOWED_ORIGIN_NAVIGATION_CANARY=" + (escaped ? "REACHED" : "NOT_OBSERVED"));
  expect(new URL(page.url()).origin).toBe(appOrigin);
});
