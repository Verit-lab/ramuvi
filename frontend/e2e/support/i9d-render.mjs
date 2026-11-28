// Opt-in I9-D rendering observation; only loopback, synthetic device token via stdin.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
let input = "";
for await (const chunk of process.stdin) input += chunk;
const fixture = JSON.parse(input);
assert.equal(fixture.origin, "http://127.0.0.1:13140");
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const f of fixture.fixtures) {
    for (let i = 0; i < 4; i++) {
      const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: "block" });
      await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ["arena-dev-device:" + fixture.classroom, fixture.token]);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send("Performance.enable");
      const unexpected = [];
      page.on("request", req => {
        const url = new URL(req.url());
        if (url.protocol === "http:" || url.protocol === "https:") {
          if (url.origin !== fixture.origin) unexpected.push(url.origin);
        }
      });
      const start = performance.now();
      await page.goto(fixture.origin + "/learn/journeys/" + f.id + "/content/" + f.stage, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: "Teoria de benchmark", exact: true }).waitFor();
      if (f.slots) await page.getByRole("slider", { name: "Capacidade" }).last().waitFor({ state: "attached" });
      assert.equal(await page.getByRole("slider", { name: "Capacidade" }).count(), Math.min(8, f.slots));
      const elapsed = performance.now() - start;
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const stats = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
      assert.deepEqual(unexpected, []);
      results.push({ slots: f.slots, trial: i, ready_ms: Math.round(elapsed), js_heap_used_bytes: stats.JSHeapUsedSize, dom_nodes: stats.Nodes, layout_duration_s: stats.LayoutDuration });
      await context.close();
    }
  }
  console.log(JSON.stringify(results));
} finally { await browser.close(); }
