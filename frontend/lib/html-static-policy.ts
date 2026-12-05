/**
 * Reader allowlist for ```html-static blocks (v0.13.0 I7, ADR-0082). Independent from the
 * backend policy (HtmlStaticPolicy.java), which already refuses invalid blocks on save: this one
 * decides what the browser may turn into React elements. Nothing is ever injected as HTML.
 */

export const HTML_STATIC_FENCE = "html-static";

/** Element -> allowed attributes (no style/class/id/events/links/headings/forms). */
const ALLOWED: Record<string, readonly string[]> = {
  p: [], div: [], span: [], strong: [], em: [], b: [], i: [], u: [], s: [], br: [], hr: [], small: [],
  mark: [], code: [], pre: [], sup: [], sub: [], blockquote: [], ul: [], ol: ["start"], li: [],
  dl: [], dt: [], dd: [], table: [], caption: [], thead: [], tbody: [], tfoot: [], tr: [],
  th: ["colspan", "rowspan", "scope"], td: ["colspan", "rowspan"], figure: [], figcaption: [],
  details: ["open"], summary: [], abbr: ["title"], img: ["src", "alt"],
};

/** Removed together with everything inside them (text included). */
const DROP_WITH_CONTENT = new Set([
  "script", "style", "template", "noscript", "iframe", "frame", "frameset", "object", "embed", "applet",
  "form", "input", "button", "textarea", "select", "option", "svg", "math", "link", "meta", "base",
  "audio", "video", "source", "track", "canvas", "dialog", "head", "title",
]);

export type ElementDecision = "keep" | "unwrap" | "drop";

/** keep: render the element; unwrap: render only its children; drop: render nothing. */
export function elementDecision(tag: string): ElementDecision {
  const name = tag.toLowerCase();
  if (DROP_WITH_CONTENT.has(name)) return "drop";
  return Object.hasOwn(ALLOWED, name) ? "keep" : "unwrap";
}

const SPAN = /^(?:[1-9][0-9]?|100)$/;
const START = /^-?[0-9]{1,6}$/;
const SCOPES = new Set(["row", "col", "rowgroup", "colgroup"]);
const ASSET = /^ramuvi-asset:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The safe value of an attribute, or null to drop it. */
export function attributeValue(tag: string, name: string, value: string): string | null {
  const element = tag.toLowerCase();
  const attribute = name.toLowerCase();
  if (!Object.hasOwn(ALLOWED, element) || !ALLOWED[element].includes(attribute)) return null;
  const trimmed = value.trim();
  switch (attribute) {
    case "colspan": case "rowspan": return SPAN.test(trimmed) ? trimmed : null;
    case "start": return START.test(trimmed) ? trimmed : null;
    case "scope": return SCOPES.has(trimmed.toLowerCase()) ? trimmed.toLowerCase() : null;
    case "open": return "";
    case "src": return element === "img" && ASSET.test(trimmed) ? trimmed : null;
    case "alt": case "title": return trimmed.slice(0, 300);
    default: return null;
  }
}
