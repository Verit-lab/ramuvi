import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "./fixtures";

// Browser geometry without credentials/fixtures: the active CSS cascade must not
// bring back the old two-tier horizontal navigation on mobile.
const legacy = readFileSync(resolve(process.cwd(), "styles/arena-polish.css"), "utf8");
const reflow = readFileSync(resolve(process.cwd(), "styles/mobile-reflow.css"), "utf8");

for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
  test(`navigation uses sheet on small viewports and rail on desktop: ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.setContent(`
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
      <style>
        :root {font-size:16px;--surface:#102018;--surface-2:#172b20;--text:white;
          --border:#405b50;--accent:#50df9f;--space-3:.75rem;--space-4:1rem;
          --radius-lg:1rem;--ds-border:#405b50;--ds-text-primary:white;--ds-surface-raised:#102018}
        * {box-sizing:border-box} body{margin:0;background:#07100d;color:white}
        ${legacy}
        ${reflow}
      </style>
      <main class="arena-content-full">
        <div class="arena-live-shell">
          <aside class="arena-cockpit-nav">
            <button class="arena-nav-brand">A</button>
            <nav class="arena-nav-mobile-title"><button class="arena-live-classroom-link"><span>←</span><strong>Aprendizagem Profissional em Serviços de Vigilância</strong></button></nav>
            <div class="arena-nav-mobile-projector"><button class="arena-timer-shortcut" aria-label="Abrir Timer">Timer</button><button class="arena-projector-toggle" aria-label="Ativar projetor"><svg class="arena-projector-toggle-icon" viewBox="0 0 24 24"></svg><span class="arena-projector-toggle-label">Projetar</span></button><button class="arena-session-stop" aria-label="Encerrar sessão da Arena">■</button></div>
            <div class="arena-nav-contextual"><div class="arena-nav-split"><h2 class="arena-nav-contextual-heading"><button class="arena-nav-menu-trigger" aria-label="Dinâmicas da Arena"><span class="arena-nav-selector-symbol">▦</span><span class="arena-nav-selector-copy"><strong>Sorteio da turma</strong></span><span>⌄</span></button></h2></div></div>
            <button class="arena-nav-menu-backdrop" aria-label="Fechar menu da Arena"></button>
            <div class="arena-nav-panel" data-open="true">
              <div class="arena-nav-panel-head"><strong>Menu da Arena</strong><button>×</button></div>
              <div class="arena-nav-scroll">
                <div class="arena-nav-access"><div class="arena-nav-access-code"><small>Código de ingresso</small><strong>QA1234</strong></div><button aria-label="Copiar código da sessão QA1234">C</button></div>
                <div class="arena-cockpit-nav-group"><span class="arena-cockpit-nav-label">CONTEÚDO</span><button><strong>Material da sessão</strong></button></div>
                <div class="arena-cockpit-nav-group"><span class="arena-cockpit-nav-label">INTERAÇÕES</span><button><strong>Quiz</strong></button></div>
                <div class="arena-cockpit-nav-group"><span class="arena-cockpit-nav-label">CONDUÇÃO</span><button><strong>Presença e acesso</strong></button></div>
                <div class="arena-cockpit-nav-group"><span class="arena-cockpit-nav-label">ACOMPANHAMENTO</span><button class="arena-nav-wide"><strong>Evidências da aprendizagem</strong></button></div>
                <div class="arena-cockpit-nav-group arena-nav-secondary" data-nav-tier="secondary" data-nav-section="tools"><span class="arena-cockpit-nav-label">FERRAMENTAS</span><button aria-label="Timer"><span>T</span><strong>Timer</strong></button><button aria-label="Pontuação rápida"><span>P</span><strong>Pontuação rápida</strong></button><button aria-label="Buzzer"><span>B</span><strong>Buzzer</strong></button></div>
                <div class="arena-cockpit-nav-group arena-nav-secondary" data-nav-tier="secondary" data-nav-section="legacy"><span class="arena-cockpit-nav-label">LEGADO</span><button class="arena-nav-disclosure arena-nav-wide" aria-expanded="false" aria-label="Dinâmicas legadas"><span>⌄</span><strong>Dinâmicas legadas</strong></button></div>
                <div class="arena-cockpit-nav-group arena-nav-mobile-session"><div class="arena-nav-elapsed">Duração da sessão</div></div>
              </div>
              <div class="arena-nav-professor">Professor</div>
            </div>
          </aside>
          <div class="arena-session-workspace">
            <header class="topbar app-topbar arena-live-topbar">
              <nav class="arena-live-context">
                <button class="arena-live-classroom-link"><span>←</span><strong>Aprendizagem Profissional em Serviços de Vigilância</strong></button>
              </nav>
              <div class="topbar-actions arena-session-actions"><button>Projetar</button><button>Encerrar sessão</button></div>
            </header>
          </div>
        </div>
      </main>
    `);
    const m = await page.evaluate(() => {
      const rect = (q: string) => document.querySelector<HTMLElement>(q)!.getBoundingClientRect();
      const menu = document.querySelector<HTMLElement>(".arena-nav-panel")!;
      const items = Array.from(menu.querySelectorAll<HTMLElement>(".arena-cockpit-nav-group:not(.arena-nav-mobile-session)"));
      const menuRect = rect(".arena-nav-panel");
      const projectorRect = rect(".arena-nav-mobile-projector");
      const triggerRect = rect(".arena-nav-split");
      return {
        triggerVisible: getComputedStyle(document.querySelector(".arena-nav-menu-trigger")!).display !== "none",
        projectorVisible: getComputedStyle(document.querySelector(".arena-nav-mobile-projector")!).display !== "none",
        projectorAboveMenu: triggerRect.top >= projectorRect.bottom + 7 && projectorRect.width >= 44,
        projectorTarget: rect(".arena-projector-toggle").width >= 44 && rect(".arena-projector-toggle").height >= 44,
        labelHidden: getComputedStyle(document.querySelector(".arena-projector-toggle-label")!).display === "none",
        sheet: Math.abs(menuRect.left) <= 1 && Math.abs(menuRect.width - innerWidth) <= 1
          && Math.abs(menuRect.bottom - innerHeight) <= 1 && menuRect.top >= 0,
        sameWidth: Math.abs(projectorRect.width - triggerRect.width) <= 1,
        projectorInside: projectorRect.left >= -1 && projectorRect.right <= innerWidth + 1,
        menuVisible: getComputedStyle(menu).display !== "none",
        within: menuRect.x >= -1 && menuRect.right <= innerWidth + 1,
        groupVisible: items.every((el) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0),
        overflow: document.documentElement.scrollWidth - innerWidth,
        railVisible: rect(".arena-cockpit-nav").width > 0,
        sessionCodeVisible: getComputedStyle(document.querySelector(".arena-nav-access")!).display !== "none",
        codeHeight: rect(".arena-nav-access button").height,
        codeAtTop: rect(".arena-nav-access").top >= rect(".arena-nav-panel-head").bottom - 1 && rect(".arena-nav-access").bottom <= items[0].getBoundingClientRect().top + 1,
        codeContained: rect(".arena-nav-access button").left >= -1 && rect(".arena-nav-access button").right <= innerWidth + 1,
        // I5.6: the compact secondary block keeps the shared targets and stays inside the sheet/rail.
        secondary: Array.from(menu.querySelectorAll<HTMLElement>('[data-nav-tier="secondary"] > button')).filter(button=>button.getClientRects().length>0).map((button) => {
          const r = button.getBoundingClientRect();
          return { height: r.height, inside: r.left >= -1 && r.right <= innerWidth + 1 };
        }),
      };
    });
    expect(m.railVisible).toBe(true);
    expect(m.groupVisible).toBe(true);
    expect(m.within).toBe(true);
    expect(m.overflow).toBeLessThanOrEqual(1);
    expect(m.secondary).toHaveLength(width<=768?4:3);
    for (const item of m.secondary) expect(item.inside).toBe(true);
    if (width <= 768) {
      for (const item of m.secondary) expect(item.height).toBeGreaterThanOrEqual(44);
      expect(m.triggerVisible).toBe(true);
      expect(m.projectorVisible).toBe(true);
      expect(m.projectorAboveMenu).toBe(true);
      expect(m.sameWidth).toBe(true);
      expect(m.projectorInside).toBe(true);
      expect(m.menuVisible).toBe(true);
      expect(m.projectorTarget).toBe(true);
      expect(m.labelHidden).toBe(width<=350);
      expect(m.sheet).toBe(true);
      expect(m.sessionCodeVisible).toBe(true);
      expect(m.codeHeight).toBeGreaterThanOrEqual(44);
      expect(m.codeContained).toBe(true);
      expect(m.codeAtTop).toBe(true);
      // Short viewport: the last action stays reachable through the internal scroll.
      await page.setViewportSize({ width, height: 360 });
      const last = page.getByText("Duração da sessão");
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      await expect(page.locator(".arena-nav-panel-head")).toBeInViewport();
    } else {
      expect(m.sessionCodeVisible).toBe(false);
      expect(m.triggerVisible).toBe(false);
      expect(m.projectorVisible).toBe(false);
    }
  });
}
