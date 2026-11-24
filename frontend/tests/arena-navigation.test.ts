import assert from "node:assert/strict";
import test from "node:test";
import {
  ARENA_NAV_ENTRIES,
  ARENA_NAV_GROUPS,
  arenaNavEntryActive,
  type ArenaNavEntry,
} from "../components/arena/live/arena-navigation";

const groupOf = (id: string) => ARENA_NAV_GROUPS.find((group) => group.entries.some((entry) => entry.id === id))?.id;
const entry = (id: string) => ARENA_NAV_ENTRIES.find((item) => item.id === id) as ArenaNavEntry;

test("v0.12.6 navigation groups entries by pedagogical purpose", () => {
  assert.deepEqual(ARENA_NAV_GROUPS.map((group) => group.id), ["interactions", "gamification", "conduct"]);
  for (const id of ["quiz", "poll", "wordcloud", "buzzer"]) assert.equal(groupOf(id), "interactions", id);
  for (const id of ["boss", "ranking", "score"]) assert.equal(groupOf(id), "gamification", id);
  for (const id of ["attendance", "draw", "timer", "groups"]) assert.equal(groupOf(id), "conduct", id);
});

test("v0.12.6 every previous destination stays reachable exactly once", () => {
  const dynamics = ["draw", "quiz", "learning-check", "poll", "wordcloud", "buzzer", "boss"];
  const tools = ["attendance", "timer", "groups", "ranking", "score"];
  const reachedDynamics = ARENA_NAV_ENTRIES.flatMap((item) => item.kind === "dynamic" ? [item.target, ...(item.covers ?? [])] : []);
  const reachedTools = ARENA_NAV_ENTRIES.flatMap((item) => item.kind === "tool" ? [item.target] : []);
  assert.deepEqual([...reachedDynamics].sort(), [...dynamics].sort());
  assert.deepEqual([...reachedTools].sort(), [...tools].sort());
  assert.equal(new Set(ARENA_NAV_ENTRIES.map((item) => item.id)).size, ARENA_NAV_ENTRIES.length, "ids are unique");
});

test("v0.12.6 a tool is current only while open; a dynamic for its own screen", () => {
  assert.equal(arenaNavEntryActive(entry("draw"), "draw", null), true);
  assert.equal(arenaNavEntryActive(entry("draw"), "quiz", null), false);
  assert.equal(arenaNavEntryActive(entry("timer"), "draw", "timer"), true);
  assert.equal(arenaNavEntryActive(entry("timer"), "draw", null), false);
  // Opening a tool drawer does not unmark the primary dynamic underneath it.
  assert.equal(arenaNavEntryActive(entry("draw"), "draw", "timer"), true);
});

test("v0.12.6 Quiz is one entry covering the formative Learning Check mode", () => {
  const quiz = entry("quiz");
  assert.equal(ARENA_NAV_ENTRIES.some((item) => item.id === "learning-check"), false, "no second entry");
  assert.equal(arenaNavEntryActive(quiz, "quiz", null), true);
  assert.equal(arenaNavEntryActive(quiz, "learning-check", null), true, "stays current in the formative mode");
  assert.equal(arenaNavEntryActive(quiz, "poll", null), false);
});
