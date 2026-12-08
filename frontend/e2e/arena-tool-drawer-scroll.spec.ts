import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "./fixtures";

// Playwright's isolated fixture uses plain class names; map CSS Modules :global()
// to browser-ready selectors (Next.js does this transform in the application).
const drawerCss = readFileSync(resolve(process.cwd(), "components/ArenaToolDrawer.module.css"), "utf8")
  .replaceAll(":global(.timer-workspace)", ".timer-workspace");
const timerCss = readFileSync(resolve(process.cwd(), "styles/timer-panel.css"), "utf8");

// Freeze the real CSS entry animation at several points. This reproduces
// the transient opacity problem without relying on runner speed or axe timing.
for (const width of [390, 1440]) {
  test(`Arena drawer preserves readable surface during entry ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 844});
    await page.emulateMedia({reducedMotion: "no-preference"});
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>
      ${drawerCss}
      .drawer { animation-play-state: paused; }
    </style><div class="backdrop"><aside class="drawer" role="dialog" aria-label="Equipes"><p>Equipe 1</p></aside></div>`);
    const samples = await page.getByRole("dialog").evaluate(async element => {
      const animation = element.getAnimations()[0];
      if (!animation || !animation.effect) throw new Error("drawer entry animation missing");
      await animation.ready;
      const duration = Number(animation.effect.getComputedTiming().duration);
      return [0, .25, .5, .75, .99].map(progress => {
        animation.currentTime = duration * progress;
        return getComputedStyle(element).opacity;
      });
    });
    expect(samples).toEqual(["1", "1", "1", "1", "1"]);
    await page.emulateMedia({reducedMotion: "reduce"});
    await expect(page.getByRole("dialog")).toHaveCSS("animation-name", "none");
    await expect(page.getByRole("dialog")).toHaveCSS("opacity", "1");
  });
}


for (const viewport of [{ width: 390, height: 700 }, { width: 1440, height: 720 }]) {
  test(`timer controls stay reachable through drawer scrolling ${viewport.width}px`, async ({ page, isMobile }) => {
    await page.setViewportSize(viewport);
    await page.setContent(`
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        :root { --surface:#0d1713; --surface-2:#14201a; --border:#2b4b3d; --accent:#53e2aa;
          --ds-border:#2b4b3d; --ds-border-subtle:#22332b; --ds-surface-raised:#13231d;
          --ds-surface-control:#14201a; --ds-surface-subtle:#15231d; --ds-text-primary:white;
          --ds-text-secondary:#a5b8ac; --ds-accent:#53e2aa; --ds-accent-strong:#53e2aa;
          --space-1:.25rem; --space-2:.5rem; --space-3:.75rem; --space-4:1rem;
          --radius-lg:1rem; --radius-md:.5rem; --radius-pill:2rem;
          --font-size-xs:.7rem; --font-size-sm:.85rem; --font-size-xl:1.25rem;
          --font-bold:700; --font-semibold:600; --font-family-mono:monospace; }
        * {box-sizing:border-box} body{margin:0;background:#060b09;color:white;font:16px system-ui}
        .stack-lg {display:flex;flex-direction:column;gap:1rem}
        @media (min-width: 74.01rem) {
          .arena-content-full .arena-tab-content {height:100%;min-height:0}
        }
        @media (max-width: 48rem) {
          .arena-content-full .arena-tab-content {height:auto;min-height:0}
        }
        ${drawerCss}
        ${timerCss}
      </style>
      <div class="arena-content-full">
      <div class="backdrop">
        <aside class="drawer wide" role="dialog" aria-label="Timer">
          <header class="header"><h2>Timer</h2><button>Fechar</button></header>
          <div class="content scrollbarHidden" role="region" aria-label="Configurações e controles de Timer" tabindex="0">
            <div class="stack-lg arena-tab-content timer-workspace">
              <section class="timer-active-card">
                <div class="timer-active-toolbar">
                  <div><strong>Atividade cronometrada</strong><small>Encerrado · 00:00</small></div>
                  <div class="timer-active-toolbar-actions"><button class="button">Expandir prévia</button><button class="button">Tela cheia</button></div>
                </div>
                <div id="timer-active-preview" hidden><div class="timer-active-display">00:00</div></div>
              </section>
              <section class="timer-config-card">
                <div class="timer-config-section"><h3>Tempo da atividade</h3><div style="height:180px">Horas, minutos e segundos</div></div>
                <div class="timer-config-section"><h3>Conteúdo</h3><div style="height:260px">Título e instruções</div></div>
                <div class="timer-config-section"><h3>Alertas locais</h3><div style="height:180px">5 minutos, 1 minuto, ao encerrar</div></div>
                <div class="timer-setup-actions"><button data-testid="timer-start">Iniciar agora</button></div>
              </section>
            </div>
          </div>
        </aside>
      </div>
      </div>
    `);
    const scroll = page.getByRole("region", { name: "Configurações e controles de Timer" });
    const geometry = await scroll.evaluate((el) => {
      const workspace = el.querySelector<HTMLElement>(".timer-workspace")!;
      const css = getComputedStyle(workspace);
      return {
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        visibleOverflow: getComputedStyle(el).overflowY,
        scrollbarWidth: getComputedStyle(el).scrollbarWidth,
        scrollbarGutter: getComputedStyle(el).scrollbarGutter,
        workspaceHeight: workspace.getBoundingClientRect().height,
        workspaceStyle: css.height,
        workspaceOverflow: css.overflowY,
      };
    });
    expect(geometry.visibleOverflow).toBe("scroll");
    expect(geometry.scrollbarWidth).toBe("none");
    expect(geometry.scrollbarGutter).toBe("auto");
    expect(geometry.scrollHeight).toBeGreaterThan(geometry.clientHeight + 120);
    expect(geometry.workspaceHeight).toBeGreaterThan(geometry.clientHeight + 120);
    if (isMobile) {
      // Mobile WebKit does not implement mouse.wheel. Exercise the actual scroll owner
      // and its geometry; physical touch gestures still require device acceptance.
      await scroll.evaluate((el) => el.scrollBy(0, 1200));
    } else {
      await scroll.hover();
      await page.mouse.wheel(0, 1200);
    }
    await expect.poll(async () => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await expect(page.getByTestId("timer-start")).toBeInViewport();
    await scroll.evaluate((el) => { el.scrollTop = 0; });
    await scroll.focus();
    await page.keyboard.press("End");
    await expect.poll(async () => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await expect(page.getByTestId("timer-start")).toBeInViewport();
  });
}
