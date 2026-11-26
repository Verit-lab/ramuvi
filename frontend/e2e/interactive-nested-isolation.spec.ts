import { test, expect } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { createSocket, type Socket } from "node:dgram";
import type { AddressInfo } from "node:net";
import { buildExperimentalShell, interactiveShellHeaders } from "../lib/interactive-sandbox-profile";

// Laboratory only. No real API, credentials, external traffic, or imported user data.
let app: Server;
let shell: Server;
let appOrigin: string;
let shellOrigin: string;
let canaries: string[];
let cookieHeaders: string[];
let udp: Socket;
let udpPackets: number;
let udpPort: number;

async function listen(server: Server, host: string) {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return "http://" + host + ":" + (server.address() as AddressInfo).port;
}
async function stop(server: Server) {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
}

test.beforeEach(async () => {
  canaries = [];
  cookieHeaders = [];
  udpPackets = 0;
  udp = createSocket("udp4");
  udp.on("message", () => { udpPackets++; });
  await new Promise<void>(resolve => udp.bind(0, "127.0.0.1", resolve));
  udpPort = udp.address().port;
  shell = createServer((req, res) => {
    cookieHeaders.push(req.headers.cookie ?? "");
    if (req.url !== "/shell") {
      canaries.push("shell:" + req.url);
      res.writeHead(404); res.end(); return;
    }
    const probe = "<!doctype html><html><body><button id='probe'>Testar</button><output id='result'></output><button id='navigate'>Navegar</button><button id='channels'>Canais</button><output id='channels-result'></output><script>" +
      "document.querySelector('#probe').onclick=async()=>{" +
      "const r={parent:false,top:false,cookieRead:false,cookieWrite:false,storage:false,fetch:false};" +
      "try{void parent.document.body;r.parent=true}catch{};" +
      "try{void top.document.body;r.top=true}catch{};" +
      "try{r.cookieRead=/synthetic_(app|shell)=/.test(document.cookie);document.cookie='synthetic_probe=written; path=/';r.cookieWrite=document.cookie.includes('synthetic_probe=')}catch{};" +
      "try{localStorage.setItem('synthetic','x');r.storage=true}catch{};" +
      "try{await fetch(" + JSON.stringify(shellOrigin + "/canary?fetch") + ");r.fetch=true}catch{};" +
      "new Image().src=" + JSON.stringify(shellOrigin + "/canary?image") + ";" +
      "document.querySelector('#result').textContent=JSON.stringify(r);};" +
      "document.querySelector('#navigate').onclick=()=>{location.href=" + JSON.stringify(shellOrigin + "/canary?navigation") + "};" +
      "document.querySelector('#channels').onclick=async()=>{" +
      "const r={beacon:false,websocket:false,popup:false,rtc:'unavailable'};" +
      "try{r.beacon=navigator.sendBeacon(" + JSON.stringify(appOrigin + "/canary?beacon") + ",'synthetic')}catch{};" +
      "try{const ws=new WebSocket(" + JSON.stringify(appOrigin.replace("http:", "ws:") + "/canary?socket") + ");ws.onopen=()=>{r.websocket=true;ws.close()};ws.onerror=()=>{};}catch{};" +
      "try{const pop=window.open(" + JSON.stringify(appOrigin + "/canary?popup") + ");r.popup=!!pop;pop?.close()}catch{};" +
      "try{if(typeof RTCPeerConnection==='function'){const pc=new RTCPeerConnection({iceServers:[{urls:" + JSON.stringify("stun:127.0.0.1:" + udpPort) + "}]});r.rtc='created';pc.createDataChannel('synthetic');await pc.setLocalDescription(await pc.createOffer());await new Promise(resolve=>setTimeout(resolve,1200));pc.close();r.rtc='closed';}}catch{r.rtc='blocked-or-error'};" +
      "document.querySelector('#channels-result').textContent=JSON.stringify(r);};" +
      "</script></body></html>";
    res.writeHead(200, interactiveShellHeaders(appOrigin, true));
    res.end(buildExperimentalShell(probe));
  });
  shellOrigin = await listen(shell, "localhost");
  app = createServer((req, res) => {
    if (req.url !== "/") {
      canaries.push("app:" + req.url); res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; frame-src " + shellOrigin,
      "Cache-Control": "no-store",
    });
    res.end('<!doctype html><h1>Aplicação</h1><iframe title="Shell" sandbox="allow-scripts" referrerpolicy="no-referrer" src="' + shellOrigin + '/shell"></iframe>');
  });
  appOrigin = await listen(app, "127.0.0.1");
});
test.afterEach(async () => { await Promise.all([stop(app), stop(shell), new Promise<void>(resolve => udp.close(() => resolve()))]); });

test("nested srcdoc runs with opaque origin and inherited network restrictions", async ({ page, context }) => {
  await context.addCookies([
    { name: "synthetic_app", value: "app-canary", url: appOrigin },
    { name: "synthetic_shell", value: "shell-canary", url: shellOrigin },
  ]);
  await page.goto(appOrigin);
  const content = page.frameLocator('iframe[title="Shell"]').frameLocator('iframe[title="Conteúdo isolado"]');
  await content.getByRole("button", { name: "Testar" }).click({ timeout: 5000 });
  await expect(content.locator("#result")).toHaveText('{"parent":false,"top":false,"cookieRead":false,"cookieWrite":false,"storage":false,"fetch":false}');
  await page.waitForTimeout(200);
  expect(canaries).toEqual([]);
  expect(cookieHeaders.some(header => header.includes("synthetic_app="))).toBe(false);
  expect((await context.cookies()).some(cookie => cookie.name === "synthetic_probe")).toBe(false);
});

test("nested srcdoc cannot self-navigate to the shell's HTTP origin", async ({ page }) => {
  await page.goto(appOrigin);
  const content = page.frameLocator('iframe[title="Shell"]').frameLocator('iframe[title="Conteúdo isolado"]');
  await content.getByRole("button", { name: "Navegar" }).click({ timeout: 5000 });
  await page.waitForTimeout(800);
  expect(canaries).toEqual([]);
  await expect(page.getByRole("heading", { name: "Aplicação" })).toBeVisible();
});

test("nested sandbox blocks HTTP beacon, WebSocket and popup; characterize WebRTC UDP", async ({ page }, testInfo) => {
  await page.goto(appOrigin);
  const content = page.frameLocator('iframe[title="Shell"]').frameLocator('iframe[title="Conteúdo isolado"]');
  await content.getByRole("button", { name: "Canais" }).click({ timeout: 5000 });
  await expect(content.locator("#channels-result")).not.toBeEmpty({ timeout: 8000 });
  const result = JSON.parse(await content.locator("#channels-result").textContent() ?? "{}");
  expect(result.websocket).toBe(false);
  expect(result.popup).toBe(false);
  // sendBeacon may return true when queued then CSP rejects it; observe the network, not return value.
  expect(canaries).toEqual([]);
  console.log("I2_NESTED_RTC=" + result.rtc + "; UDP_PACKETS=" + udpPackets);
  await testInfo.attach("rtc-characterization", { body: JSON.stringify({ result, udpPackets }), contentType: "application/json" });
  // Observation, not an egress-zero assertion. Positive UDP is a release blocker.
});
