import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CLASSROOM_THEME_COLORS, CLASSROOM_THEME_ICONS, CLASSROOM_VISUAL_CATEGORIES, classroomThemePresentation } from "../lib/classroom-theme";

test("classroom theme uses a curated palette", () => {
  assert.equal(CLASSROOM_THEME_COLORS.length, 8);
  assert.deepEqual(CLASSROOM_THEME_COLORS.map((item) => item.id), ["emerald", "teal", "blue", "indigo", "violet", "amber", "orange", "rose"]);
});

test("classroom theme exposes semantic icons", () => {
  assert.equal(CLASSROOM_THEME_ICONS.length, 16);
  assert.equal(CLASSROOM_THEME_ICONS[0]?.id, "code");
  assert.ok(CLASSROOM_THEME_ICONS.every(icon => icon.path.startsWith("M")));
});

test("missing appearance falls back to Arena defaults", () => {
  const presentation = classroomThemePresentation({ id: "classroom-1", name: "Turma", code: "", createdAt: "2026-09-12T00:00:00Z" });
  assert.equal(presentation.icon, "code");
  assert.equal(presentation.color, "#49d49d");
});

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

test("classroom accents keep AA text contrast on both themes", () => {
  for (const color of CLASSROOM_THEME_COLORS) {
    // Dark surface (--theme-surface) and the light inset panel behind the session kicker.
    assert.ok(contrast(color.value, "#0d1714") >= 4.5, `${color.id} on dark surface`);
    assert.ok(contrast(color.lightValue, "#ffffff") >= 4.5, `${color.id} on light surface`);
    assert.ok(contrast(color.lightValue, "#eef4f0") >= 4.5, `${color.id} on light inset`);
  }
});

test("presentation exposes both theme values for the CSS scope", () => {
  const presentation = classroomThemePresentation({ id: "c", name: "Turma", code: "", createdAt: "2026-09-12T00:00:00Z", themeColor: "amber" });
  const style = presentation.style as Record<string, string>;
  assert.equal(style["--classroom-accent-dark"], "#fbbf24");
  assert.equal(style["--classroom-accent-light"], "#92400e");
});

test("Signature identity text maintains AAA against the brightest decorative region", () => {
  const mix = (a: string, b: string, weight: number): string => "#" + [1, 3, 5].map(index =>
    Math.round(parseInt(a.slice(index, index + 2), 16) * weight + parseInt(b.slice(index, index + 2), 16) * (1 - weight)).toString(16).padStart(2, "0")
  ).join("");
  for (const color of CLASSROOM_THEME_COLORS) {
    for (const weight of [0.22, 0.52]) {
      const base = mix(color.lightValue, "#0b2020", weight);
      const brightest = mix("#ffffff", base, 0.08);
      assert.ok(contrast("#eff8f5", brightest) >= 7, `${color.id} on ${brightest}`);
      for (const ink of ["#dcebe5", "#ffd5ca"]) {
        assert.ok(contrast(ink, brightest) >= 4.5, `${color.id} ${ink} on ${brightest}`);
      }
    }
  }
});

test("visual creation presets reuse every supported icon exactly once", () => {
  assert.deepEqual(CLASSROOM_VISUAL_CATEGORIES.map(c => c.icon).sort(), CLASSROOM_THEME_ICONS.map(c => c.id).sort());
  assert.equal(CLASSROOM_VISUAL_CATEGORIES[0].icon, "project");
});


test("catalog aligns with Java allowlist and additive SQL migration", () => {
  const service = readFileSync("../backend/src/main/java/br/com/arenadev/classroom/ClassroomService.java", "utf8");
  const migration = readFileSync("../backend/src/main/resources/db/migration/V87__expand_classroom_symbols.sql", "utf8");
  const java = service.match(/THEME_ICONS = Set\.of\(([\s\S]*?)\);/)![1];
  const ids = CLASSROOM_THEME_ICONS.map(icon => icon.id).sort();
  assert.deepEqual([...java.matchAll(/"([a-z]+)"/g)].map(match => match[1]).sort(), ids);
  assert.deepEqual([...migration.matchAll(/'([a-z]+)'/g)].map(match => match[1]).sort(), ids);
});

test("brand SVG exports match the canonical catalog", () => {
  for (const icon of CLASSROOM_THEME_ICONS) {
    const svg = readFileSync(`../design/ramuvi-symbols/${icon.id}.svg`, "utf8");
    assert.ok(svg.includes(`d="${icon.path}"`));
    assert.ok(svg.includes('viewBox="0 0 24 24"'));
    assert.ok(svg.includes('stroke-width="1.75"'));
    assert.ok(svg.includes('stroke="currentColor"'));
  }
});
