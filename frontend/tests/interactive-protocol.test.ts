import assert from "node:assert/strict";
import test from "node:test";
import { createInteractiveEventReceiver, decodeInteractiveEvent, type InteractiveEvent } from "../lib/interactive-protocol";

test("strict interactive event schema rejects extra fields, invalid bounds and unknown versions", () => {
  assert.deepEqual(decodeInteractiveEvent({ version: 1, type: "resize", height: 400 }), { version: 1, type: "resize", height: 400 });
  for (const value of [
    null, [], "ready", { version: 2, type: "ready" },
    { version: 1, type: "ready", token: "synthetic" },
    { version: 1, type: "completed", score: 100 },
    { version: 1, type: "resize", height: Infinity },
    { version: 1, type: "resize", height: 1601 },
    { version: 1, type: "resize", height: 159 },
    { version: 1, type: "resize", height: 400.5 },
    { version: 1, type: "resize", height: "400" },
    { version: 1, type: "fetch", url: "/api" },
  ]) assert.equal(decodeInteractiveEvent(value), null);
});

test("receiver requires ready, ignores duplicates, and cannot receive after disposal", () => {
  const events: InteractiveEvent[] = [];
  const receiver = createInteractiveEventReceiver(event => events.push(event), () => 0);
  assert.equal(receiver.receive({ version: 1, type: "completed" }), false);
  assert.equal(receiver.receive({ version: 1, type: "ready" }), true);
  assert.equal(receiver.receive({ version: 1, type: "ready" }), false);
  assert.equal(receiver.receive({ version: 1, type: "resize", height: 400 }), true);
  assert.equal(receiver.receive({ version: 1, type: "completed" }), true);
  assert.equal(receiver.receive({ version: 1, type: "completed" }), false);
  receiver.dispose();
  assert.equal(receiver.receive({ version: 1, type: "resize", height: 500 }), false);
  assert.deepEqual(events.map(event => event.type), ["ready", "resize", "completed"]);
});

test("rate limit counts invalid messages too and resets on next window", () => {
  let time = 0;
  const events: InteractiveEvent[] = [];
  const receiver = createInteractiveEventReceiver(event => events.push(event), () => time);
  assert.equal(receiver.receive({ version: 1, type: "ready" }), true);
  for (let index = 0; index < 9; index++) receiver.receive(null);
  assert.equal(receiver.receive({ version: 1, type: "resize", height: 400 }), false);
  time = 1000;
  assert.equal(receiver.receive({ version: 1, type: "resize", height: 400 }), true);
  assert.equal(events.length, 2);
});
