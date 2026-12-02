import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// v0.14 · Fundamentos C4.3: contrato de tokens, fontes locais, tema e projetor.

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const theme = read("styles/theme.css");
const tokens = read("styles/tokens.css");
const fonts = read("styles/fonts.css");
const globals = read("app/globals.css");
const preference = read("lib/theme-preference.ts");
const layout = read("app/layout.tsx");

type Rgb = [number, number, number];

function block(selector: string): Map<string, string> {
  // Um prefixo "}\n\n" ancora o seletor no início de um bloco, não no fim de uma lista de seletores.
  const anchor = selector.startsWith("}\n\n") ? 3 : 0;
  const found = theme.indexOf(selector);
  const start = found < 0 ? found : found + anchor;
  assert.ok(start >= 0, `bloco ${selector}`);
  const body = theme.slice(theme.indexOf("{", start) + 1, theme.indexOf("}", start));
  return new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function hex(value: string | undefined): Rgb {
  const match = value?.match(/^#([0-9a-f]{6})$/i);
  assert.ok(match, `cor hexadecimal: ${value}`);
  return [0, 2, 4].map((i) => Number.parseInt(match[1].slice(i, i + 2), 16)) as Rgb;
}

function ratio(a: Rgb, b: Rgb): number {
  const lum = (c: Rgb) => {
    const [r, g, bl] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = block(':root,\nhtml[data-theme="light"],\n[data-projector-theme="light"] {');
const dark = block('html[data-theme="dark"],\n[data-projector-theme="dark"] {');

test("C4.3: tema claro é o padrão do contrato e o escuro é explícito", () => {
  assert.equal(light.get("--theme-canvas"), "#f5f4ef");
  assert.equal(light.get("--theme-accent"), "#075f60");
  assert.equal(dark.get("--theme-canvas"), "#111314");
  assert.equal(dark.get("--theme-accent"), "#3cc7bf");
});

test("C4.3: --theme-live existe nos dois temas e tem alias --ds-live", () => {
  for (const t of [light, dark]) {
    assert.ok(t.get("--theme-live"));
    assert.ok(t.get("--theme-live-surface"));
  }
  assert.match(tokens, /--ds-live:\s*var\(--theme-live\)/);
  assert.match(tokens, /--ds-live-surface:\s*var\(--theme-live-surface\)/);
});

test("C4.3: todos os nomes do tema claro existem no escuro", () => {
  const missing = [...light.keys()].filter((key) => !dark.has(key));
  assert.deepEqual(missing, []);
});

const textPairs: Array<[string, string, number]> = [
  ["--theme-text-primary", "--theme-canvas", 7],
  ["--theme-text-primary", "--theme-surface", 7],
  // AAA (7:1) para texto, como exige e2e/accessibility-wcag-aa.spec.ts.
  ["--theme-text-secondary", "--theme-surface", 7],
  ["--theme-text-secondary", "--theme-canvas", 7],
  ["--theme-text-tertiary", "--theme-canvas", 7],
  ["--theme-text-tertiary", "--theme-surface-raised", 7],
  ["--theme-on-shell-muted", "--theme-shell", 7],
  ["--theme-accent-contrast", "--theme-accent", 4.5],
  ["--theme-accent-text", "--theme-surface", 7],
  ["--theme-accent-text", "--theme-selected-surface", 7],
  ["--theme-on-shell", "--theme-shell", 7],
  ["--theme-on-shell-muted", "--theme-shell", 4.5],
  ["--theme-danger-text", "--theme-danger-fill", 4.5],
  ["--theme-warning-text", "--theme-warning-surface", 4.5],
  ["--theme-success", "--theme-success-surface", 4.5],
  ["--theme-info", "--theme-info-surface", 4.5],
  ["--theme-live", "--theme-live-surface", 4.5],
  // I3.2: texto compacto "Ao vivo" exige AAA (e2e/accessibility-wcag-aa.spec.ts).
  ["--theme-live-text", "--theme-live-surface", 7],
  ["--theme-live-text", "--theme-surface", 7],
  ["--theme-marco-ink", "--theme-surface", 4.5],
];
const nonTextPairs: Array<[string, string]> = [
  ["--theme-border-control", "--theme-surface"],
  ["--theme-focus", "--theme-canvas"],
  ["--theme-focus", "--theme-surface"],
  ["--theme-focus-on-shell", "--theme-shell"],
  ["--theme-accent", "--theme-canvas"],
];

for (const [name, t] of [["claro", light], ["escuro", dark]] as const) {
  test(`C4.3 (${name}): pares de texto atingem o mínimo declarado`, () => {
    for (const [fg, bg, min] of textPairs) {
      const r = ratio(hex(t.get(fg)), hex(t.get(bg)));
      assert.ok(r >= min, `${fg} sobre ${bg}: ${r.toFixed(2)}:1, mínimo ${min}:1`);
    }
  });
  test(`C4.3 (${name}): controles, foco e ação principal >= 3:1`, () => {
    for (const [fg, bg] of nonTextPairs) {
      const r = ratio(hex(t.get(fg)), hex(t.get(bg)));
      assert.ok(r >= 3, `${fg} sobre ${bg}: ${r.toFixed(2)}:1`);
    }
  });
}

test("projetor: escuro por padrão e variante clara reversível, fora do tema pessoal", () => {
  const projectorDark = block(':root,\n[data-projector-theme="dark"] {');
  const projectorLight = block('}\n\n[data-projector-theme="light"] {');
  assert.equal(projectorDark.get("--projector-canvas"), "#121416");
  assert.equal(projectorLight.get("--projector-canvas"), "#f5f4ef");
  assert.ok(ratio(hex(projectorDark.get("--projector-text")), hex(projectorDark.get("--projector-canvas"))) >= 7);
  assert.ok(ratio(hex(projectorLight.get("--projector-text")), hex(projectorLight.get("--projector-canvas"))) >= 7);
  // O projetor nunca é aninhado no tema pessoal: o seletor é independente de html[data-theme].
  assert.doesNotMatch(theme, /html\[data-theme="[a-z]+"\]\s+\[data-projector-theme/);
});

test("tema Sistema: sem preferência do aparelho, usa claro", () => {
  assert.match(preference, /prefers-color-scheme: dark/);
  assert.match(preference, /return "light";/);
  // Shared boot contract; theme-preference.test.ts executes the script with
  // system, explicit, invalid and blocked-storage scenarios.
  assert.match(layout, /__html: THEME_BOOT_SCRIPT/);
  assert.match(preference, /export const THEME_BOOT_SCRIPT/);
});

test("fontes C4.3 locais, carregadas antes do contrato de tema", () => {
  for (const family of ["Bricolage Grotesque", "Inter", "JetBrains Mono"]) assert.match(fonts, new RegExp(`font-family: "${family}"`));
  for (const match of fonts.matchAll(/url\("\/fonts\/([^"]+)"\)/g)) {
    assert.ok(existsSync(join(process.cwd(), "public/fonts", match[1])), `arquivo ${match[1]}`);
  }
  assert.doesNotMatch(fonts, /https?:\/\//);
  assert.match(fonts, /font-display: swap/);
  assert.ok(globals.indexOf('@import "../styles/fonts.css"') < globals.indexOf('@import "../styles/theme.css"'));
  assert.match(tokens, /--font-family-display: "Bricolage Grotesque"/);
});

test("símbolo Marco no app, favicon e ícones PWA, sem o R antigo", () => {
  const mark = read("components/brand/RamuviMark.tsx");
  const favicon = read("public/icons/ramuvi.svg");
  const offline = read("public/offline.html");
  const arc = "M12 50H32V86H12ZM12 50A43 43 0 0 1 55 7L55 27A23 23 0 0 0 32 50ZM55 7H58V27H55Z";
  for (const source of [mark, favicon, offline]) assert.ok(source.includes(arc));
  assert.match(mark, /fill="currentColor"/);
  assert.match(mark, /var\(--ds-marco-mark/);
  assert.doesNotMatch(favicon, /c2pa|<metadata/);
  assert.doesNotMatch(offline, /class="mark"[^>]*>R</);
  assert.match(tokens, /--ds-marco-mark: var\(--theme-marco-mark\)/);
});

test("texto sobre acento usa o token de contraste, nunca a variável legada sem definição", () => {
  const sources = ["components/PollPanel.module.css", "components/QuizPanel.module.css", "components/WordCloudPanel.module.css",
    "components/SessionAccessCard.module.css", "components/StudentActivitiesPanel.module.css", "app/globals.css",
    "components/arena/live/ArenaContextualMaterial.module.css"].map(read);
  for (const source of sources) assert.doesNotMatch(source, /var\(--(?:ds-on-accent|accent-contrast)\b/);
});

test("assinatura principal e símbolos de atividade usam vetores oficiais", () => {
  const lockup = read("components/brand/RamuviLockup.tsx");
  assert.match(lockup, /458\.68 96\.5/);
  assert.match(lockup, /environment && <g/);
  for (const path of ["app/page.tsx", "components/legal/LegalDocument.tsx"]) {
    assert.match(read(path), /<RamuviLockup className=/);
  }
  for (const path of ["components/StudentActivitiesPanel.tsx", "components/TimerPanel.tsx"]) {
    const source = read(path);
    assert.match(source, /<RamuviMark size=/);
    assert.doesNotMatch(source, /aria-hidden="true">R<\/span>/);
  }
  assert.match(read("app/manifest.ts"), /ramuvi\.svg", sizes: "any", type: "image\/svg\+xml"/);
});
