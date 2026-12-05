/**
 * Mermaid source policy (v0.13.0 I6, docs/v0.13.0/CONTENT_SPEC.md §3). Pure and testable.
 *
 * The Markdown code fence stays the canonical source. Before rendering:
 * - size and line limits bound parsing/layout cost;
 * - `%%{init …}%%` directives and YAML front-matter `config` are removed, so content can
 *   never change the security configuration (also enforced by mermaid's `secure` keys);
 * - `click` statements (links/callbacks) are removed;
 * - only an allowlist of diagram types is rendered.
 * An `%% alt: …` comment provides the accessible description.
 */

export const MERMAID_MAX_CHARS = 20_000;
export const MERMAID_MAX_LINES = 400;
export const MERMAID_MAX_EDGES = 500;
/** v0.13.1: a render slower than this fails visibly (source shown) and frees the render queue. */
export const MERMAID_RENDER_TIMEOUT_MS = 10_000;

const KINDS: Record<string, string> = {
  flowchart: "fluxograma",
  graph: "fluxograma",
  classDiagram: "diagrama de classes",
  sequenceDiagram: "diagrama de sequência",
  erDiagram: "diagrama entidade-relacionamento",
  stateDiagram: "diagrama de estados",
  "stateDiagram-v2": "diagrama de estados",
  "architecture-beta": "diagrama de arquitetura",
  gantt: "cronograma",
  pie: "gráfico de pizza",
  timeline: "linha do tempo",
  journey: "jornada do usuário",
};

export type PreparedDiagram =
  | { ok: true; source: string; alt: string; kind: string }
  | { ok: false; reason: string };

export function prepareMermaid(raw: string): PreparedDiagram {
  const text = (raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return { ok: false, reason: "O diagrama está vazio." };
  if (text.length > MERMAID_MAX_CHARS) return { ok: false, reason: "O diagrama é grande demais para ser exibido." };
  if (text.split("\n").length > MERMAID_MAX_LINES) return { ok: false, reason: "O diagrama tem linhas demais para ser exibido." };

  const withoutFrontMatter = text.replace(/^---\n[\s\S]*?\n---\s*(\n|$)/, "");
  const withoutDirectives = withoutFrontMatter.replace(/%%\{[\s\S]*?\}%%/g, "");
  const lines = withoutDirectives.split("\n").filter((line) => !/^\s*click\s/i.test(line));

  const altLine = lines.find((line) => /^\s*%%\s*alt\s*:/i.test(line));
  const declaration = lines.find((line) => line.trim() !== "" && !line.trim().startsWith("%%"));
  const type = declaration?.trim().split(/\s+/)[0] ?? "";
  const kind = Object.hasOwn(KINDS, type) ? KINDS[type] : undefined;
  if (!kind) return { ok: false, reason: `Tipo de diagrama não suportado${type ? ` (${type})` : ""}.` };

  const alt = altLine?.replace(/^\s*%%\s*alt\s*:/i, "").trim() || `Diagrama: ${kind}`;
  return { ok: true, source: lines.join("\n").trim(), alt, kind };
}

/** Template inserted by the editor's "Diagrama" action. */
export const MERMAID_TEMPLATE = [
  "```mermaid",
  "%% alt: Descreva o que o diagrama mostra",
  "flowchart TD",
  "    A[Início] --> B{Decisão?}",
  "    B -->|Sim| C[Resultado]",
  "    B -->|Não| A",
  "```",
].join("\n");
