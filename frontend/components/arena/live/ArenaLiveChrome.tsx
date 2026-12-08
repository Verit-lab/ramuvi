"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ARENA_NAV_GROUPS, ARENA_NAV_SECONDARY, arenaCurrentDynamicLabel, arenaNavEntryActive, arenaNavEntryLabel,
  arenaNavSectionPinned, type ArenaNavEntry, type ArenaNavSecondaryId, type ArenaNavSecondarySection,
} from "./arena-navigation";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { Button, IconButton, Menu, MenuItem } from "@/components/ui";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import type { InterfaceSymbolId } from "@/lib/interface-symbols";
import RamuviLockup from "@/components/brand/RamuviLockup";
import RamuviMark from "@/components/brand/RamuviMark";
import styles from "./ArenaLiveChrome.module.css";

import { effectiveTimerStatus, formatTimer, timerRemainingSeconds, timerStatusLabel } from "@/lib/timer-clock";
import type { TimerState } from "@/lib/timer-api";
import type { ArenaDynamic, ArenaGlyphName, ArenaTool } from "./arena-types";

export type { ArenaDynamic, ArenaGlyphName, ArenaTool } from "./arena-types";

const SHARED_ARENA_GLYPHS: Partial<Record<ArenaGlyphName, InterfaceSymbolId>> = {"play": "play", "resume": "resume", "stop": "stop", "home": "home", "settings": "settings", "logout": "logout", "copy": "copy", "close": "close", "chevron-down": "expand", "activities": "activities", "journeys": "journey", "history": "history"};

export function ArenaGlyph({ name }: { name: ArenaGlyphName }) {
  const shared = SHARED_ARENA_GLYPHS[name];
  if (shared) return <InterfaceSymbol icon={shared} size={18} />;
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      {name === "qr" && <><path {...common} d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7"/><path {...common} d="M6 6h1M17 6h1M6 17h1"/></>}
      {name === "clock" && <><circle {...common} cx="12" cy="12" r="9"/><path {...common} d="M12 6v6l4 2"/></>}
      {name === "plug" && <path {...common} d="M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-6 6v4M6 11a6 6 0 0 0 6 6"/>}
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
      {name === "classrooms" && <><rect {...common} x="4" y="4" width="7" height="7" rx="1.5" /><rect {...common} x="13" y="4" width="7" height="7" rx="1.5" /><rect {...common} x="4" y="13" width="7" height="7" rx="1.5" /><rect {...common} x="13" y="13" width="7" height="7" rx="1.5" /></>}
      {name === "arena" && <><path {...common} d="M7 9h10a4 4 0 0 1 3.7 5.5l-1 2.5a2 2 0 0 1-3.2.8L14.8 16H9.2l-1.7 1.8a2 2 0 0 1-3.2-.8l-1-2.5A4 4 0 0 1 7 9Z" /><path {...common} d="M8 12v3M6.5 13.5h3M16 12h.01M18 14h.01" /></>}
    </svg>
  );
}

type ArenaSidebarProps = {
  teamsEnabled?: boolean;
  classroomName: string;
  gestureEnabled?: boolean;
  onBack: () => void;
  activeDynamic: ArenaDynamic;
  activeTool: ArenaTool;
  /** Dynamics still running server-side; a secondary disclosure never hides them. */
  inProgressDynamics?: readonly ArenaDynamic[];
  teacherUsername: string;
  sessionElapsed: string;
  sessionBusy: boolean;
  materialAction: ReactNode;
  evidenceAction: ReactNode;
  projectorAction: ReactNode;
  timerAction: ReactNode;
  wheelDraw?: boolean;
  onOpenDrawSettings?: () => void;
  drawSettingsOpen?: boolean;
  onCloseDrawSettings?: () => void;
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

const NO_DYNAMICS: readonly ArenaDynamic[] = [];

export function ArenaSidebar({
  classroomName, teamsEnabled = false, gestureEnabled = false, onBack, activeDynamic, activeTool, inProgressDynamics = NO_DYNAMICS,
  teacherUsername, sessionElapsed, sessionBusy,
  materialAction, evidenceAction, projectorAction, timerAction, wheelDraw = false, onOpenDrawSettings, drawSettingsOpen = false, onCloseDrawSettings, sessionCode, onCopyCode, onOpenQr,
  onGoDashboard, onOpenSettings, onLogout, onEndSession,
  onSelectDynamic, onSelectTool,
}: ArenaSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openSections, setOpenSections] = useState<Partial<Record<ArenaNavSecondaryId, boolean>>>({});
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

  // Primary and secondary entries share the registry, so Buzzer/Boss Battle are still named correctly.
  const currentLabel = arenaCurrentDynamicLabel(activeDynamic, wheelDraw);

  const pickDynamic = (id: ArenaDynamic) => { closeMenu(); onSelectDynamic(id); };
  const pickTool = (id: ArenaTool) => { closeMenu(); onSelectTool(id); };
  const renderEntry = (item: ArenaNavEntry) => {
    const active = arenaNavEntryActive(item, activeDynamic, activeTool);
    const label = arenaNavEntryLabel(item, teamsEnabled);
    return <button key={item.id} type="button" className={[active ? "active" : "", item.wide ? "arena-nav-wide" : ""].filter(Boolean).join(" ")}
      aria-current={active ? "page" : undefined} aria-label={label} aria-describedby={item.hint ? `arena-nav-hint-${item.id}` : undefined} title={item.hint ? `${label} — ${item.hint}` : label}
      onClick={() => item.kind === "dynamic"
        ? pickDynamic(item.target)
        : pickTool(item.target)}>
      <span aria-hidden="true"><ArenaGlyph name={item.icon} /></span>
      <strong>{label}</strong>
      {item.hint && <span id={`arena-nav-hint-${item.id}`} hidden style={{display:"none"}}>{item.hint}</span>}
    </button>;
  };
  // I5.6: compact secondary block. A disclosure toggles in place (no nested menu or
  // modal). Keep the disclosure mounted/focusable when pinned by live state.
  const renderSecondary = (section: ArenaNavSecondarySection) => {
    const pinned = arenaNavSectionPinned(section, activeDynamic, activeTool, inProgressDynamics);
    const expanded = !section.disclosure || pinned || Boolean(openSections[section.id]);
    const sectionId = `arena-nav-section-${section.id}`;
    return <div key={section.id} id={sectionId} className="arena-cockpit-nav-group arena-nav-secondary"
      data-nav-tier="secondary" data-nav-section={section.id}>
      <span className="arena-cockpit-nav-label">{section.label}</span>
      {section.disclosure && <button type="button" className="arena-nav-disclosure arena-nav-wide"
        aria-expanded={expanded} aria-controls={sectionId} aria-label={section.disclosure.label}
        aria-disabled={pinned || undefined}
        aria-describedby={pinned ? `${sectionId}-hint` : undefined}
        title={pinned ? "Dinâmica legada em uso" : section.disclosure.label}
        onClick={() => { if (!pinned) setOpenSections((current) => ({ ...current, [section.id]: !current[section.id] })); }}>
        <span aria-hidden="true"><InterfaceSymbol icon={expanded ? "collapse" : "expand"} size={18} /></span>
        <strong>{section.disclosure.label}</strong>
        {pinned && <span id={`${sectionId}-hint`} hidden style={{display:"none"}}>Permanece aberta enquanto uma dinâmica legada está em uso.</span>}
      </button>}
      {expanded && section.entries.map(renderEntry)}
    </div>;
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
          aria-label={`Voltar para a turma ${classroomName}`} title={`Voltar para a turma ${classroomName}`}
          data-teach-gesture-surface={gestureEnabled && !menuOpen ? "arena" : undefined}>
          <strong>{classroomName}</strong>
        </button>
      </nav>
      <div className="arena-nav-mobile-projector">
        {timerAction}
        {projectorAction}
        <IconButton label="Encerrar sessão da Arena" className="arena-session-stop" danger disabled={sessionBusy}
          onClick={() => { onCloseDrawSettings?.(); onEndSession(); }}><InterfaceSymbol icon="stop" size={22} /></IconButton>
      </div>
      <div className="arena-nav-contextual">
        <div className="arena-nav-split">
        <h2 className="arena-nav-contextual-heading" aria-labelledby="arena-current-dynamic">
          <button ref={triggerRef} type="button" className="arena-nav-menu-trigger"
            aria-label={`Dinâmicas da Arena: ${currentLabel}`}
            aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="arena-navigation-panel"
            onClick={() => { onCloseDrawSettings?.(); setMenuOpen((value) => !value); }}>
            <span className="arena-nav-selector-symbol" data-testid="arena-current-dynamic-icon" aria-hidden="true"><ArenaGlyph name={activeDynamic} /></span>
            <span className="arena-nav-selector-copy">
              <strong id="arena-current-dynamic">{currentLabel}</strong>
            </span>
            <span className="arena-nav-selector-chevron"><InterfaceSymbol icon={menuOpen ? "collapse" : "expand"} size={24}/></span>
          </button>
        </h2>
        {activeDynamic === "draw" && onOpenDrawSettings && <button type="button" className="arena-nav-context-settings" onClick={onOpenDrawSettings} aria-expanded={drawSettingsOpen} aria-controls="arena-draw-settings" aria-label="Ajustes do sorteio" title="Ajustes do sorteio"><InterfaceSymbol icon="settings" size={22} /></button>}
        </div>
      </div>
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
          {ARENA_NAV_SECONDARY.map(renderSecondary)}
          {activeDynamic !== "runbook" && <div className="arena-nav-mobile-exit">
            <button type="button" className="arena-nav-exit-dynamic" onClick={() => pickDynamic("runbook")}>
              <InterfaceSymbol icon="back" size={18} /><strong>Sair da dinâmica</strong>
            </button>
          </div>}
          <div className="arena-cockpit-nav-group arena-nav-mobile-session">
            <span className="arena-cockpit-nav-label">SESSÃO</span>
            <div className="arena-nav-elapsed" aria-label={`Tempo de sessão ${sessionElapsed}, limite de quatro horas`} title="Encerramento automático após 4 horas">
              <ArenaGlyph name="clock"/><span>Duração da sessão</span><strong>{sessionElapsed} / 4h</strong>
            </div>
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
  timerAction: ReactNode;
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
      data-compact={compact || undefined}
      aria-pressed={projectorActive}
      aria-label={projectorPending ? "Conectando projetor" : projectorActive ? "Projeção — Desativar projetor" : "Projeção — Ativar projetor"}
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
      <span className="arena-projector-toggle-label">{projectorPending ? "Conectando..." : "Projeção"}</span>
      <span className="arena-projector-toggle-state" data-state={projectorPending ? "pending" : projectorActive ? "active" : "inactive"} aria-hidden="true" />
    </button>
  );
}

/** Read-only presentation of the existing timer snapshot; opening the panel never mutates it. */
export function ArenaTimerButton({ state, syncStatus, nowMs, onOpen, expanded }: {
  state: TimerState;
  syncStatus: "loading" | "ready" | "error";
  nowMs: number;
  onOpen: () => void;
  expanded: boolean;
}) {
  const remaining = timerRemainingSeconds(state, nowMs);
  const timer = state.timer;
  const status = timer ? effectiveTimerStatus(timer, remaining) : undefined;
  const valid = syncStatus === "ready";
  const hasTime = valid && status !== undefined && status !== "CANCELLED";
  const urgent = valid && status === "RUNNING" && remaining <= 10;
  const label = !valid ? (syncStatus === "error" ? "Timer indisponível" : "Sincronizando Timer")
    : hasTime && status ? "Timer: " + formatTimer(remaining) + ", " + timerStatusLabel(status) : "Timer";
  return <button type="button" className="arena-timer-shortcut" data-testid="arena-timer-shortcut"
    aria-label={"Abrir " + label} title={label} aria-haspopup="dialog" aria-expanded={expanded}
    data-state={!valid ? syncStatus : status ?? "idle"} data-urgent={urgent || undefined} onClick={onOpen}>
    <ArenaGlyph name="timer" />
    <span>{hasTime ? formatTimer(remaining) : syncStatus === "error" ? "Timer !" : "Timer"}</span>
    {valid && status === "PAUSED" && <span aria-hidden="true">Ⅱ</span>}
    {valid && status === "READY" && <span className="arena-timer-state-mark" aria-hidden="true">○</span>}
    {valid && status === "FINISHED" && <span className="arena-timer-state-mark" aria-hidden="true">✓</span>}
    {urgent && <span aria-hidden="true">!</span>}
    {syncStatus === "loading" && <span aria-hidden="true">…</span>}
  </button>;
}

export function ArenaSessionHeader({
  classroomName,
  elapsed,
  timerAction,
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
        <div className="arena-session-elapsed arena-session-elapsed-secondary" aria-label={`Tempo de sessão ${elapsed}, limite de quatro horas`} title="Encerramento automático após 4 horas">
          <span aria-hidden="true">◷</span>
          <div>
            <strong>{elapsed} / 4h</strong>
          </div>
        </div>
        {timerAction}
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
          <InterfaceSymbol icon="stop" size={18} /> Encerrar sessão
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
