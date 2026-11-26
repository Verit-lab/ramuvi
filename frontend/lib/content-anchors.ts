import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { ContentOutlineNode } from "./learning-resource-api";
import { flattenMaterialOutline } from "./material-section-sync";

/**
 * Reader half of the canonical outline contract (ADR-0080, docs/v0.13.0/CONTENT_SPEC.md §1.6).
 *
 * The backend outline is the only source of anchors. The reader never builds a slug: it
 * pairs the Nth non-empty rendered heading with the Nth outline entry and keeps the anchor
 * only when both titles agree. A mismatch leaves the heading without an id rather than
 * guessing a different anchor.
 */

type MdNode = {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hProperties?: Record<string, unknown> } & Record<string, unknown>;
};

/** Same parser configuration as SafeMarkdown (remark + GFM). */
const parser = unified().use(remarkParse).use(remarkGfm);

/** Markdown syntax tree with source positions, same configuration as the reader. */
export function parseMarkdown(markdown: string): unknown {
  return parser.parse(markdown);
}

/** Visit heading nodes in document order, including those inside lists and quotes. */
function eachHeading(node: MdNode, visit: (heading: MdNode) => void): void {
  if (node.type === "heading") {
    visit(node);
    return;
  }
  for (const child of node.children ?? []) eachHeading(child, visit);
}

function appendText(node: MdNode, out: string[]): void {
  for (const child of node.children ?? []) {
    if (child.type === "text" || child.type === "inlineCode") out.push(child.value ?? "");
    else if (child.type === "break") out.push(" ");
    else if (child.type !== "image" && child.type !== "imageReference" && child.type !== "html") appendText(child, out);
  }
}

/** Text the reader displays for a heading: no markup, link targets, raw HTML or image alt. */
export function headingText(heading: MdNode): string {
  const out: string[] = [];
  appendText(heading, out);
  return out.join("").replace(/\s+/g, " ").trim();
}

/** Titles of the headings the reader will render for one Markdown segment, empty ones included. */
export function renderedHeadingTitles(markdown: string): string[] {
  const titles: string[] = [];
  eachHeading(parser.parse(markdown) as MdNode, (heading) => titles.push(headingText(heading)));
  return titles;
}

/**
 * Comparable form shared by v2 titles (plain text) and frozen v1 titles (raw Markdown):
 * link/image syntax and emphasis markers are removed, whitespace is collapsed.
 */
export function comparableTitle(value: string): string {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Per heading id, or null when the heading must stay without an id. */
export type HeadingIds = readonly (string | null)[];

/**
 * Pair rendered headings of every segment, in order, with the canonical outline.
 * Returns one array per segment, aligned with every heading node of that segment.
 */
export function planHeadingAnchors(segments: readonly string[], outline: readonly ContentOutlineNode[] | null | undefined): HeadingIds[] {
  const entries = flattenMaterialOutline([...(outline ?? [])]);
  let cursor = 0;
  return segments.map((segment) => renderedHeadingTitles(segment).map((title) => {
    if (!title) return null;
    const entry = entries[cursor++];
    return entry && comparableTitle(entry.title) === comparableTitle(title) ? entry.anchor : null;
  }));
}

/** Remark plugin: assigns the planned ids to heading nodes without render side effects. */
export function remarkHeadingIds(ids: HeadingIds) {
  return () => (tree: MdNode) => {
    let index = 0;
    eachHeading(tree, (heading) => {
      const id = ids[index++];
      if (!id) return;
      heading.data = { ...heading.data, hProperties: { ...heading.data?.hProperties, id } };
    });
  };
}
