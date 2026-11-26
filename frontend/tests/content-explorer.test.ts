import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ContentOutlineNode } from "../lib/learning-resource-api";
import {
  PANEL_MAX, PANEL_MIN, ancestorsToExpand, clampPanelShare, explorerAnchors, explorerPath, fitZoom,
  flattenExplorer, initiallyExpanded, mapRoot, nextZoom, projectOutline,
} from "../lib/content-explorer";

const node = (title: string, anchor: string, level: number, children: ContentOutlineNode[] = []): ContentOutlineNode =>
  ({ title, anchor, level, sectionPath: [title], children });

const explorer = readFileSync(resolve(process.cwd(), "components/ContentExplorer.tsx"), "utf8");
const workspace = readFileSync(resolve(process.cwd(), "components/LibraryWorkspace.tsx"), "utf8");

test("a parent whose only child repeats its title is shown once, keeping both anchors", () => {
  const outline = [node("Git", "git", 1, [
    node("01. O que são Git e GitHub?", "o-que", 2, [node("01. O que são **Git** e GitHub?", "o-que-2", 3, [node("Commits", "commits", 4)])]),
    node("02. Instalação", "instalacao", 2),
  ])];
  const [root] = projectOutline(outline);
  assert.equal(root.children.length, 2);
  const merged = root.children[0];
  assert.equal(merged.anchor, "o-que");
  assert.deepEqual(merged.anchors, ["o-que", "o-que-2"]);
  assert.deepEqual(merged.children.map((child) => child.anchor), ["commits"]);
  // No anchor and no section disappears from the reading order.
  assert.deepEqual(explorerAnchors(projectOutline(outline)), ["git", "o-que", "o-que-2", "commits", "instalacao"]);
  assert.equal(explorerPath(projectOutline(outline), "o-que-2")?.at(-1)?.anchor, "o-que");
});

test("legitimate sections are never merged", () => {
  const siblings = projectOutline([node("A", "a", 2, [node("A", "a-1", 3), node("B", "b", 3)])]);
  assert.deepEqual(siblings[0].children.map((child) => child.anchor), ["a-1", "b"]);
  const different = projectOutline([node("A", "a", 2, [node("A1", "a1", 3)])]);
  assert.deepEqual(different[0].children.map((child) => child.anchor), ["a1"]);
  assert.deepEqual(different[0].anchors, ["a"]);
});

test("selection expands only the ancestors of the selected node", () => {
  const projected = projectOutline([node("R", "r", 1, [node("A", "a", 2, [node("A1", "a1", 3, [node("A1x", "a1x", 4)])]), node("B", "b", 2)])]);
  assert.deepEqual(ancestorsToExpand(projected, "a1x"), ["r", "a", "a1"]);
  assert.deepEqual(ancestorsToExpand(projected, "missing"), []);
  assert.deepEqual(flattenExplorer(projected).map((item) => item.anchor), ["r", "a", "a1", "a1x", "b"]);
});

test("single top-level heading becomes the map root; initial expansion respects the budget", () => {
  const projected = projectOutline([node("R", "r", 1, [node("A", "a", 2, [node("A1", "a1", 3)])])]);
  const { root, branches } = mapRoot(projected);
  assert.equal(root?.anchor, "r");
  assert.equal(branches.length, 1);
  assert.deepEqual([...initiallyExpanded(branches)], ["a"]);
  const wide = projectOutline(Array.from({ length: 30 }, (_, index) => node(`T${index}`, `t${index}`, 2, [node(`C${index}`, `c${index}`, 3)])));
  assert.equal(initiallyExpanded(mapRoot(wide).branches).size, 0);
});

test("panel width and zoom stay within usable limits", () => {
  assert.equal(clampPanelShare(5), PANEL_MIN);
  assert.equal(clampPanelShare(99), PANEL_MAX);
  assert.equal(clampPanelShare(Number.NaN), 48);
  assert.equal(nextZoom(1, 1), 1.1);
  assert.equal(nextZoom(0.5, -1), 0.5);
  assert.equal(nextZoom(0.95, -1), 0.9);
  assert.equal(fitZoom(500, 1000), 0.5);
  assert.equal(fitZoom(1200, 600), 1);
  assert.equal(fitZoom(100, 10000), 0.5);
});

test("explorer keeps the map on screen and reuses the canonical reader", () => {
  assert.match(workspace, /<ContentExplorer/);
  assert.doesNotMatch(workspace, /viewMode === "map" && <ContentMapView/);
  assert.match(explorer, /<AnchoredMarkdown outline=\{outline\}/);
  assert.doesNotMatch(explorer, /setViewMode/);
  assert.match(explorer, /role="separator"/);
  assert.match(explorer, /aria-valuenow=\{panelShare\}/);
  assert.match(explorer, /Maximizar/);
  assert.match(explorer, /Fechar painel de leitura/);
  assert.match(explorer, /Voltar ao mapa/);
  assert.doesNotMatch(explorer, /Mastery/);
});
