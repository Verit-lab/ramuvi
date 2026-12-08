import assert from "node:assert/strict";
import test from "node:test";
import { emptyLearningCheckProjectorState, type LearningCheckProjectorState } from "../lib/learning-check-api";
import { learningCheckIsProjectable, projectedCheckOptions } from "../lib/learning-check-projection";
import { learningCheckPhase } from "../lib/interaction-lifecycle";

function state(overrides: Partial<LearningCheckProjectorState>): LearningCheckProjectorState {
  return {
    ...emptyLearningCheckProjectorState(),
    runId: "run-1",
    status: "ACTIVE",
    prompt: "Qual JOIN preserva a tabela esquerda?",
    options: [
      { key: "c", label: "RIGHT JOIN", position: 2 },
      { key: "a", label: "INNER JOIN", position: 0 },
      { key: "b", label: "LEFT JOIN", position: 1 },
    ],
    acceptsResponses: true,
    responseCount: 3,
    ...overrides,
  };
}

test("before reveal the projector shows options in author order without counts or answer key", () => {
  const options = projectedCheckOptions(state({ correctOptionKey: "b", choiceDistribution: { b: 3 } }));
  assert.deepEqual(options.map((option) => `${option.letter}:${option.key}`), ["A:a", "B:b", "C:c"]);
  // Even if a stale payload carried data, nothing is shown until the server marks results public.
  assert.ok(options.every((option) => option.count === null && option.percent === null && !option.correct));
});

test("after reveal the projector shows the aggregate distribution and marks the correct option", () => {
  const options = projectedCheckOptions(state({
    acceptsResponses: false,
    resultsVisiblePublicly: true,
    choiceDistribution: { a: 1, b: 3 },
    correctOptionKey: "b",
  }));
  assert.deepEqual(options.map((option) => [option.key, option.count, option.percent, option.correct]), [
    ["a", 1, 25, false],
    ["b", 3, 75, true],
    ["c", 0, 0, false],
  ]);
});

test("a revealed check with no responses shows zero percent, not NaN", () => {
  const options = projectedCheckOptions(state({ resultsVisiblePublicly: true, choiceDistribution: {}, responseCount: 0 }));
  assert.ok(options.every((option) => option.percent === 0));
});

test("only an opened check is projectable; prepared or empty ones stay private", () => {
  assert.equal(learningCheckIsProjectable(null), false);
  assert.equal(learningCheckIsProjectable(emptyLearningCheckProjectorState()), false);
  assert.equal(learningCheckIsProjectable(state({ status: "CREATED" })), false);
  assert.equal(learningCheckIsProjectable(state({})), true);
  assert.equal(learningCheckIsProjectable(state({ status: "CLOSED" })), true);
});

test("teacher panel and projector share the formative phase labels", () => {
  assert.equal(learningCheckPhase(null), "PREPARAR");
  assert.equal(learningCheckPhase({ status: "CREATED", acceptsResponses: false, resultsVisiblePublicly: false }), "PREPARADA");
  assert.equal(learningCheckPhase({ status: "ACTIVE", acceptsResponses: true, resultsVisiblePublicly: false }), "EM ANDAMENTO");
  assert.equal(learningCheckPhase({ status: "ACTIVE", acceptsResponses: false, resultsVisiblePublicly: false }), "RESPOSTAS BLOQUEADAS");
  assert.equal(learningCheckPhase({ status: "ACTIVE", acceptsResponses: false, resultsVisiblePublicly: true }), "CORREÇÃO REVELADA");
  assert.equal(learningCheckPhase({ status: "CLOSED", acceptsResponses: false, resultsVisiblePublicly: true }), "ENCERRADA");
});
