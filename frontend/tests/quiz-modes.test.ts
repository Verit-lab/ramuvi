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

test("both Quiz modes keep their own runtime and pedagogical contract", () => {
  const arena = readFileSync(resolve(process.cwd(), "components/teacher/ArenaView.tsx"), "utf8");
  const modes = readFileSync(resolve(process.cwd(), "components/arena/dynamics/QuizModeSwitch.tsx"), "utf8");
  // Each mode still renders its own existing panel; the switch only selects which.
  assert.match(arena, /\{quizModeSwitch\}\s*<QuizPanel/);
  assert.match(arena, /\{quizModeSwitch\}\s*<LearningCheckPanel/);
  assert.match(modes, /Questões da atividade · vale XP/);
  assert.match(modes, /data-testid="quiz-mode-in-progress"/);
  assert.match(modes, /Verificar aprendizagem · evidência, sem XP/);
  // A-02: honest about the projector gap instead of silently showing a waiting screen.
  assert.match(modes, /não aparece no projetor/);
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
