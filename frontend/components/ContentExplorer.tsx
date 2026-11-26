"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { ContentOutlineNode } from "@/lib/learning-resource-api";
import type { AssetResolver } from "@/lib/content-media";
import {
  PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, ancestorsToExpand, clampPanelShare, collectParents, countDescendants,
  explorerAnchors, explorerPath, fitZoom, flattenExplorer, initiallyExpanded, mapRoot, nextZoom, projectOutline,
  type ExplorerNode,
} from "@/lib/content-explorer";
import { AnchoredMarkdown } from "./LibraryContentViews";
import styles from "./LibraryWorkspace.module.css";

const PANEL_STORAGE_KEY = "ramuvi.library.explorer.panel";
const COMPACT_QUERY = "(max-width: 899px)";

function readStoredShare(): number {
  try {
    const raw = window.localStorage.getItem(PANEL_STORAGE_KEY);
    return raw ? clampPanelShare(Number(raw)) : PANEL_DEFAULT;
  } catch {
    return PANEL_DEFAULT;
  }
}

function storeShare(value: number) {
  try { window.localStorage.setItem(PANEL_STORAGE_KEY, String(value)); } catch { /* per-viewer convenience only */ }
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type ScrollPosition = { left: number; top: number };

function MapBranch({ node, depth, branch, expanded, selected, active, onToggle, onSelect }: {
  node: ExplorerNode;
  depth: number;
  branch?: number;
  expanded: Set<string>;
  selected: string | null;
  active: string | null;
  onToggle: (anchor: string) => void;
  onSelect: (node: ExplorerNode) => void;
}) {
  const open = expanded.has(node.anchor);
  const hidden = countDescendants(node);
  const isSelected = selected === node.anchor;
  return (
    <li className={styles.mindItem} data-depth={depth} data-branch={branch}>
      <div className={styles.mindRow}>
        <button
          className={`${styles.mindNode} ${isSelected ? styles.mindNodeSelected : ""} ${!isSelected && active === node.anchor ? styles.mindNodeActive : ""}`}
          type="button" title={node.title} data-anchor={node.anchor}
          aria-current={isSelected ? "true" : undefined}
          onClick={() => onSelect(node)}
        >
          {node.title}
        </button>
        {node.children.length > 0 && (
          <button
            className={styles.mindToggle}
            type="button"
            aria-expanded={open}
            aria-label={open ? `Recolher ${node.title}` : `Expandir ${node.title} (${hidden} ${hidden === 1 ? "tópico" : "tópicos"})`}
            onClick={() => onToggle(node.anchor)}
          >
            {open ? <span aria-hidden="true" className={styles.mindMinus} /> : <span aria-hidden="true">{hidden}</span>}
          </button>
        )}
      </div>
      {open && (
        <ul className={styles.mindChildren}>
          {node.children.map((child) => (
            <MapBranch key={child.anchor} node={child} depth={depth + 1} expanded={expanded} selected={selected}
              active={active} onToggle={onToggle} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Mind Map Explorer (v0.13.1). The map stays on screen while the selected section is read in a
 * side panel that reuses the canonical reader (AnchoredMarkdown → SafeMarkdown) with the whole
 * body: no Markdown splitting, anchors only from the backend outline (ADR-0080).
 *
 * State is local and separated: selected node, active anchor (what the panel shows while
 * scrolling), expansion, zoom and map scroll position, panel visibility/size.
 */
export function ContentExplorer({ outline, title, body, resolveAsset }: {
  outline: ContentOutlineNode[];
  title?: string;
  body: string;
  resolveAsset?: AssetResolver;
}) {
  const projected = useMemo(() => projectOutline(outline), [outline]);
  const { root, branches } = useMemo(() => mapRoot(projected), [projected]);
  const visibleNodes = useMemo(() => flattenExplorer(projected), [projected]);
  const readingAnchors = useMemo(() => explorerAnchors(projected), [projected]);

  const [expanded, setExpanded] = useState(() => initiallyExpanded(branches));
  const [selected, setSelected] = useState<string | null>(null);
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [panelShare, setPanelShare] = useState(() => (typeof window === "undefined" ? PANEL_DEFAULT : readStoredShare()));
  const [zoom, setZoom] = useState(1);
  const [compactView, setCompactView] = useState<"map" | "content">("map");
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const compact = useMediaQuery(COMPACT_QUERY);

  const explorerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const panelHeadingRef = useRef<HTMLHeadingElement>(null);
  const savedMapScroll = useRef<ScrollPosition | null>(null);
  /** Section kept aligned while images/diagrams above it load and change the panel height. */
  const pinnedAnchors = useRef<string[] | null>(null);
  const panelContentRef = useRef<HTMLDivElement>(null);

  const mapVisible = compact ? compactView === "map" : !(panelOpen && maximized);
  const panelVisible = compact ? compactView === "content" && panelOpen : panelOpen;

  /* The map is hidden (not unmounted) when the panel is maximized or on a phone while reading:
     its scroll position is saved before hiding and restored when it is shown again. */
  const saveMapScroll = useCallback(() => {
    const viewport = viewportRef.current;
    if (viewport && viewport.offsetParent !== null) savedMapScroll.current = { left: viewport.scrollLeft, top: viewport.scrollTop };
  }, []);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!mapVisible || !viewport || !savedMapScroll.current) return;
    viewport.scrollTo({ left: savedMapScroll.current.left, top: savedMapScroll.current.top });
  }, [mapVisible]);

  const nodeTitle = useCallback((anchor: string | null) => {
    if (!anchor) return null;
    return explorerPath(projected, anchor)?.at(-1)?.title ?? null;
  }, [projected]);

  /** Scrolls the reading panel (only the panel) to the canonical anchor; false when absent. */
  const scrollPanelTo = useCallback((anchors: string[], behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth") => {
    const container = panelScrollRef.current;
    if (!container) return false;
    for (const anchor of anchors) {
      const target = container.querySelector<HTMLElement>(`[id="${CSS.escape(anchor)}"]`);
      if (!target) continue;
      const offset = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 8;
      container.scrollTo({ top: Math.max(0, offset), behavior });
      pinnedAnchors.current = anchors;
      target.tabIndex = -1;
      setActiveAnchor(anchors[0]);
      return true;
    }
    return false;
  }, []);

  /* Lazy images and diagrams above the section grow after the first scroll; keep the selected
     section aligned until the reader scrolls on their own (wheel, touch or keys). */
  useEffect(() => {
    const content = panelContentRef.current;
    if (!content || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (pinnedAnchors.current) scrollPanelTo(pinnedAnchors.current, "auto");
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [panelOpen, scrollPanelTo]);
  const releasePin = () => { pinnedAnchors.current = null; };

  /* Runs after React commits the selection (the panel and its heading exist then). */
  function revealInPanel(node: ExplorerNode, moveFocus: boolean) {
    window.requestAnimationFrame(() => {
      const found = scrollPanelTo(node.anchors);
      setNotice(found ? null : "Esta seção não foi localizada no texto do material. O painel mostra o conteúdo completo.");
      if (moveFocus) {
        // Phone: the panel replaces the map below the material header; bring it on screen.
        panelHeadingRef.current?.closest("section")?.scrollIntoView({ block: "start", behavior: "auto" });
        panelHeadingRef.current?.focus({ preventScroll: true });
      }
    });
  }

  function select(node: ExplorerNode) {
    if (compact) saveMapScroll();
    setSelected(node.anchor);
    setPanelOpen(true);
    setExpanded((current) => {
      const parents = ancestorsToExpand(projected, node.anchor).filter((anchor) => !current.has(anchor));
      return parents.length ? new Set([...current, ...parents]) : current;
    });
    revealInPanel(node, compact);
    setAnnouncement(`Seção “${node.title}” aberta no painel de leitura.`);
    if (compact) setCompactView("content");
  }

  function selectRelative(delta: 1 | -1) {
    const index = visibleNodes.findIndex((node) => node.anchor === selected);
    const next = visibleNodes[index + delta];
    if (next) select(next);
  }

  function focusSelectedNode() {
    window.requestAnimationFrame(() => {
      const anchor = selected;
      if (!anchor) return;
      mapRef.current?.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(anchor)}"]`)?.focus({ preventScroll: true });
    });
  }

  function closePanel() {
    releasePin();
    setPanelOpen(false);
    setMaximized(false);
    setCompactView("map");
    setActiveAnchor(null);
    focusSelectedNode();
  }

  function backToMap() {
    setCompactView("map");
    focusSelectedNode();
  }

  function toggleMaximized() {
    if (!maximized) saveMapScroll();
    setMaximized((value) => !value);
  }

  const toggle = (anchor: string) => setExpanded((current) => {
    const next = new Set(current);
    if (!next.delete(anchor)) next.add(anchor);
    return next;
  });

  function fit() {
    const viewport = viewportRef.current;
    const map = mapRef.current;
    if (!viewport || !map) return;
    setZoom(fitZoom(viewport.clientWidth, map.scrollWidth / zoom));
  }

  /* Scroll spy: the active anchor is the last heading that reached the top of the panel. */
  function onPanelScroll() {
    const container = panelScrollRef.current;
    if (!container) return;
    const top = container.getBoundingClientRect().top + 24;
    let current: string | null = null;
    for (const anchor of readingAnchors) {
      const heading = container.querySelector<HTMLElement>(`[id="${CSS.escape(anchor)}"]`);
      if (!heading) continue;
      if (heading.getBoundingClientRect().top <= top) current = anchor; else break;
    }
    if (current && current !== activeAnchor) setActiveAnchor(current);
  }
  const activeNode = activeAnchor ? explorerPath(projected, activeAnchor)?.at(-1)?.anchor ?? null : null;

  /* Divider: pointer drag and keyboard (ArrowLeft/Right, Home/End) — WCAG 2.5.7 alternative. */
  function resizeTo(value: number) {
    const share = clampPanelShare(value);
    setPanelShare(share);
    storeShare(share);
  }
  function onDividerPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onDividerPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const rect = explorerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    resizeTo(((rect.right - event.clientX) / rect.width) * 100);
  }
  function onDividerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 5;
    const next = event.key === "ArrowLeft" ? panelShare + step
      : event.key === "ArrowRight" ? panelShare - step
        : event.key === "Home" ? PANEL_MAX
          : event.key === "End" ? PANEL_MIN : null;
    if (next === null) return;
    event.preventDefault();
    resizeTo(next);
  }

  function onPanelKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    // An open image zoom dialog handles its own Escape.
    if ((event.target as HTMLElement).closest("dialog")) return;
    event.preventDefault();
    if (compact) backToMap(); else closePanel();
  }

  if (!outline.length) return (
    <div className={styles.projectionEmpty}>
      <strong>Mapa indisponível para este material</strong>
      <p>O mapa mostra os títulos do material. Adicione títulos (H1–H6) ao conteúdo para explorá-lo por aqui.</p>
    </div>
  );

  const rootTitle = root?.title ?? title ?? "Material";
  const selectedTitle = nodeTitle(selected);
  const selectedIndex = visibleNodes.findIndex((node) => node.anchor === selected);
  const explorerClass = [
    styles.explorer,
    panelOpen && !compact ? styles.explorerWithPanel : "",
    panelOpen && maximized && !compact ? styles.explorerMaximized : "",
    compact ? styles.explorerCompact : "",
  ].join(" ");

  return (
    <div className={styles.explorerShell}>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      {compact && panelOpen && (
        <div className={styles.explorerSwitch} role="group" aria-label="Alternar entre mapa e conteúdo">
          <button type="button" aria-pressed={compactView === "map"} onClick={backToMap}>Mapa</button>
          <button type="button" aria-pressed={compactView === "content"} onClick={() => { saveMapScroll(); setCompactView("content"); }}>Conteúdo</button>
        </div>
      )}
      <div ref={explorerRef} className={explorerClass} style={{ ["--panel-share" as string]: `${panelShare}%` }}>
        <section className={styles.mapPanel} aria-label="Mapa do conteúdo" hidden={!mapVisible}>
          <div className={styles.mapHeader}>
            <div className={styles.projectionIntro}>
              <strong>Mapa do conteúdo</strong>
              <span>Selecione um tópico para lê-lo ao lado, sem sair do mapa.</span>
            </div>
            <div className={styles.mapActions}>
              <button type="button" onClick={() => setExpanded(collectParents(branches))}>Expandir tudo</button>
              <button type="button" onClick={() => setExpanded(new Set())}>Recolher tudo</button>
              <span className={styles.zoomGroup} role="group" aria-label="Zoom do mapa">
                <button type="button" aria-label="Diminuir zoom" onClick={() => setZoom((value) => nextZoom(value, -1))}>−</button>
                <output aria-live="off" aria-label="Zoom atual">{Math.round(zoom * 100)}%</output>
                <button type="button" aria-label="Aumentar zoom" onClick={() => setZoom((value) => nextZoom(value, 1))}>+</button>
                <button type="button" onClick={fit}>Ajustar</button>
              </span>
            </div>
          </div>
          <MapViewport viewportRef={viewportRef} mapRef={mapRef} zoom={zoom}>
            {root
              ? <button className={`${styles.mindRoot} ${selected === root.anchor ? styles.mindNodeSelected : ""}`} type="button" title={rootTitle}
                  data-anchor={root.anchor} aria-current={selected === root.anchor ? "true" : undefined} onClick={() => select(root)}>{rootTitle}</button>
              : <strong className={styles.mindRoot} title={rootTitle}>{rootTitle}</strong>}
            {branches.length > 0 && (
              <ul className={styles.mindChildren}>
                {branches.map((node, index) => (
                  <MapBranch key={node.anchor} node={node} depth={1} branch={index % 6} expanded={expanded} selected={selected}
                    active={activeNode} onToggle={toggle} onSelect={select} />
                ))}
              </ul>
            )}
          </MapViewport>
        </section>

        {panelOpen && !compact && !maximized && (
          <div
            className={styles.explorerDivider}
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Redimensionar painel de leitura"
            aria-valuemin={PANEL_MIN}
            aria-valuemax={PANEL_MAX}
            aria-valuenow={panelShare}
            aria-valuetext={`Painel de leitura com ${panelShare}% da largura`}
            onPointerDown={onDividerPointerDown}
            onPointerMove={onDividerPointerMove}
            onKeyDown={onDividerKeyDown}
          />
        )}

        {panelOpen && (
          <section className={styles.readingPanel} aria-labelledby="explorer-panel-title" hidden={!panelVisible} onKeyDown={onPanelKeyDown}>
            <header className={styles.readingPanelHeader}>
              <div>
                <span>LEITURA</span>
                <h3 id="explorer-panel-title" ref={panelHeadingRef} tabIndex={-1}>{selectedTitle ?? rootTitle}</h3>
              </div>
              <div className={styles.readingPanelActions}>
                <button type="button" disabled={selectedIndex <= 0} onClick={() => selectRelative(-1)} aria-label="Seção anterior">‹</button>
                <button type="button" disabled={selectedIndex === -1 || selectedIndex >= visibleNodes.length - 1} onClick={() => selectRelative(1)} aria-label="Próxima seção">›</button>
                {compact
                  ? <button type="button" onClick={backToMap}>Voltar ao mapa</button>
                  : <button type="button" aria-pressed={maximized} onClick={toggleMaximized}>{maximized ? "Restaurar" : "Maximizar"}</button>}
                <button type="button" onClick={closePanel} aria-label="Fechar painel de leitura">Fechar</button>
              </div>
            </header>
            {notice && <p className={styles.readingNotice} role="status">{notice}</p>}
            <div ref={panelScrollRef} className={styles.readingScroll} onScroll={onPanelScroll} tabIndex={0}
              aria-label="Conteúdo do material" onWheel={releasePin} onTouchStart={releasePin} onKeyDown={releasePin} onPointerDown={releasePin}>
              <div ref={panelContentRef}>
                <AnchoredMarkdown outline={outline} resolveAsset={resolveAsset}>{body}</AnchoredMarkdown>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function MapViewport({ viewportRef, mapRef, zoom, children }: {
  viewportRef: RefObject<HTMLDivElement | null>;
  mapRef: RefObject<HTMLDivElement | null>;
  zoom: number;
  children: ReactNode;
}) {
  return (
    <div ref={viewportRef} className={styles.mapViewport}>
      <div ref={mapRef} className={styles.mindMap} style={{ zoom }}>{children}</div>
    </div>
  );
}
