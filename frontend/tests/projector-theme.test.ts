import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { normalizeProjectorTheme, PROJECTOR_THEME_KEY } from "../lib/projector-chrome";

// v0.14 (decisão de 02/12): projeção escura por padrão, clara reversível e independente do tema pessoal.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

test("preferência do projetor: escura salvo escolha explícita da clara", () => {
  assert.equal(normalizeProjectorTheme(null), "dark");
  assert.equal(normalizeProjectorTheme("system"), "dark");
  assert.equal(normalizeProjectorTheme("light"), "light");
  assert.equal(PROJECTOR_THEME_KEY, "ramuvi.projector.theme");
  assert.notEqual(PROJECTOR_THEME_KEY, "arena-dev-theme");
});

test("projetor aplica o próprio tema nas duas telas e oferece o controle reversível", () => {
  const view = read("components/ProjectorView.tsx");
  assert.equal(view.match(/data-projector-theme=\{projectorTheme\}/g)?.length, 2);
  assert.match(view, /useState<ProjectorTheme>\(\(\) => normalizeProjectorTheme\(storedProjectorPreference\(browser, PROJECTOR_THEME_KEY\)\)\)/);
  assert.match(view, /aria-pressed=\{projectorTheme === "light"\}/);
  assert.match(view, /"Usar projeção clara"/);
  assert.match(view, /"Voltar à projeção escura"/);
});

test("tema do projetor recalcula os aliases para os painéis aninhados", () => {
  const theme = read("styles/theme.css");
  const tokens = read("styles/tokens.css");
  assert.match(theme, /html\[data-theme="dark"\],\n\[data-projector-theme="dark"\] \{/);
  assert.match(theme, /html\[data-theme="light"\],\n\[data-projector-theme="light"\] \{/);
  assert.match(theme, /html\[data-theme="light"\],\n\[data-projector-theme\] \{/);
  assert.match(tokens, /\[data-projector-theme\] \{/);
});

test("estilos do projetor usam tokens, sem cores fixas além de sombras", () => {
  for (const path of ["components/ProjectorView.module.css", "components/ProjectedMaterialReader.module.css"]) {
    const css = read(path);
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, path);
    const rgba = css.match(/rgba?\([^)]*\)/g) ?? [];
    assert.ok(rgba.every((value) => /^rgba\(0,\s*0,\s*0,/.test(value)), `${path}: ${rgba.join(", ")}`);
  }
});
