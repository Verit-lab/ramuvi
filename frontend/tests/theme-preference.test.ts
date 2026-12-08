import { readTeacherAppSource } from "./support/teacher-source";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DARK_SCHEME_QUERY, THEME_BOOT_SCRIPT, THEME_STORAGE_KEY, resolveTheme } from "../lib/theme-preference";

const arena = readTeacherAppSource();
const themePreference = readFileSync(resolve(process.cwd(), "lib/theme-preference.ts"), "utf8");
const themeContract = readFileSync(resolve(process.cwd(), "styles/theme.css"), "utf8");
const layout = readFileSync(resolve(process.cwd(), "app/layout.tsx"), "utf8");

test("settings expose dark light and system preferences", () => {
  assert.match(arena, /Tema da interface/);
  assert.match(arena, /Escuro/);
  assert.match(arena, /Claro/);
  assert.match(arena, /Sistema/);
});

test("theme preference persists locally and resolves system theme", () => {
  assert.match(themePreference, /arena-dev-theme/);
  assert.match(themePreference, /matchMedia/);
  assert.match(themePreference, /localStorage/);
});

test("theme is applied before the application paints", () => {
  assert.match(layout, /import \{ THEME_BOOT_SCRIPT \} from "@\/lib\/theme-preference"/);
  assert.match(layout, /__html: THEME_BOOT_SCRIPT/);
  assert.match(THEME_BOOT_SCRIPT, new RegExp(THEME_STORAGE_KEY));
  assert.match(THEME_BOOT_SCRIPT, /dataset\.theme/);
});

test("light theme is defined by the semantic theme contract", () => {
  assert.match(themeContract, /html\[data-theme="light"\]/);
  // v0.14 C4.3: marfim como tela de fundo e superfícies brancas por cima.
  assert.match(themeContract, /--theme-canvas:\s*#f5f4ef/);
  assert.match(themeContract, /--theme-surface-toolbar:\s*#ffffff/);
});

// ---- v0.14 I2: tema inicial = sistema; claro salvo se o sistema pedir escuro ----

type BootResult = { theme?: string; preference?: string; colorScheme?: string };

function runBoot(stored: string | null | "throws", systemDark: boolean | "unsupported"): BootResult {
  const dataset: Record<string, string> = {};
  const style: Record<string, string> = {};
  const fakeDocument = { documentElement: { dataset, style } };
  const fakeStorage = {
    getItem(key: string) {
      if (stored === "throws") throw new Error("SecurityError");
      return key === THEME_STORAGE_KEY ? stored : null;
    },
  };
  const dark = systemDark === true;
  const fakeWindow = systemDark === "unsupported" ? {} : {
    matchMedia(query: string) { return { matches: query === DARK_SCHEME_QUERY && dark }; },
  };
  new Function("document", "localStorage", "window", THEME_BOOT_SCRIPT)(fakeDocument, fakeStorage, fakeWindow);
  return { theme: dataset.theme, preference: dataset.themePreference, colorScheme: style.colorScheme };
}

test("boot sem preferência salva segue o sistema: claro por padrão, escuro só se o sistema pedir", () => {
  assert.deepEqual(runBoot(null, false), { theme: "light", preference: "system", colorScheme: "light" });
  assert.deepEqual(runBoot(null, true), { theme: "dark", preference: "system", colorScheme: "dark" });
  assert.deepEqual(runBoot(null, "unsupported"), { theme: "light", preference: "system", colorScheme: "light" });
});

test("boot respeita preferência explícita e ignora valor inválido ou storage bloqueado", () => {
  assert.equal(runBoot("dark", false).theme, "dark");
  assert.equal(runBoot("light", true).theme, "light");
  assert.equal(runBoot("system", true).theme, "dark");
  assert.deepEqual(runBoot("roxo", false), { theme: "light", preference: "system", colorScheme: "light" });
  assert.deepEqual(runBoot("throws", true), { theme: "dark", preference: "system", colorScheme: "dark" });
  assert.deepEqual(runBoot("throws", false), { theme: "light", preference: "system", colorScheme: "light" });
});

test("runtime resolve 'system' com a mesma regra do boot, inclusive sem window (SSR)", () => {
  const scope = globalThis as unknown as { window?: unknown };
  const previous = scope.window;
  try {
    delete scope.window;
    assert.equal(resolveTheme("system"), "light");
    scope.window = { matchMedia: (query: string) => ({ matches: query === DARK_SCHEME_QUERY }) };
    assert.equal(resolveTheme("system"), "dark");
    scope.window = { matchMedia: () => ({ matches: false }) };
    assert.equal(resolveTheme("system"), "light");
    assert.equal(resolveTheme("dark"), "dark");
  } finally {
    if (previous === undefined) delete scope.window; else scope.window = previous;
  }
});

test("CSS sem atributo de tema (SSR/sem JS) usa o tema claro", () => {
  assert.match(themeContract, /:root,\s*html\[data-theme="light"\],\s*\[data-projector-theme="light"\]\s*\{/);
  assert.doesNotMatch(themeContract, /:root,\s*html\[data-theme="dark"\](?:,\s*\[data-projector-theme="dark"\])?\s*\{/);
});
