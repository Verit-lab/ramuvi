import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "./fixtures";

// This suite is intentionally backend-independent: no class or session fixtures are created.
// It exercises the cascade responsible for the reported iPhone layout regressions.
const overviewStyles = readFileSync(resolve(process.cwd(), "styles/classroom-overview.css"), "utf8");
const mobileStyles = readFileSync(resolve(process.cwd(), "styles/mobile-reflow.css"), "utf8");

// Arena reflow is tested against the real Teach route in teach-mobile-top-nav.spec.ts
// (I04), not a synthetic pre-v0.14 cockpit that no longer matches the mounted UI.
for (const width of [320, 390, 430]) {
  test(`Teacher overview keeps compact metrics and filters at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.setContent(`
      <style>
        :root {font-size:16px;--space-3:.75rem;--space-4:1rem;--font-size-xs:.75rem}
        * { box-sizing:border-box } body {margin:0}
        .metrics-grid {display:grid;grid-template-columns:repeat(4,1fr)}
        ${overviewStyles}
        ${mobileStyles}
      </style>
      <main class="overview-page" style="padding:10px">
        <div class="metrics-grid overview-metrics">
          <div class="metric"><span>Turmas ativas</span><strong>634</strong></div>
          <div class="metric"><span>Matrículas ativas</span><strong>1821</strong></div>
          <div class="metric"><span>Atividades</span><strong>78</strong></div>
          <div class="metric"><span>Sessões ativas</span><strong>620</strong></div>
        </div>
        <div class="overview-toolbar-main"><label class="overview-search"><span>⌕</span><input type="search" placeholder="Buscar turma"></label><div data-status-filter="filter"><button>F</button></div><div data-status-filter="sort"><button>O</button></div></div>
      </main>
    `);
    const metrics = await page.evaluate(() => {
      const tracks = (selector: string) => getComputedStyle(document.querySelector(selector)!).gridTemplateColumns.split(" ").length;
      return { metricTracks: tracks(".overview-metrics"), filterTracks: tracks(".overview-toolbar-main"), overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(metrics.metricTracks).toBe(2);
    expect(metrics.filterTracks).toBe(3);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
  });
}
