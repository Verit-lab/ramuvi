import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { learningCheckInProgress, quizRoundInProgress } from "../lib/quiz-modes";

test("a Quiz round is in progress only while students can see it", () => {
  assert.equal(quizRoundInProgress(undefined), false);
  assert.equal(quizRoundInProgress(null), false);
  assert.equal(quizRoundInProgress("READY"), false, "prepared rounds are not shown to students");
  for (const status of ["OPEN", "LOCKED", "REVEALED"] as const) assert.equal(quizRoundInProgress(status), true, status);
  assert.equal(quizRoundInProgress("CLOSED"), false);
});

test("a Learning Check is in progress only while its run is active", () => {
  assert.equal(learningCheckInProgress(null), false);
  assert.equal(learningCheckInProgress("CREATED"), false);
  assert.equal(learningCheckInProgress("ACTIVE"), true);
  assert.equal(learningCheckInProgress("CLOSED"), false);
});

test("both Quiz modes keep their own pedagogical contract in the mode switch", () => {
  // Which panel each mode renders, and that it sits in the tabpanel, is asserted
  // in the rendered DOM by e2e/arena-shell.spec.ts (v0.12.7: no JSX-layout regex).
  const modes = readFileSync(resolve(process.cwd(), "components/arena/dynamics/QuizModeSwitch.tsx"), "utf8");
  assert.match(modes, /Questões da atividade · vale XP/);
  assert.match(modes, /data-testid="quiz-mode-in-progress"/);
  assert.match(modes, /Verificar aprendizagem · evidência, sem XP/);
  // v0.12.7 (R-1): the formative check is projected, so the A-02 disclaimer is gone.
  assert.doesNotMatch(modes, /não aparece no projetor/);
});

test("the Quiz entry keeps the current mode and otherwise opens where a round runs", async () => {
  const { quizEntryMode } = await import("../lib/quiz-modes");
  assert.equal(quizEntryMode({ current: "learning-check", quizInProgress: true, checkInProgress: false }), "learning-check",
    "re-selecting the highlighted entry never switches mode silently");
  assert.equal(quizEntryMode({ current: "quiz", quizInProgress: false, checkInProgress: true }), "quiz");
  assert.equal(quizEntryMode({ current: null, quizInProgress: false, checkInProgress: true }), "learning-check");
  assert.equal(quizEntryMode({ current: null, quizInProgress: true, checkInProgress: true }), "quiz");
  assert.equal(quizEntryMode({ current: null, quizInProgress: false, checkInProgress: false }), "quiz");
});
