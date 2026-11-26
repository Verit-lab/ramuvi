import type { ContentOutlineNode } from "./learning-resource-api";
import { comparableTitle } from "./content-anchors";

/**
 * Mind Map Explorer projection (v0.13.1, docs/v0.13.1/CONTENT_EXPLORER_SPEC.md).
 *
 * The map is a *view* of the canonical outline (ADR-0080): it never stores a second tree,
 * never builds anchors and never changes the material. The only transformation is visual:
 * a node whose single child repeats its title ("01. Git" → "01. Git") is shown once.
 * The merged node keeps the parent's anchor (the earlier heading, whose section contains
 * the child) and remembers the child's anchor so either one selects the same node.
 */
export type ExplorerNode = {
  anchor: string;
  title: string;
  level: number;
  /** Canonical anchors represented by this node (itself first, then merged duplicates). */
  anchors: string[];
  children: ExplorerNode[];
};

export function projectOutline(nodes: readonly ContentOutlineNode[]): ExplorerNode[] {
  return nodes.map(projectNode);
}

function projectNode(node: ContentOutlineNode): ExplorerNode {
  const anchors = [node.anchor];
  let children = node.children;
  // Collapse a chain of single children that only repeat the title (structural equivalence).
  while (children.length === 1 && comparableTitle(children[0].title).toLocaleLowerCase("pt-BR")
    === comparableTitle(node.title).toLocaleLowerCase("pt-BR")) {
    anchors.push(children[0].anchor);
    children = children[0].children;
  }
  return { anchor: node.anchor, title: node.title, level: node.level, anchors, children: children.map(projectNode) };
}

/** Every canonical anchor of the projection, in reading order (merged ones included). */
export function explorerAnchors(nodes: readonly ExplorerNode[]): string[] {
  return nodes.flatMap((node) => [...node.anchors, ...explorerAnchors(node.children)]);
}

/** Visible nodes in reading order (used for previous/next section). */
export function flattenExplorer(nodes: readonly ExplorerNode[]): ExplorerNode[] {
  return nodes.flatMap((node) => [node, ...flattenExplorer(node.children)]);
}

/** The node that represents a canonical anchor, with its ancestors (root first). */
export function explorerPath(nodes: readonly ExplorerNode[], anchor: string): ExplorerNode[] | null {
  for (const node of nodes) {
    if (node.anchors.includes(anchor)) return [node];
    const below = explorerPath(node.children, anchor);
    if (below) return [node, ...below];
  }
  return null;
}

/** Parents of the anchor's node: what must be expanded for it to be visible. */
export function ancestorsToExpand(nodes: readonly ExplorerNode[], anchor: string): string[] {
  const path = explorerPath(nodes, anchor);
  return path ? path.slice(0, -1).map((node) => node.anchor) : [];
}

export function countDescendants(node: ExplorerNode): number {
  return node.children.reduce((sum, child) => sum + 1 + countDescendants(child), 0);
}

export function collectParents(nodes: readonly ExplorerNode[], into = new Set<string>()): Set<string> {
  nodes.forEach((node) => {
    if (node.children.length) {
      into.add(node.anchor);
      collectParents(node.children, into);
    }
  });
  return into;
}

export const MAP_INITIAL_NODE_BUDGET = 24;

/* Opens whole levels, breadth first, while the visible node count stays within the budget,
   so a short material shows everything and a long one shows only its first levels. */
export function initiallyExpanded(branches: readonly ExplorerNode[], budget = MAP_INITIAL_NODE_BUDGET): Set<string> {
  const expanded = new Set<string>();
  let visible = branches.length;
  let level: readonly ExplorerNode[] = branches;
  while (level.length) {
    const parents = level.filter((node) => node.children.length > 0);
    const opened = parents.reduce((sum, node) => sum + node.children.length, 0);
    if (!parents.length || visible + opened > budget) break;
    parents.forEach((node) => expanded.add(node.anchor));
    visible += opened;
    level = parents.flatMap((node) => node.children);
  }
  return expanded;
}

/** Map root: a single top-level heading is the material's own title and becomes the center. */
export function mapRoot(projected: readonly ExplorerNode[]): { root: ExplorerNode | null; branches: readonly ExplorerNode[] } {
  const root = projected.length === 1 ? projected[0] : null;
  return { root, branches: root ? root.children : projected };
}

/** Reading-panel width as a share of the explorer, clamped so neither side becomes unusable. */
export const PANEL_MIN = 30;
export const PANEL_MAX = 70;
export const PANEL_DEFAULT = 48;
export function clampPanelShare(value: number): number {
  if (!Number.isFinite(value)) return PANEL_DEFAULT;
  return Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(value)));
}

export const ZOOM_STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25] as const;
export function nextZoom(current: number, direction: 1 | -1): number {
  const index = ZOOM_STEPS.findIndex((step) => Math.abs(step - current) < 0.001);
  if (index === -1) {
    const nearest = direction > 0 ? ZOOM_STEPS.find((step) => step > current) : [...ZOOM_STEPS].reverse().find((step) => step < current);
    return nearest ?? current;
  }
  return ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, index + direction))];
}

/** Zoom that fits the map width in the viewport, never above 100% nor below the smallest step. */
export function fitZoom(viewportWidth: number, contentWidthAtOne: number): number {
  if (viewportWidth <= 0 || contentWidthAtOne <= 0) return 1;
  return Math.max(ZOOM_STEPS[0], Math.min(1, Math.floor((viewportWidth / contentWidthAtOne) * 100) / 100));
}
