import assert from "node:assert/strict";
import test from "node:test";
import {
  ARENA_NAV_ENTRIES,
  ARENA_NAV_GROUPS,
  ARENA_NAV_PRIMARY_ENTRIES,
  ARENA_NAV_SECONDARY,
  ARENA_NAV_SECONDARY_ENTRIES,
  arenaCurrentDynamicLabel,
  arenaNavEntryActive,
  arenaNavEntryLabel,
  arenaNavSectionPinned,
  type ArenaNavEntry,
  type ArenaNavSecondarySection,
} from "../components/arena/live/arena-navigation";

const groupOf = (id: string) => ARENA_NAV_GROUPS.find((group) => group.entries.some((entry) => entry.id === id))?.id;
const sectionOf = (id: string) => ARENA_NAV_SECONDARY.find((section) => section.entries.some((entry) => entry.id === id))?.id;
const entry = (id: string) => ARENA_NAV_ENTRIES.find((item) => item.id === id) as ArenaNavEntry;
const section = (id: string) => ARENA_NAV_SECONDARY.find((item) => item.id === id) as ArenaNavSecondarySection;

test("I5.6 primary catalogue has exactly seven entries grouped by pedagogical purpose", () => {
  assert.deepEqual(ARENA_NAV_GROUPS.map((group) => group.id), ["conduct", "interactions", "followup"]);
  assert.equal(ARENA_NAV_PRIMARY_ENTRIES.length, 7);
  assert.deepEqual(ARENA_NAV_GROUPS.map((group) => group.entries.map((item) => item.label)), [
    ["Presença e acesso", "Sorteio", "Organizar turma"],
    ["Quiz", "Enquete", "Nuvem de Palavras"],
    ["Ranking"],
  ]);
  for (const id of ["attendance", "draw", "groups"]) assert.equal(groupOf(id), "conduct", id);
  for (const id of ["quiz", "poll", "wordcloud"]) assert.equal(groupOf(id), "interactions", id);
  assert.equal(groupOf("ranking"), "followup");
});

test("I5.6 Timer, Pontuação rápida, Buzzer and Boss Battle leave the primary catalogue but stay in the registry", () => {
  for (const id of ["timer", "score", "buzzer", "boss"]) {
    assert.equal(groupOf(id), undefined, `${id} must not be primary`);
    assert.ok(ARENA_NAV_SECONDARY_ENTRIES.includes(entry(id)), `${id} must be secondary`);
  }
  assert.deepEqual(ARENA_NAV_SECONDARY.map((item) => item.id), ["tools", "legacy"]);
  for (const id of ["timer", "score", "buzzer"]) assert.equal(sectionOf(id), "tools", id);
  assert.equal(sectionOf("boss"), "legacy");
  // Tools are always visible; only the legacy block is behind a clearly named disclosure.
  assert.equal(section("tools").disclosure, undefined);
  assert.equal(section("legacy").disclosure?.label, "Dinâmicas legadas");
  // Timer and Pontuação rápida stay drawers over the current dynamic; Buzzer keeps its own screen action.
  assert.equal(entry("timer").kind, "tool");
  assert.equal(entry("score").kind, "tool");
  assert.equal(entry("buzzer").kind, "dynamic");
  assert.equal(entry("boss").kind, "dynamic");
  assert.match(entry("buzzer").hint ?? "", /área principal/, "Buzzer must not promise running on top of Quiz");
});

test("I5.6 every previous destination stays reachable exactly once (primary ∪ secondary)", () => {
  const dynamics = ["draw", "quiz", "learning-check", "poll", "wordcloud", "buzzer", "boss"];
  const tools = ["attendance", "timer", "groups", "ranking", "score"];
  const reachedDynamics = ARENA_NAV_ENTRIES.flatMap((item) => item.kind === "dynamic" ? [item.target, ...(item.covers ?? [])] : []);
  const reachedTools = ARENA_NAV_ENTRIES.flatMap((item) => item.kind === "tool" ? [item.target] : []);
  assert.deepEqual([...reachedDynamics].sort(), [...dynamics].sort());
  assert.deepEqual([...reachedTools].sort(), [...tools].sort());
  assert.equal(new Set(ARENA_NAV_ENTRIES.map((item) => item.id)).size, ARENA_NAV_ENTRIES.length, "ids are unique");
  assert.equal(ARENA_NAV_ENTRIES.length, ARENA_NAV_PRIMARY_ENTRIES.length + ARENA_NAV_SECONDARY_ENTRIES.length);
  assert.equal(ARENA_NAV_PRIMARY_ENTRIES.filter((item) => ARENA_NAV_SECONDARY_ENTRIES.includes(item)).length, 0, "tiers are disjoint");
});

test("v0.12.6 a tool is current only while open; a dynamic for its own screen", () => {
  assert.equal(arenaNavEntryActive(entry("draw"), "draw", null), true);
  assert.equal(arenaNavEntryActive(entry("draw"), "quiz", null), false);
  assert.equal(arenaNavEntryActive(entry("timer"), "draw", "timer"), true);
  assert.equal(arenaNavEntryActive(entry("timer"), "draw", null), false);
  // Opening a tool drawer does not unmark the primary dynamic underneath it.
  assert.equal(arenaNavEntryActive(entry("draw"), "draw", "timer"), true);
  assert.equal(arenaNavEntryActive(entry("quiz"), "quiz", "score"), true);
  assert.equal(arenaNavEntryActive(entry("boss"), "boss", "timer"), true, "Timer over Boss Battle keeps the legacy dynamic current");
});

test("v0.12.6 Quiz is one entry covering the formative Learning Check mode", () => {
  const quiz = entry("quiz");
  assert.equal(ARENA_NAV_ENTRIES.some((item) => item.id === "learning-check"), false, "no second entry");
  assert.equal(arenaNavEntryActive(quiz, "quiz", null), true);
  assert.equal(arenaNavEntryActive(quiz, "learning-check", null), true, "stays current in the formative mode");
  assert.equal(arenaNavEntryActive(quiz, "poll", null), false);
});

test("I5.6 Teams capability relabels Organizar turma and Ranking without changing their targets", () => {
  assert.equal(arenaNavEntryLabel(entry("groups"), false), "Organizar turma");
  assert.equal(arenaNavEntryLabel(entry("ranking"), false), "Ranking");
  assert.equal(arenaNavEntryLabel(entry("groups"), true), "Equipes");
  assert.equal(arenaNavEntryLabel(entry("ranking"), true), "Placar");
  assert.equal(entry("groups").kind === "tool" && entry("groups").target, "groups");
  assert.equal(entry("ranking").kind === "tool" && entry("ranking").target, "ranking");
  for (const item of ARENA_NAV_ENTRIES.filter((candidate) => !candidate.teamsLabel)) {
    assert.equal(arenaNavEntryLabel(item, true), item.label, `${item.id} unaffected by Teams`);
  }
});

test("I5.6 the current dynamic is named from both tiers (mobile selector)", () => {
  assert.equal(arenaCurrentDynamicLabel("draw"), "Sorteio da turma");
  assert.equal(arenaCurrentDynamicLabel("draw", true), "Sorteio Inteligente");
  assert.equal(arenaCurrentDynamicLabel("quiz"), "Quiz");
  assert.equal(arenaCurrentDynamicLabel("learning-check"), "Verificar aprendizagem");
  assert.equal(arenaCurrentDynamicLabel("runbook"), "Roteiro da Arena");
  assert.equal(arenaCurrentDynamicLabel("buzzer"), "Buzzer");
  assert.equal(arenaCurrentDynamicLabel("boss"), "Boss Battle");
});

test("I5.6 the legacy disclosure never hides a current or running Boss Battle", () => {
  const legacy = section("legacy");
  assert.equal(arenaNavSectionPinned(legacy, "draw", null), false, "collapsed by default");
  assert.equal(arenaNavSectionPinned(legacy, "quiz", "timer"), false);
  assert.equal(arenaNavSectionPinned(legacy, "boss", null), true, "current screen");
  assert.equal(arenaNavSectionPinned(legacy, "boss", "score"), true, "tool open over Boss Battle");
  assert.equal(arenaNavSectionPinned(legacy, "quiz", null, ["boss"]), true, "running while another dynamic is on screen");
  assert.equal(arenaNavSectionPinned(legacy, "quiz", null, ["buzzer"]), false, "unrelated running dynamic");
});
