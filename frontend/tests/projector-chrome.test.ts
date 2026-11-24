import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  normalizeProjectorFontScale,
  PROJECTOR_CHROME_IDLE_MS,
  projectorChromeCanAutoHide,
  projectorConnectionFailure,
  projectorConnectionLabel,
  projectorJoinVisible,
  stepProjectorFontScale,
} from "../lib/projector-chrome";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const projector = read("components/ProjectorView.tsx");
const reader = read("components/ProjectedMaterialReader.tsx");
const readerCss = read("components/ProjectedMaterialReader.module.css");
const projectorCss = read("components/ProjectorView.module.css");

const base = { pinned: false, sessionFinished: false, stageActive: true, connection: "online" as const };

test("v0.12.5 bars retract after 5s only during a presentation/dynamic or an ended session", () => {
  assert.equal(PROJECTOR_CHROME_IDLE_MS, 5_000);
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

test("v0.12.5 projected reader shows the real title without the guided-reading eyebrow", () => {
  assert.doesNotMatch(reader, /LEITURA GUIADA/);
  assert.doesNotMatch(reader, /MATERIAL DA AULA/);
  assert.match(reader, /<h1>\{material\.title\}<\/h1>/);
  assert.match(reader, /Revisão \{material\.revision\}/);
  assert.match(reader, /ResizeObserver/, "reading position is restored on reflow");
  assert.match(readerCss, /var\(--material-scale, 1\)/);
});

test("v0.12.5 hidden chrome is inert, collapses its row and keeps the overlay timer in the stage", () => {
  assert.equal((projector.match(/inert=\{chromeHidden\}/g) ?? []).length, 2);
  assert.match(projectorCss, /\.chromeHidden \.chromeSlot \{ grid-template-rows: 0fr;/);
  assert.match(projectorCss, /prefers-reduced-motion: reduce\) \{\n  \.chromeSlot \{ transition: none; \}/);
  const footer = projector.slice(projector.indexOf("<footer"), projector.indexOf("</footer>"));
  assert.doesNotMatch(footer, /role="timer"/);
  assert.match(projector, /data-testid="projector-material-timer"/);
  assert.match(projector, /window\.removeEventListener\(name, wake\)/);
  assert.match(projector, /window\.clearTimeout\(timeout\)/);
});

test("v0.12.5 QR, pin and fullscreen are separate named controls", () => {
  assert.match(projector, /"Ocultar QR de ingresso" : "Mostrar QR de ingresso"/);
  assert.match(projector, /"Liberar barras para ocultar automaticamente" : "Fixar barras visíveis"/);
  assert.match(projector, /"Sair da tela cheia" : "Entrar em tela cheia"/);
  assert.match(projector, /\{joinVisible \? \(/);
});
