import assert from "node:assert/strict";
import test from "node:test";
import { MERMAID_MAX_CHARS, MERMAID_TEMPLATE, prepareMermaid } from "../lib/mermaid-source";
import { renderedHeadingTitles } from "../lib/content-anchors";

test("supported diagram types render with an accessible description", () => {
  const flow = prepareMermaid("%% alt: Fluxo de login\nflowchart TD\n  A[Login] --> B{Válido?}");
  assert.equal(flow.ok, true);
  assert.equal(flow.ok && flow.alt, "Fluxo de login");
  for (const [source, kind] of [
    ["classDiagram\n  class Aluno", "diagrama de classes"],
    ["sequenceDiagram\n  A->>B: oi", "diagrama de sequência"],
    ["erDiagram\n  ALUNO ||--o{ MATRICULA : faz", "diagrama entidade-relacionamento"],
    ["stateDiagram-v2\n  [*] --> Ativo", "diagrama de estados"],
  ] as const) {
    const prepared = prepareMermaid(source);
    assert.equal(prepared.ok && prepared.alt, `Diagrama: ${kind}`, source);
  }
});

test("content cannot change the security configuration or add click callbacks", () => {
  const prepared = prepareMermaid([
    "---", "config:", "  securityLevel: loose", "---",
    "%%{init: {'securityLevel': 'loose', 'htmlLabels': true}}%%",
    "flowchart LR", "  A --> B", "  click A callback \"x\"", "  CLICK B href \"javascript:alert(1)\"",
  ].join("\n"));
  assert.equal(prepared.ok, true);
  const source = prepared.ok ? prepared.source : "";
  assert.doesNotMatch(source, /securityLevel|htmlLabels|%%\{|click|javascript|config:/i);
  assert.match(source, /^flowchart LR\n {2}A --> B$/);
});

test("unsupported, empty and oversized diagrams fall back with a reason", () => {
  assert.deepEqual(prepareMermaid(""), { ok: false, reason: "O diagrama está vazio." });
  const unknown = prepareMermaid("zenuml\n  A.method()");
  assert.equal(unknown.ok, false);
  assert.match(!unknown.ok ? unknown.reason : "", /não suportado \(zenuml\)/);
  assert.equal(prepareMermaid("flowchart TD\n" + "A-->B\n".repeat(MERMAID_MAX_CHARS / 6)).ok, false);
  assert.equal(prepareMermaid("flowchart TD\n" + "A\n".repeat(500)).ok, false);
});

test("the editor template is a valid diagram that never creates a section", () => {
  const body = `# Aula\n\n${MERMAID_TEMPLATE}\n\n## Depois`;
  assert.deepEqual(renderedHeadingTitles(body), ["Aula", "Depois"]);
  const inner = MERMAID_TEMPLATE.split("\n").slice(1, -1).join("\n");
  assert.equal(prepareMermaid(inner).ok, true);
});

test("only own entries in the diagram allowlist are accepted", () => {
  for (const type of ["constructor", "toString", "valueOf", "__proto__", "hasOwnProperty"]) {
    assert.equal(prepareMermaid(type + "\n A --> B").ok, false, type);
  }
});
