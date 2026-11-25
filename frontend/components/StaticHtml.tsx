"use client";

import { createElement, type ReactNode, useSyncExternalStore } from "react";
import { attributeValue, elementDecision } from "@/lib/html-static-policy";
import { assetIdFromSrc, type AssetResolver } from "@/lib/content-media";
import { ContentImage } from "@/components/ContentImage";

const REACT_NAMES: Record<string, string> = { colspan: "colSpan", rowspan: "rowSpan" };
const VOID = new Set(["br", "hr", "img"]);
/** Table parts accept no text children: whitespace between rows/cells is dropped. */
const NO_TEXT = new Set(["table", "thead", "tbody", "tfoot", "tr", "ul", "ol", "dl"]);
const MAX_NODES = 5_000;

const subscribe = () => () => {};

/**
 * Renders a ```html-static block (v0.13.0 I7, ADR-0082). The HTML is parsed by the browser's
 * inert DOMParser (scripts never run, nothing is attached to the page) and rebuilt as React
 * elements from the allowlist; everything else is unwrapped or dropped. Client-only: the
 * server renders nothing, avoiding a second HTML parser in the server bundle.
 */
export function StaticHtml({ html, resolveAsset }: { html: string; resolveAsset?: AssetResolver }) {
  const browser = useSyncExternalStore(subscribe, () => true, () => false);
  if (!browser) return null;
  const document = new DOMParser().parseFromString(html, "text/html");
  const budget = { nodes: 0 };
  return <div className="static-html" data-content-block="html-static">{convertChildren(document.body, resolveAsset, budget)}</div>;
}

function convertChildren(parent: ParentNode, resolveAsset: AssetResolver | undefined, budget: { nodes: number }): ReactNode[] {
  const out: ReactNode[] = [];
  parent.childNodes.forEach((child, index) => {
    if (++budget.nodes > MAX_NODES) return;
    if (child.nodeType === Node.TEXT_NODE) {
      const parentTag = (parent as Element).tagName?.toLowerCase() ?? "";
      if (!(NO_TEXT.has(parentTag) && !child.textContent?.trim())) out.push(child.textContent);
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return; // comments, processing instructions
    const element = child as Element;
    const tag = element.tagName.toLowerCase();
    const decision = elementDecision(tag);
    if (decision === "drop") return;
    if (decision === "unwrap") {
      out.push(...convertChildren(element, resolveAsset, budget));
      return;
    }
    if (tag === "img") {
      const assetId = assetIdFromSrc(attributeValue("img", "src", element.getAttribute("src") ?? ""));
      const alt = attributeValue("img", "alt", element.getAttribute("alt") ?? "") ?? "";
      if (assetId && resolveAsset) out.push(<ContentImage key={index} assetId={assetId} alt={alt} resolve={resolveAsset} />);
      return;
    }
    const props: Record<string, string | number | boolean> = { key: index };
    for (const attribute of Array.from(element.attributes)) {
      const value = attributeValue(tag, attribute.name, attribute.value);
      if (value === null) continue;
      const name = REACT_NAMES[attribute.name.toLowerCase()] ?? attribute.name.toLowerCase();
      props[name] = name === "open" ? true : value;
    }
    out.push(VOID.has(tag) ? createElement(tag, props) : createElement(tag, props, ...convertChildren(element, resolveAsset, budget)));
  });
  return out;
}
