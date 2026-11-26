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

/**
 * Reading-panel width as a share of the explorer (v0.13.2: the divider replaces the old
 * maximize buttons, so its range is wide but never hides the other panel).
 */
export const PANEL_MIN = 25;
export const PANEL_MAX = 80;
export const PANEL_DEFAULT = 60;
export function clampPanelShare(value: number): number {
  if (!Number.isFinite(value)) return PANEL_DEFAULT;
  return Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(value)));
}

/** Canvas view: translation in viewport pixels and scale. */
export type CanvasView = { x: number; y: number; z: number };
export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 2;
export const ZOOM_STEPS = [0.3, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 2] as const;

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
}

export function nextZoom(current: number, direction: 1 | -1): number {
  const next = direction > 0 ? ZOOM_STEPS.find((step) => step > current + 0.001) : [...ZOOM_STEPS].reverse().find((step) => step < current - 0.001);
  return next ?? current;
}

/** Zoom keeping the content point under (px, py) — viewport coordinates — fixed. */
export function zoomAt(view: CanvasView, px: number, py: number, z: number): CanvasView {
  const next = clampZoom(z);
  const ratio = next / view.z;
  return { x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio, z: next };
}

type Box = { width: number; height: number };

/**
 * Initial/explicit framing: the whole tree when it fits (never above 100%), otherwise the
 * smallest useful zoom with the ROOT kept on screen (left margin, vertically centered on it).
 */
export function fitView(viewport: Box, content: Box, rootCenterY: number, margin = 32): CanvasView {
  if (viewport.width <= 0 || viewport.height <= 0 || content.width <= 0 || content.height <= 0) return { x: margin, y: margin, z: 1 };
  const z = clampZoom(Math.min(1, (viewport.width - 2 * margin) / content.width, (viewport.height - 2 * margin) / content.height));
  const width = content.width * z;
  const height = content.height * z;
  const x = width <= viewport.width - 2 * margin ? (viewport.width - width) / 2 : margin;
  const y = height <= viewport.height - 2 * margin ? (viewport.height - height) / 2 : viewport.height / 2 - rootCenterY * z;
  return { x: Math.round(x), y: Math.round(y), z };
}

/** Pan needed (in viewport pixels) to bring a rectangle fully into view; zero when visible. */
export function panIntoView(target: { left: number; top: number; right: number; bottom: number }, viewport: { left: number; top: number; right: number; bottom: number }, margin = 24): { dx: number; dy: number } {
  const dx = target.left < viewport.left + margin ? viewport.left + margin - target.left
    : target.right > viewport.right - margin ? Math.max(viewport.left + margin - target.left, viewport.right - margin - target.right) : 0;
  const dy = target.top < viewport.top + margin ? viewport.top + margin - target.top
    : target.bottom > viewport.bottom - margin ? Math.max(viewport.top + margin - target.top, viewport.bottom - margin - target.bottom) : 0;
  return { dx, dy };
}
