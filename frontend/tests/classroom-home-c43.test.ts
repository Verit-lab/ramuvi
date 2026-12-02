import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// v0.14 · Home da turma sobre os fundamentos C4.3.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const css = read("components/ClassroomHome.module.css");
const home = read("components/teacher/ClassroomHome.tsx");
const ingress = read("components/teacher/ClassroomHomeIngress.tsx");

test("Home da turma usa tokens C4.3, sem cores fixas de texto ou preenchimento", () => {
  assert.doesNotMatch(css, /#07110d|rgba\((?:102|122|91|115|7), /);
  for (const tone of ["Start", "Resume"]) {
    assert.match(css, new RegExp(`\\.sessionAction${tone} \\{\\n  border-color: var\\(--ds-accent-strong\\);\\n  background: var\\(--ds-accent\\);`));
  }
  assert.match(css, /color: var\(--ds-accent-contrast\)/);
});

test("aula em andamento usa o token ao vivo e um rótulo em texto", () => {
  assert.match(css, /\.sessionPanelLive \.sessionKicker \{\n  color: var\(--ds-live\);/);
  assert.match(home, /"AULA EM ANDAMENTO"/);
  assert.doesNotMatch(home, /SESSÃO EM ANDAMENTO|Nenhuma sessão/);
});

test("estado do convite aparece em texto, não só por cor", () => {
  for (const label of ["Ativo", "Expirado", "Sem convite", "Indisponível", "Turma inativa"]) {
    assert.match(ingress, new RegExp(`label: "${label}"`));
  }
  assert.match(ingress, /data-testid="classroom-home-ingress-state"/);
  for (const state of ["active", "expired", "error"]) assert.match(css, new RegExp(`\\.ingressState\\[data-state="${state}"\\]`));
  assert.match(css, /\.ingressState::before/);
});

test("pedidos pendentes ganham destaque sem mudar a decisão, que segue na fila existente", () => {
  assert.match(ingress, /data-pending=\{pending > 0 \? "true" : "false"\}/);
  assert.match(ingress, /<ClassroomJoinRequestQueue /);
  assert.match(css, /\.ingressPending\[data-pending="true"\]/);
});
