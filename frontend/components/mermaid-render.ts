"use client";

import { MERMAID_MAX_CHARS, MERMAID_MAX_EDGES, MERMAID_RENDER_TIMEOUT_MS } from "@/lib/mermaid-source";

/**
 * Client-side Mermaid rendering (v0.13.0 I6). The library is bundled (no CDN) and loaded only
 * when a diagram is about to be shown. Output SVG is returned as a Blob and displayed through
 * <img src="blob:">: it can neither run script nor reach the network, and the CSP is unchanged.
 */

type MermaidApi = typeof import("mermaid").default;

let engine: Promise<MermaidApi> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let sequence = 0;

/** Keys content directives may never change (in addition to mermaid's defaults). */
const SECURE_KEYS = [
  "secure", "securityLevel", "startOnLoad", "maxTextSize", "maxEdges", "htmlLabels",
  "theme", "themeVariables", "themeCSS", "fontFamily", "altFontFamily", "suppressErrorRendering", "dompurifyConfig",
];

function load(): Promise<MermaidApi> {
  engine ??= import("mermaid").then((module) => module.default);
  return engine;
}

export function currentDiagramTheme(): "dark" | "neutral" {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "neutral";
}

/** Gives the SVG an intrinsic size from its viewBox so it renders correctly as an image. */
function standalone(svgText: string): string {
  const document = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const svg = document.documentElement;
  if (svg.nodeName.toLowerCase() !== "svg") throw new Error("Saída de diagrama inválida.");
  const box = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) {
    svg.setAttribute("width", String(Math.ceil(box[2])));
    svg.setAttribute("height", String(Math.ceil(box[3])));
    svg.removeAttribute("style");
  }
  if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(svg);
}

export function renderMermaid(source: string, theme: "dark" | "neutral"): Promise<Blob> {
  // Mermaid keeps global state: renders run one at a time. The time limit (v0.13.1) starts when
  // this job's turn comes and after the library chunk is loaded, so waiting behind other
  // diagrams or a slow first download never counts against it.
  const job = queue.then(async () => {
    const mermaid = await load();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      htmlLabels: false,
      maxTextSize: MERMAID_MAX_CHARS,
      maxEdges: MERMAID_MAX_EDGES,
      suppressErrorRendering: true,
      theme,
      fontFamily: "Arial, Helvetica, sans-serif",
      secure: SECURE_KEYS,
    });
    let timer = 0;
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error("O diagrama demorou demais para ser gerado.")), MERMAID_RENDER_TIMEOUT_MS);
    });
    try {
      const { svg } = await Promise.race([mermaid.render(`ramuvi-diagram-${++sequence}`, source), timeout]);
      return new Blob([standalone(svg)], { type: "image/svg+xml" });
    } finally {
      window.clearTimeout(timer);
    }
  });
  queue = job.catch(() => undefined);
  return job;
}
