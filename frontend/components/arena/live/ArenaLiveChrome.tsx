"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ARENA_NAV_GROUPS, arenaNavEntryActive, type ArenaNavEntry } from "./arena-navigation";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { Button, Menu, MenuItem } from "@/components/ui";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import RamuviLockup from "@/components/brand/RamuviLockup";
import RamuviMark from "@/components/brand/RamuviMark";
import styles from "./ArenaLiveChrome.module.css";

import type { ArenaDynamic, ArenaGlyphName, ArenaTool } from "./arena-types";

export type { ArenaDynamic, ArenaGlyphName, ArenaTool } from "./arena-types";

export function ArenaGlyph({ name }: { name: ArenaGlyphName }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      {name === "settings" && <><circle {...common} cx="12" cy="12" r="3"/><path {...common} d="m10 3-.7 2.5-2 .9L5 5.5 3 9l2 1.7v2.6L3 15l2 3.5 2.4-.9 1.9.9L10 21h4l.7-2.5 2-.9 2.3.9 2-3.5-2-1.7v-2.6L21 9l-2-3.5-2.4.9-1.9-.9L14 3z"/></>}
      {name === "logout" && <path {...common} d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M10 12h10m-4-4 4 4-4 4"/>}
      {name === "stop" && <><circle {...common} cx="12" cy="12" r="9"/><rect {...common} x="9" y="9" width="6" height="6" rx=".7"/></>}
      {name === "copy" && <><rect {...common} x="8" y="8" width="12" height="12" rx="2"/><path {...common} d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>}
      {name === "qr" && <><path {...common} d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7"/><path {...common} d="M6 6h1M17 6h1M6 17h1"/></>}
      {name === "clock" && <><circle {...common} cx="12" cy="12" r="9"/><path {...common} d="M12 6v6l4 2"/></>}
      {name === "close" && <path {...common} d="m6 6 12 12M18 6 6 18"/>}
      {name === "play" && <path {...common} d="M7 4l14 8-14 8z"/>}
      {name === "resume" && <><circle {...common} cx="12" cy="12" r="9"/><path {...common} d="m10 8 6 4-6 4z"/></>}
      {name === "plug" && <path {...common} d="M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-6 6v4M6 11a6 6 0 0 0 6 6"/>}
      {name === "chevron-down" && <path {...common} d="m6 9 6 6 6-6"/>}
      {name === "draw" && <><circle {...common} cx="12" cy="12" r="7" /><circle {...common} cx="12" cy="12" r="2.5" /><path {...common} d="M12 2v3M19 5l-2 2M22 12h-3" /></>}
      {name === "quiz" && <><path {...common} d="M9.5 9a2.7 2.7 0 1 1 4.7 1.8c-1.2 1-2.2 1.4-2.2 3" /><path {...common} d="M12 18h.01" /><circle {...common} cx="12" cy="12" r="9" /></>}
      {name === "learning-check" && <><circle {...common} cx="12" cy="12" r="8" /><path {...common} d="m8.5 12 2.2 2.2 4.8-5" /></>}
      {name === "poll" && <><circle {...common} cx="12" cy="12" r="8" /><path {...common} d="M12 4v8h8M12 12l-5.6 5.6" /></>}
      {name === "wordcloud" && <path {...common} d="M7.5 18h9.2a4.3 4.3 0 0 0 .8-8.5A5.8 5.8 0 0 0 6.6 8.2 4.8 4.8 0 0 0 7.5 18Z" />}
      {name === "buzzer" && <path {...common} d="m13.5 2-7 11h5l-1 9 7-12h-5l1-8Z" />}
      {name === "boss" && <><path {...common} d="m12 3 7 4-7 4-7-4 7-4Z" /><path {...common} d="m5 7 7 4 7-4v10l-7 4-7-4V7Z" /><path {...common} d="M12 11v10" /></>}
      {name === "runbook" && <><rect {...common} x="4" y="4" width="16" height="16" rx="2" /><path {...common} d="m10 8 5 4-5 4V8Z" /></>}
      {name === "timer" && <><circle {...common} cx="12" cy="13" r="7" /><path {...common} d="M12 13V9M9 2h6M12 6V4" /></>}
      {name === "groups" && <><circle {...common} cx="9" cy="9" r="3" /><circle {...common} cx="17" cy="10" r="2.3" /><path {...common} d="M3.5 19a5.5 5.5 0 0 1 11 0M14 18a4 4 0 0 1 6.5-3.1" /></>}
      {name === "attendance" && <><rect {...common} x="5" y="3" width="14" height="18" rx="2" /><path {...common} d="m8.5 12 2.2 2.2 4.8-5" /></>}
      {name === "ranking" && <><path {...common} d="M5 19V11M12 19V5M19 19v-6" /><path {...common} d="M3 19h18" /></>}
      {name === "score" && <><circle {...common} cx="12" cy="12" r="8" /><path {...common} d="M12 8v8M8 12h8" /></>}
      {name === "material" && <><path {...common} d="M4 5a3 3 0 0 1 3-2h13v17H7a3 3 0 0 0-3 2V5Z" /><path {...common} d="M4 19a3 3 0 0 1 3-2h13M8 7h8M8 11h6" /></>}
      {name === "evidence" && <><path {...common} d="M4 19V5M4 19h16M8 15l4-4 3 2 5-6" /><circle {...common} cx="20" cy="7" r="1" /></>}
      {name === "home" && <path {...common} d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1v-8Z" />}
      {name === "activities" && <><path {...common} d="M10 6h10M10 12h10M10 18h10" /><path {...common} d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" /></>}
      {name === "journeys" && <><circle {...common} cx="6" cy="18" r="2" /><circle {...common} cx="18" cy="6" r="2" /><path {...common} d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" /></>}
      {name === "history" && <><path {...common} d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" /><path {...common} d="M3.5 3.5v5h5M12 7.5V12l3 2" /></>}
      {name === "classrooms" && <><rect {...common} x="4" y="4" width="7" height="7" rx="1.5" /><rect {...common} x="13" y="4" width="7" height="7" rx="1.5" /><rect {...common} x="4" y="13" width="7" height="7" rx="1.5" /><rect {...common} x="13" y="13" width="7" height="7" rx="1.5" /></>}
      {name === "arena" && <><path {...common} d="M7 9h10a4 4 0 0 1 3.7 5.5l-1 2.5a2 2 0 0 1-3.2.8L14.8 16H9.2l-1.7 1.8a2 2 0 0 1-3.2-.8l-1-2.5A4 4 0 0 1 7 9Z" /><path {...common} d="M8 12v3M6.5 13.5h3M16 12h.01M18 14h.01" /></>}
    </svg>
  );
}

type ArenaSidebarProps = {
  classroomName: string;
  onBack: () => void;
  activeDynamic: ArenaDynamic;
  activeTool: ArenaTool;
  teacherUsername: string;
  sessionElapsed: string;
  sessionBusy: boolean;
  materialAction: ReactNode;
  evidenceAction: ReactNode;
  projectorAction: ReactNode;
  sessionCode?: string;
  onCopyCode: () => void;
  onOpenQr?: () => void;
  onGoDashboard: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onEndSession: () => void;
  onSelectDynamic: (dynamic: ArenaDynamic) => void;
  onSelectTool: (tool: ArenaTool) => void;
};

export function ArenaSidebar({
  classroomName, onBack, activeDynamic, activeTool, teacherUsername, sessionElapsed, sessionBusy,
  materialAction, evidenceAction, projectorAction, sessionCode, onCopyCode, onOpenQr,
  onGoDashboard, onOpenSettings, onLogout, onEndSession,
  onSelectDynamic, onSelectTool,
}: ArenaSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  useBodyScrollLock(menuOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    if (!menuOpen) return;
    const query = window.matchMedia("(max-width: 48rem)");
    if (!query.matches) return;
    const returnFocus = triggerRef.current;
    const panel = panelRef.current;
    // Inert everything outside the sheet (except its backdrop). Body portals opened
    // later are untouched, and the cleanup releases the page before they take focus.
    const inerted: Element[] = [];
    for (let node: HTMLElement | null = panel; node && node !== document.body; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement?.children ?? [])) {
        if (sibling === node || sibling.hasAttribute("inert")
          || sibling.classList.contains("arena-nav-menu-backdrop")) continue;
        sibling.setAttribute("inert", "");
        inerted.push(sibling);
      }
    }
    // Always open at the access controls, even after scrolling to session actions.
    const scroll = panel?.querySelector<HTMLElement>(".arena-nav-scroll");
    if (scroll) scroll.scrollTop = 0;
    panel?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeMenu(); return; }
      if (event.key !== "Tab") return;
      const focusables = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),[tabindex="0"]',
      ) ?? []).filter((node) => node.getClientRects().length > 0);
      if (!focusables.length) { event.preventDefault(); return; }
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    const onResize = () => { if (!query.matches) closeMenu(); };
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      // A portal dialog may have acquired focus from one of the navigation actions.
      inerted.forEach((node) => node.removeAttribute("inert"));
      const otherDialog = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]'))
        .some((node) => node !== panel);
      if (!otherDialog) returnFocus?.focus();
    };
  }, [menuOpen]);

  const currentEntry = ARENA_NAV_GROUPS.flatMap(group => group.entries)
    .find(entry => entry.kind === "dynamic" && arenaNavEntryActive(entry, activeDynamic, null));
  const currentLabel = activeDynamic === "runbook" ? "Roteiro da Arena"
    : activeDynamic === "learning-check" ? "Verificação de aprendizagem" : currentEntry?.label ?? "Sorteio";

  const pickDynamic = (id: ArenaDynamic) => { closeMenu(); onSelectDynamic(id); };
  const pickTool = (id: ArenaTool) => { closeMenu(); onSelectTool(id); };
  const renderEntry = (item: ArenaNavEntry) => {
    const active = arenaNavEntryActive(item, activeDynamic, activeTool);
    return <button key={item.id} type="button" className={[active ? "active" : "", item.wide ? "arena-nav-wide" : ""].filter(Boolean).join(" ")}
      aria-current={active ? "page" : undefined} aria-label={item.label} title={item.label}
      onClick={() => item.kind === "dynamic"
        ? pickDynamic(item.target)
        : pickTool(item.target)}>
      <span aria-hidden="true"><ArenaGlyph name={item.icon} /></span>
      <strong>{item.label}</strong>
    </button>;
  };

  return (
    <aside className="arena-cockpit-nav" aria-label="Ferramentas da Arena">
      <button type="button" className="arena-nav-brand" onClick={onGoDashboard}
        aria-label="Voltar para Turmas" title="Voltar para Turmas">
        <RamuviLockup environment="teach" className="arena-brand-lockup" />
        <RamuviMark className="arena-brand-symbol" />
      </button>
      <nav className="arena-nav-mobile-title" aria-label="Turma atual">
        <button type="button" className="arena-live-classroom-link" onClick={onBack}
          aria-label={`Voltar para a turma ${classroomName}`} title={`Voltar para a turma ${classroomName}`}>
          <span className="arena-mobile-return"><InterfaceSymbol icon="back" size={20}/> Voltar para a turma</span><strong>{classroomName}</strong>
        </button>
      </nav>
      <button ref={triggerRef} type="button" className="arena-nav-menu-trigger"
        aria-label="Dinâmicas da Arena" aria-describedby="arena-current-dynamic"
        aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="arena-navigation-panel"
        onClick={() => setMenuOpen((value) => !value)}>
        <span className="arena-nav-selector-symbol"><ArenaGlyph name="classrooms" /></span>
        <span className="arena-nav-selector-copy">
          <span>Dinâmicas da Arena</span>
          <strong id="arena-current-dynamic">{currentLabel}</strong>
        </span>
        <span className="arena-nav-selector-chevron"><InterfaceSymbol icon={menuOpen ? "collapse" : "expand"} size={20}/></span>
      </button>
      <div className="arena-nav-mobile-projector">{projectorAction}</div>
      {menuOpen && <button type="button" className="arena-nav-menu-backdrop"
        aria-label="Fechar menu da Arena" onClick={closeMenu} />}
      <div id="arena-navigation-panel" ref={panelRef} className="arena-nav-panel"
        data-open={menuOpen ? "true" : "false"}
        role={menuOpen ? "dialog" : undefined} aria-modal={menuOpen || undefined}
        aria-label={menuOpen ? "Menu da Arena" : undefined}>
        <div className="arena-nav-panel-head">
          <strong>Menu da Arena</strong>
          <button type="button" aria-label="Fechar menu da Arena" onClick={closeMenu}><ArenaGlyph name="close" /></button>
        </div>
        <div className="arena-nav-scroll" role="navigation" aria-label="Dinâmicas da Arena">
          <div className="arena-nav-access">
            <div className="arena-nav-access-code">
              <small>Código de ingresso</small>
              <strong>{sessionCode || "Indisponível"}</strong>
            </div>
            {sessionCode && <button type="button" onClick={onCopyCode}
              aria-label={`Copiar código da sessão ${sessionCode}`} title="Copiar código">
              <ArenaGlyph name="copy" />
            </button>}
            {sessionCode && onOpenQr && <button type="button" aria-label="Mostrar QR Code da sessão"
              title="Mostrar QR Code" onClick={() => { closeMenu(); onOpenQr(); }}><ArenaGlyph name="qr" /></button>}
          </div>
          {ARENA_NAV_GROUPS.flatMap((group) => [
            ...(group.id === "followup" ? [
              <div key="content" className="arena-cockpit-nav-group arena-nav-group-aula" data-nav-group="content">
                <span className="arena-cockpit-nav-label">CONTEÚDO</span>
                <div className="arena-nav-slot" onClick={closeMenu}>{materialAction}</div>
                <button type="button" className={activeDynamic === "runbook" ? "active" : ""}
                  aria-current={activeDynamic === "runbook" ? "page" : undefined}
                  aria-label="Roteiro da Arena" title="Roteiro da Arena" onClick={() => pickDynamic("runbook")}>
                  <span aria-hidden="true"><ArenaGlyph name="runbook" /></span><strong>Roteiro da Arena</strong>
                </button>
              </div>
            ] : []),
            <div key={group.id} className="arena-cockpit-nav-group" data-nav-group={group.id}>
              <span className="arena-cockpit-nav-label">{group.label}</span>
              {group.entries.map(renderEntry)}
              {group.id === "followup" && <div className="arena-nav-slot arena-nav-wide" onClick={closeMenu}>{evidenceAction}</div>}
            </div>
          ])}
          <div className="arena-cockpit-nav-group arena-nav-mobile-session">
            <span className="arena-cockpit-nav-label">GERENCIAMENTO</span>
            <div className="arena-nav-elapsed" aria-label={`Tempo de sessão ${sessionElapsed}, limite de quatro horas`} title="Encerramento automático após 4 horas">
              <ArenaGlyph name="clock"/><span>Duração da sessão</span><strong>{sessionElapsed} / 4h</strong>
            </div>
            <button className="arena-nav-wide" type="button" onClick={() => { closeMenu(); onOpenSettings(); }}>
              <span aria-hidden="true"><ArenaGlyph name="settings" /></span><strong>Configurações</strong>
            </button>
            <button className="arena-nav-wide" type="button" onClick={() => { closeMenu(); onLogout(); }}>
              <span aria-hidden="true"><ArenaGlyph name="logout" /></span><strong>Sair da conta</strong>
            </button>
            <button type="button" className="arena-nav-danger arena-nav-wide" disabled={sessionBusy}
              onClick={() => { closeMenu(); onEndSession(); }}>
              <span aria-hidden="true"><ArenaGlyph name="stop" /></span><strong>Encerrar sessão da Arena</strong>
            </button>
          </div>
        </div>
        <div className="arena-nav-professor">
          <Menu trigger={(triggerProps) => (
            <button {...triggerProps} type="button" className="topbar-profile arena-live-profile"
              aria-label="Abrir menu do professor">
              <span className="topbar-profile-avatar">{teacherUsername.trim().charAt(0).toUpperCase() || "P"}</span>
              <span className="topbar-profile-copy"><strong>{teacherUsername}</strong><small>Professor</small></span>
              <span className="topbar-profile-chevron">⌄</span>
            </button>
          )}>
            <MenuItem icon={<ArenaGlyph name="settings"/>} description="Perfil, sistema e backup" onSelect={onOpenSettings}>Configurações</MenuItem>
            <MenuItem icon={<ArenaGlyph name="logout"/>} danger description="Sair da conta do professor" onSelect={onLogout}>Sair</MenuItem>
          </Menu>
        </div>
      </div>
    </aside>
  );
}

type ArenaSessionHeaderProps = {
  classroomName: string;
  elapsed: string;
  sessionBusy: boolean;
  canProject: boolean;
  onBack: () => void;
  onToggleProjector: () => void;
  projectorActive: boolean;
  projectorPending: boolean;
  onEndSession: () => void;
};

type ArenaProjectorButtonProps = {
  canProject: boolean;
  onToggleProjector: () => void;
  projectorActive: boolean;
  projectorPending: boolean;
  compact?: boolean;
};

/** One action contract, mounted in the mobile navigation or desktop session bar. */
export function ArenaProjectorButton({
  canProject, onToggleProjector, projectorActive, projectorPending, compact = false,
}: ArenaProjectorButtonProps) {
  return (
    <button
      type="button"
      className="arena-projector-toggle"
      aria-pressed={projectorActive}
      aria-label={projectorPending ? "Conectando projetor" : projectorActive ? (compact ? "Projetando — Desativar projetor" : "Desativar projetor") : (compact ? "Projetar dinâmica — Ativar projetor" : "Ativar projetor")}
      title={projectorActive ? "Fechar a janela de projeção deste navegador" : "Abrir uma janela de projeção"}
      data-active={projectorActive ? "true" : "false"}
      aria-busy={projectorPending || undefined}
      onClick={onToggleProjector}
      disabled={!canProject || projectorPending}
    >
      <svg className="arena-projector-toggle-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {projectorPending
          ? <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>
          : <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4M8 20h8" />{projectorActive && <path d="m8 10 2.5 2.5L16 7" />}</>}
      </svg>
      <span className="arena-projector-toggle-label">{projectorPending ? "Conectando..." : projectorActive ? "Projetando" : compact ? "Projetar dinâmica" : "Projetar"}</span>
    </button>
  );
}

export function ArenaSessionHeader({
  classroomName,
  elapsed,
  sessionBusy,
  canProject,
  onBack,
  onToggleProjector,
  projectorActive,
  projectorPending,
  onEndSession,
}: ArenaSessionHeaderProps) {
  return (
    <header className="topbar app-topbar arena-live-topbar">
      <nav className="arena-live-context" aria-label="Turma atual">
        <button
          type="button"
          className="arena-live-classroom-link"
          onClick={onBack}
          aria-label={`Voltar para a turma ${classroomName}`}
          title={`Voltar para a turma ${classroomName}`}
        >
          <InterfaceSymbol icon="back" size={20}/>
          <strong>{classroomName}</strong>
        </button>
      </nav>

      <div className="topbar-actions arena-session-actions">
        <div className="arena-session-elapsed" aria-label={`Tempo de sessão ${elapsed}, limite de quatro horas`} title="Encerramento automático após 4 horas">
          <span aria-hidden="true">◷</span>
          <div>
            <strong>{elapsed} / 4h</strong>
          </div>
        </div>
        <ArenaProjectorButton
          canProject={canProject}
          onToggleProjector={onToggleProjector}
          projectorActive={projectorActive}
          projectorPending={projectorPending}
        />
        <Button
          variant="danger"
          loading={sessionBusy}
          loadingLabel="Encerrando..."
          onClick={onEndSession}
        >
          Encerrar sessão
        </Button>
      </div>
    </header>
  );
}

export function ArenaLiveShell({
  sidebar,
  header,
  children,
}: {
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`arena-live-shell ${styles.liveShell}`}>
      {sidebar}
      <div className={`arena-session-workspace ${styles.workspace}`}>
        {header}
        {children}
      </div>
    </div>
  );
}
