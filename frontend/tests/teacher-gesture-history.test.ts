import assert from "node:assert/strict";
import test from "node:test";
import { TeacherGestureHistory, gestureDirection } from "../lib/teacher-gesture-history";
const home = "?tela=turma&turma=c1";
const arena = "?tela=arena&turma=c1";
test("gesture authorizes only observed same-class Home/Arena history", () => {
  const h = new TeacherGestureHistory("doc", home);
  const initial = h.state();
  assert.equal(h.canTravel(1, initial, home), false);
  const next = h.push(arena);
  assert.equal(h.canTravel(-1, next, arena), true);
  assert.equal(h.canTravel(1, next, arena), false);
  assert.equal(h.restore(initial, home), true);
  assert.equal(h.canTravel(1, initial, home), true);
  assert.equal(h.canTravel(-1, initial, home), false);
  assert.equal(h.restore(next, arena), true);
  assert.equal(h.canTravel(-1, next, arena), true);
});
test("deep links, unknown entries, external state and stale markers never authorize a gesture", () => {
  const h = new TeacherGestureHistory("direct", arena);
  assert.equal(h.canTravel(-1, h.state(), arena), false);
  assert.equal(h.restore(null, home), false);
  const stale = new TeacherGestureHistory("old", home);
  assert.equal(h.canTravel(-1, stale.state(), arena), false);
  assert.equal(h.canTravel(-1, h.state(), home), false);
});
test("forward is discarded on a new branch; no cross-class or editor gesture", () => {
  const h = new TeacherGestureHistory("doc", home);
  const initial = h.state();
  h.push(arena);
  h.restore(initial, home);
  const edit = h.push("?tela=turma&turma=c1&aba=jornadas&jornada=nova");
  assert.equal(h.canTravel(-1, edit, "?tela=turma&turma=c1&aba=jornadas&jornada=nova"), false);
  h.restore(initial, home);
  assert.equal(h.canTravel(1, initial, home), false);
  const foreign = h.push("?tela=arena&turma=c2");
  assert.equal(h.canTravel(-1, foreign, "?tela=arena&turma=c2"), false);
});
test("gesture requires deliberate horizontal displacement and direction", () => {
  assert.equal(gestureDirection(100, 20), -1);
  assert.equal(gestureDirection(-100, 20), 1);
  assert.equal(gestureDirection(60, 0), null);
  assert.equal(gestureDirection(100, 90), null);
  assert.equal(gestureDirection(0, 100), null);
});
