import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bossPhase, pollPhase, quizPhase, wordCloudPhase } from "../lib/interaction-lifecycle";

// Characterization of the labels that panels and projector showed in a4fd022.
test("Quiz phases", () => {
  assert.deepEqual(["READY", "OPEN", "LOCKED", "REVEALED", "CLOSED"].map(quizPhase),
    ["PREPARAR", "EM ANDAMENTO", "RESULTADO", "RESULTADO", "ENCERRADO"]);
});

test("Enquete phases", () => {
  assert.deepEqual(["OPEN", "REVEALED", "CLOSED"].map(pollPhase), ["EM ANDAMENTO", "RESULTADO", "ENCERRADO"]);
});

test("Nuvem phases", () => {
  assert.deepEqual(["COLLECTING", "REVEALED", "CLOSED"].map(wordCloudPhase), ["EM ANDAMENTO", "RESULTADO", "ENCERRADO"]);
});

test("Boss phases derive from HP", () => {
  assert.equal(bossPhase(null), "PREPARAR");
  assert.equal(bossPhase(undefined), "PREPARAR");
  assert.equal(bossPhase({ currentHp: 40 }), "EM ANDAMENTO");
  assert.equal(bossPhase({ currentHp: 0 }), "RESULTADO");
});

test("teacher panels and projector use the single phase definition", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
  const sources = ["components/QuizPanel.tsx", "components/PollPanel.tsx", "components/WordCloudPanel.tsx",
    "components/ProjectorView.tsx", "components/teacher/ArenaView.tsx"].map(read);
  for (const source of sources) {
    assert.match(source, /from "@\/lib\/interaction-lifecycle"/);
    assert.doesNotMatch(source, /function (statusLabel|quizLifecycleLabel|pollLifecycleLabel|wordCloudLifecycleLabel|bossLifecycleLabel)\(/);
  }
});
