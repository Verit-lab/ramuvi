import assert from "node:assert/strict";
import test from "node:test";
import { isInteractiveUnavailable, shouldStartStudy, requiresActivityCompletion } from "../lib/study-api";

test("ADR-0090: etapa interativa indisponível não registra início automático", () => {
  assert.equal(shouldStartStudy({ state: "CURRENT", interactiveStatus: "UNAVAILABLE" }), false);
  assert.equal(isInteractiveUnavailable({ interactiveStatus: "UNAVAILABLE" }), true);
});

test("etapas convencionais, disponíveis e respostas de servidor antigo mantêm o comportamento", () => {
  assert.equal(shouldStartStudy({ state: "CURRENT", interactiveStatus: "NONE" }), true);
  assert.equal(shouldStartStudy({ state: "CURRENT", interactiveStatus: "AVAILABLE" }), true);
  assert.equal(shouldStartStudy({ state: "CURRENT" }), true);
  assert.equal(shouldStartStudy({ state: "COMPLETED", interactiveStatus: "NONE" }), false);
  assert.equal(isInteractiveUnavailable({}), false);
});

test("automatic completion is explicit and backward compatible", () => {
  assert.equal(requiresActivityCompletion({completionRule:"ACTIVITY_SUBMITTED"}),true);
  assert.equal(requiresActivityCompletion({completionRule:"ACTIVITY_GRADED"}),true);
  assert.equal(requiresActivityCompletion({completionRule:"MANUAL"}),false);
  assert.equal(requiresActivityCompletion({}),false);
});
