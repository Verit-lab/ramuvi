import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const manifest = readFileSync(resolve(process.cwd(), "app/manifest.ts"), "utf8");
const layout = readFileSync(resolve(process.cwd(), "app/layout.tsx"), "utf8");
const runtime = readFileSync(resolve(process.cwd(), "components/PwaRuntime.tsx"), "utf8");
const worker = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");
const dockerfile = readFileSync(resolve(process.cwd(), "Dockerfile"), "utf8");

test("manifest makes the join experience installable", () => {
  assert.match(manifest, /start_url: "\/join"/);
  assert.match(manifest, /display: "standalone"/);
  assert.match(manifest, /192x192/);
  assert.match(manifest, /512x512/);
  assert.match(layout, /manifest: "\/manifest\.webmanifest"/);
});

test("service worker caches shell and static assets but never API domain state", () => {
  assert.match(worker, /CACHE_PREFIX = "ramuvi-"/);
  // v0.12: caches created before the rebranding are still owned and evicted.
  assert.match(worker, /LEGACY_CACHE_PREFIXES = \["arena-dev-"\]/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /if \(isDomainRequest\(url\)\) return/);
});

test("offline navigation falls back only to interface shell", () => {
  assert.match(worker, /cache\.match\(OFFLINE_PAGE\)/);
  assert.match(worker, /request\.mode === "navigate"/);
});

test("client registers worker and treats installation as progressive enhancement", () => {
  assert.match(runtime, /navigator\.serviceWorker[\s\S]*\.register\("\/sw\.js"/);
  assert.match(runtime, /updateViaCache: "none"/);
  assert.match(runtime, /result\.update\(\)/);
  assert.match(runtime, /beforeinstallprompt/);
  assert.match(runtime, /Instalar Ramuvi/);
});

test("v0.10 worker discards stale join HTML and only evicts its own caches", () => {
  assert.doesNotMatch(worker, /cache\.put\("\/join"/);
  assert.doesNotMatch(worker, /caches\.match\("\/join"\)/);
  assert.match(worker, /name\.startsWith\(CACHE_PREFIX\)/);
  assert.match(worker, /url\.pathname\.startsWith\("\/ws\/"\)/);
  assert.match(worker, /request\.mode === "navigate"/);
  // Navigations always hit the network first; v0.13.0 I8 only refreshes the cached copy of the
  // static, data-free offline reader route — never /join or any SSR payload.
  assert.match(worker, /await fetch\(request\);/);
  assert.match(worker, /if \(url\.pathname === OFFLINE_READER && response\.ok\)/);
  assert.match(worker, /const OFFLINE_READER = "\/learn\/offline";/);
  assert.match(runtime, /setUpdateAvailable\(true\)/);
  assert.match(runtime, /Conclua sua resposta antes de atualizar/);
  assert.doesNotMatch(runtime, /onControllerChange[\s\S]{0,180}location\.reload/);
});

test("production standalone image includes the service worker and offline assets", () => {
  assert.match(dockerfile, /COPY --from=build --chown=arena:arena \/app\/public \.\/public/);
  assert.match(dockerfile, /CMD \["node", "server\.js"\]/);
});


test("Teach shell is revalidated online and foreground updates never auto-reload", () => {
  const teach = readFileSync(resolve(process.cwd(), "app/teach/page.tsx"), "utf8");
  assert.match(teach, /export const dynamic = "force-dynamic"/);
  assert.match(worker, /url\.pathname === "\/teach" \|\| url\.pathname\.startsWith\("\/teach\/"\)/);
  assert.match(worker, /fetch\(request, \{ cache: "no-store" \}\)/);
  assert.match(runtime, /addEventListener\("visibilitychange", onVisible\)/);
  assert.match(runtime, /removeEventListener\("visibilitychange", onVisible\)/);
  assert.doesNotMatch(runtime, /const onVisible[^\n]*location\.reload/);
});
