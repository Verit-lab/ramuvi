import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  normalizeProjectorFontScale,
  PROJECTOR_CHROME_IDLE_MS,
  PROJECTOR_CHROME_REVEAL_EVENTS,
  projectorBarVisible,
  projectorChromeCanAutoHide,
  projectorChromeRevealsOn,
  projectorHotZoneBar,
  projectorHotZonePx,
  projectorKeyRevealsHeader,
  projectorConnectionFailure,
  projectorConnectionLabel,
  projectorJoinVisible,
  stepProjectorFontScale,
} from "../lib/projector-chrome";
import { leadingMarkdownHeading, materialBodyRepeatsTitle, normalizeMaterialTitle } from "../lib/material-title-dedupe";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const projector = read("components/ProjectorView.tsx");
const reader = read("components/ProjectedMaterialReader.tsx");
const readerCss = read("components/ProjectedMaterialReader.module.css");
const projectorCss = read("components/ProjectorView.module.css");

const base = { pinned: false, sessionFinished: false, stageActive: true, connection: "online" as const };

test("bars retract after ~3s only during a presentation/dynamic or an ended session", () => {
  assert.equal(PROJECTOR_CHROME_IDLE_MS, 3_000);
  assert.equal(projectorChromeCanAutoHide(base), true);
  assert.equal(projectorChromeCanAutoHide({ ...base, stageActive: false }), false, "waiting keeps bars visible");
  assert.equal(projectorChromeCanAutoHide({ ...base, stageActive: false, sessionFinished: true, connection: "offline" }), true);
  assert.equal(projectorChromeCanAutoHide({ ...base, pinned: true }), false);
});

test("v0.12.5 a real connection failure keeps the bars and status visible", () => {
  for (const connection of ["offline", "reconnecting"] as const) {
    assert.equal(projectorConnectionFailure({ sessionFinished: false, connection }), true);
    assert.equal(projectorChromeCanAutoHide({ ...base, connection }), false);
  }
  assert.equal(projectorConnectionFailure({ sessionFinished: true, connection: "offline" }), false);
  assert.equal(projectorConnectionFailure({ sessionFinished: false, connection: "connecting" }), false);
});

test("v0.12.5 ended sessions read Encerrada and never offer the join QR", () => {
  assert.equal(projectorConnectionLabel("offline", true), "Encerrada");
  assert.equal(projectorConnectionLabel("offline", false), "Offline");
  assert.equal(projectorConnectionLabel("online", false), "Sincronizado");
  assert.equal(projectorConnectionLabel("reconnecting", false), "Reconectando");
  assert.equal(projectorJoinVisible(true, true), false);
  assert.equal(projectorJoinVisible(false, false), false);
  assert.equal(projectorJoinVisible(false, true), true);
});

test("v0.12.5 local font scale is bounded and tolerates corrupted storage", () => {
  assert.equal(normalizeProjectorFontScale(null), 1);
  assert.equal(normalizeProjectorFontScale("abc"), 1);
  assert.equal(normalizeProjectorFontScale("1.3"), 1.3);
  assert.equal(normalizeProjectorFontScale(9), 1);
  assert.equal(stepProjectorFontScale(1, 1), 1.15);
  assert.equal(stepProjectorFontScale(1, -1), 0.85);
  assert.equal(stepProjectorFontScale(0.85, -1), 0.85);
  assert.equal(stepProjectorFontScale(1.75, 1), 1.75);
});

test("projected reader shows the real title once and keeps the revision out of the stage", () => {
  assert.doesNotMatch(reader, /LEITURA GUIADA/);
  assert.doesNotMatch(reader, /MATERIAL DA SESSÃO/);
  assert.match(reader, /\{!titleInBody && <header className=\{styles\.heading\}>\s*<h1>\{material\.title\}<\/h1>/);
  assert.match(reader, /className="sr-only" data-testid="projector-material-revision">\s*Revisão \{material\.revision\}/);
  assert.match(reader, /ResizeObserver/, "reading position is restored on reflow");
  assert.match(readerCss, /var\(--material-scale, 1\)/);
});

test("hidden bars are inert overlays that never reflow the stage, timer stays in the stage", () => {
  assert.match(projector, /inert=\{!headerVisible\}/);
  assert.match(projector, /inert=\{!footerVisible\}/);
  assert.match(projectorCss, /\.chromeOverlay \.chromeSlot \{\n  position: fixed;/);
  assert.match(projectorCss, /\.chromeOverlay \{ grid-template-rows: 0 minmax\(0, 1fr\) 0; \}/);
  assert.doesNotMatch(projectorCss, /grid-template-rows: 0fr/, "bars no longer collapse grid rows");
  assert.match(projectorCss, /prefers-reduced-motion: reduce\) \{\n  \.chromeOverlay \.chromeSlot,/);
  const footer = projector.slice(projector.indexOf("<footer"), projector.indexOf("</footer>"));
  assert.doesNotMatch(footer, /role="timer"/);
  assert.match(projector, /data-testid="projector-material-timer"/);
  assert.match(projectorCss, /\[data-footer="visible"\] \.materialTimer/, "timer floats above a revealed footer");
  assert.match(projector, /window\.removeEventListener\("pointermove", onPointerMove\)/);
  assert.match(projector, /window\.clearTimeout\(timers\[bar\]\)/);
});

test("scroll, wheel and reading keys never reveal the bars", () => {
  for (const type of ["wheel", "scroll", "touchmove", "pointerdown"]) {
    assert.equal(projectorChromeRevealsOn(type), false, type);
  }
  for (const type of PROJECTOR_CHROME_REVEAL_EVENTS) assert.equal(projectorChromeRevealsOn(type), true);
  for (const key of ["ArrowDown", "PageDown", " ", "End", "Shift", "j"]) {
    assert.equal(projectorKeyRevealsHeader(key), false, key);
  }
  assert.equal(projectorKeyRevealsHeader("Tab"), true);
  // The component only subscribes to intent events, never to scrolling.
  const effect = projector.slice(projector.indexOf("if (!chromeAutoHide) return;"), projector.indexOf("}, [chromeAutoHide]);"));
  const listeners = [...effect.matchAll(/window\.addEventListener\("([a-z]+)"/g)].map((match) => match[1]);
  assert.deepEqual(listeners.sort(), [...PROJECTOR_CHROME_REVEAL_EVENTS].sort());
  assert.doesNotMatch(projector, /addEventListener\("(wheel|scroll|touchmove)"/);
  // A pointer move over the reading area (mid-screen) is not a reveal.
  assert.equal(projectorHotZoneBar(400, 768), null);
  assert.equal(projectorHotZoneBar(120, 768), null);
  assert.equal(projectorHotZoneBar(640, 768), null);
});

test("edge hot zones reveal only their own bar", () => {
  assert.equal(projectorHotZonePx(768), 54);
  assert.equal(projectorHotZonePx(400), 40, "never thinner than 40px");
  assert.equal(projectorHotZonePx(2160), 72, "never thicker than 72px");
  assert.ok(projectorHotZonePx(844, true) > projectorHotZonePx(844), "touch gets a finger-sized strip");
  assert.equal(projectorHotZoneBar(0, 768), "header");
  assert.equal(projectorHotZoneBar(50, 768), "header");
  assert.equal(projectorHotZoneBar(767, 768), "footer");
  assert.equal(projectorHotZoneBar(720, 768), "footer");
  assert.equal(projectorHotZoneBar(Number.NaN, 768), null);
  assert.equal(projectorHotZoneBar(10, 0), null);
  // Independence: engaging one bar says nothing about the other.
  const header = projectorBarVisible({ autoHide: true, engaged: true, focused: false });
  const footer = projectorBarVisible({ autoHide: true, engaged: false, focused: false });
  assert.deepEqual([header, footer], [true, false]);
  assert.equal(projectorBarVisible({ autoHide: true, engaged: false, focused: true }), true, "keyboard focus keeps a bar");
});

test("pinning keeps both bars visible regardless of intent", () => {
  const autoHide = projectorChromeCanAutoHide({ ...base, pinned: true });
  assert.equal(autoHide, false);
  assert.equal(projectorBarVisible({ autoHide, engaged: false, focused: false }), true);
});

test("title dedup: a body opening with the same title wins, different titles keep both", () => {
  assert.equal(materialBodyRepeatsTitle("Normalização de Bancos", "# Normalização de Bancos\n\nTexto", "MARKDOWN"), true);
  assert.equal(materialBodyRepeatsTitle("Normalização de Bancos", "\n\n#  **normalizacao  de bancos** #\n", "MARKDOWN"), true);
  assert.equal(materialBodyRepeatsTitle("Normalização de Bancos:", "Normalização de Bancos\n===\n", "MARKDOWN"), true);
  assert.equal(materialBodyRepeatsTitle("Normalização", "## Normalização\n", "MARKDOWN"), true);
  assert.equal(materialBodyRepeatsTitle("Normalização de Bancos", "# Introdução\n\n# Normalização de Bancos", "MARKDOWN"), false);
  assert.equal(materialBodyRepeatsTitle("Normalização de Bancos", "Intro.\n\n# Normalização de Bancos", "MARKDOWN"), false);
  assert.equal(materialBodyRepeatsTitle("Normalização de Bancos", "# Normalização de Bancos II", "MARKDOWN"), false);
  assert.equal(materialBodyRepeatsTitle("Normalização", "# Normalização", "PLAIN_TEXT"), false);
  assert.equal(materialBodyRepeatsTitle("", "# ", "MARKDOWN"), false);
  assert.equal(leadingMarkdownHeading("- item\n---"), null, "a list followed by a rule is not a setext heading");
  assert.equal(leadingMarkdownHeading("#hashtag"), null);
  assert.equal(normalizeMaterialTitle("[Aula 1](https://x.y) — `SQL`"), "aula 1 — sql");
});

test("v0.12.5 QR, pin and fullscreen are separate named controls", () => {
  assert.match(projector, /"Ocultar QR de ingresso" : "Mostrar QR de ingresso"/);
  assert.match(projector, /"Liberar barras para ocultar automaticamente" : "Fixar barras visíveis"/);
  assert.match(projector, /"Sair da tela cheia" : "Entrar em tela cheia"/);
  assert.match(projector, /\{joinVisible \? \(/);
});
