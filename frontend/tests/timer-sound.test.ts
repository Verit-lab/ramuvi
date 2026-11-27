import assert from "node:assert/strict";
import test from "node:test";
import { timerSoundCue, type TimerSoundSample } from "../lib/timer-sound";
const sample = (remaining: number, status: TimerSoundSample["status"] = "RUNNING", id = "timer"): TimerSoundSample =>
  ({ id, status, remaining, deadline: 10000 });
test("five countdown ticks and one distinct expiration sound", () => {
  let previous = sample(6);
  const cues = [];
  for (const seconds of [5,4,3,2,1,0,0]) {
    const current = sample(seconds);
    cues.push(timerSoundCue(previous,current,10000-seconds*1000));
    previous=current;
  }
  assert.deepEqual(cues,["tick","tick","tick","tick","tick","end",null]);
});
test("no history replay, paused/cancelled/manual early finish, catch-up burst or duplicate tick", () => {
  assert.equal(timerSoundCue(null,sample(3),7000),null);
  assert.equal(timerSoundCue(sample(3),sample(3),7000),null);
  assert.equal(timerSoundCue(sample(3),sample(3,"PAUSED"),7000),null);
  assert.equal(timerSoundCue(sample(3,"PAUSED"),sample(3),7000),null);
  assert.equal(timerSoundCue(sample(3),sample(0,"CANCELLED"),10000),null);
  assert.equal(timerSoundCue(sample(3),sample(0,"FINISHED"),8000),null);
  assert.equal(timerSoundCue(sample(3),sample(0,"FINISHED"),10000),"end");
  assert.equal(timerSoundCue(sample(0),sample(0,"FINISHED"),10000),null);
  assert.equal(timerSoundCue(sample(9),sample(2),8000),"tick");
  assert.equal(timerSoundCue(sample(2),sample(32),8000),null);
  assert.equal(timerSoundCue(sample(3),sample(2,"RUNNING","other"),8000),null);
  assert.equal(timerSoundCue(sample(5,"READY"),sample(5),5000),"tick");
});
