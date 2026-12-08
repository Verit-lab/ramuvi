"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type FocusEvent } from "react";
import type { ContentOutlineNode } from "@/lib/learning-resource-api";
import type { AssetResolver } from "@/lib/content-media";
import {
  PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, ancestorsToExpand, clampPanelShare, collectParents, countDescendants,
  explorerAnchors, explorerPath, fitView, initiallyExpanded, mapRoot, nextZoom, panIntoView, projectOutline, zoomAt,
  type CanvasView, type ExplorerNode,
} from "@/lib/content-explorer";
import { IconButton } from "@/components/ui";
import { CloseIcon, CollapseAllIcon, ExpandAllIcon, FitIcon, ZoomInIcon, ZoomOutIcon } from "./ContentExplorerIcons";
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

type Point = { x: number; y: number };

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
export function ContentExplorer({ outline, title, body, resolveAsset, active = true }: {
  active?: boolean;
  outline: ContentOutlineNode[];
  title?: string;
  body: string;
  resolveAsset?: AssetResolver;
}) {
  const projected = useMemo(() => projectOutline(outline), [outline]);
  const { root, branches } = useMemo(() => mapRoot(projected), [projected]);
  const readingAnchors = useMemo(() => explorerAnchors(projected), [projected]);

  const [expanded, setExpanded] = useState(() => initiallyExpanded(branches));
  const [selected, setSelected] = useState<string | null>(null);
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelShare, setPanelShare] = useState(() => (typeof window === "undefined" ? PANEL_DEFAULT : readStoredShare()));
  const [view, setView] = useState<CanvasView>({ x: 32, y: 32, z: 1 });
  const [dragging, setDragging] = useState(false);
  const [compactView, setCompactView] = useState<"map" | "content">("map");
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const compact = useMediaQuery(COMPACT_QUERY);

  const explorerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const panelRegionRef = useRef<HTMLElement>(null);
  const manualView = useRef(false);
  const points = useRef(new Map<number, Point>());
  const readingScroll = useRef(0);
  /** Section kept aligned while images/diagrams above it load and change the panel height. */
  const pinnedAnchors = useRef<string[] | null>(null);
  const panelContentRef = useRef<HTMLDivElement>(null);

  const mapVisible = active && (!compact || compactView === "map");
  const panelVisible = active && panelOpen && (!compact || compactView === "content");

  const fit = useCallback(() => {
    const viewport = viewportRef.current;
    const map = mapRef.current;
    if (!viewport || !map || !viewport.clientWidth || !viewport.clientHeight) return;
    const center = map.firstElementChild as HTMLElement | null;
    setView(fitView({ width: viewport.clientWidth, height: viewport.clientHeight },
      { width: map.offsetWidth, height: map.offsetHeight },
      center ? center.offsetTop + center.offsetHeight / 2 : map.offsetHeight / 2));
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const map = mapRef.current;
    if (!mapVisible || !viewport || !map) return;
    const frame = () => { if (!manualView.current) fit(); };
    frame();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(frame);
    observer.observe(viewport);
    observer.observe(map);
    return () => observer.disconnect();
  }, [mapVisible, panelOpen, fit]);

  const zoomAround = useCallback((direction: 1 | -1, point?: Point) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    manualView.current = true;
    const x = point?.x ?? viewport.clientWidth / 2;
    const y = point?.y ?? viewport.clientHeight / 2;
    setView((current) => zoomAt(current, x, y, nextZoom(current.z, direction)));
  }, []);

  // Wheel zoom belongs to the map canvas only. Never cancel browser accessibility zoom.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !mapVisible) return;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.deltaY === 0) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      zoomAround(event.deltaY < 0 ? 1 : -1, { x: event.clientX - rect.left, y: event.clientY - rect.top });
    };
    viewport.addEventListener("wheel", wheel, { passive: false });
    return () => viewport.removeEventListener("wheel", wheel);
  }, [mapVisible, zoomAround]);

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || points.current.size >= 2 || (event.target as HTMLElement).closest("button, a, input, [role=button]")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    manualView.current = true;
    setDragging(true);
  }
  function movePan(event: PointerEvent<HTMLDivElement>) {
    const previous = points.current.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...points.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    points.current.set(event.pointerId, next);
    if (other) {
      const rect = event.currentTarget.getBoundingClientRect();
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(next.x - other.x, next.y - other.y);
      if (oldDistance > 0) {
        const px = (previous.x + other.x) / 2 - rect.left;
        const py = (previous.y + other.y) / 2 - rect.top;
        setView((current) => {
          const scaled = zoomAt(current, px, py, current.z * newDistance / oldDistance);
          return { ...scaled, x: scaled.x + (next.x - previous.x) / 2, y: scaled.y + (next.y - previous.y) / 2 };
        });
      }
    } else {
      setView((current) => ({ ...current, x: current.x + next.x - previous.x, y: current.y + next.y - previous.y }));
    }
  }
  function endPan(event: PointerEvent<HTMLDivElement>) {
    points.current.delete(event.pointerId);
    if (!points.current.size) setDragging(false);
  }
  function revealMapTarget(target: HTMLElement) {
    const viewport = viewportRef.current;
    if (!viewport || !mapVisible) return;
    const { dx, dy } = panIntoView(target.getBoundingClientRect(), viewport.getBoundingClientRect());
    if (dx || dy) {
      manualView.current = true;
      setView((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
    }
  }
  function onMapFocus(event: FocusEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target !== event.currentTarget && target.matches(":focus-visible")) revealMapTarget(target);
  }
  function onMapKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    const deltas: Record<string, Point> = { ArrowLeft: { x: 48, y: 0 }, ArrowRight: { x: -48, y: 0 },
      ArrowUp: { x: 0, y: 48 }, ArrowDown: { x: 0, y: -48 } };
    if (event.key === "+" || event.key === "=" || event.key === "-") {
      event.preventDefault(); zoomAround(event.key === "-" ? -1 : 1); return;
    }
    if (event.key === "Home") { event.preventDefault(); manualView.current = false; fit(); return; }
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    manualView.current = true;
    setView((current) => ({ ...current, x: current.x + delta.x, y: current.y + delta.y }));
  }

  const nodeTitle = useCallback((anchor: string | null) => {
    if (!anchor) return null;
    return explorerPath(projected, anchor)?.at(-1)?.title ?? null;
  }, [projected]);

  /** Scrolls the reading panel (only the panel) to the canonical anchor; false when absent. */
  const scrollPanelTo = useCallback((anchors: string[], behavior: ScrollBehavior = "auto") => {
    const container = panelScrollRef.current;
    if (!container) return false;
    for (const anchor of anchors) {
      const target = container.querySelector<HTMLElement>(`[id="${CSS.escape(anchor)}"]`);
      if (!target) continue;
      const offset = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 8;
      container.scrollTo({ top: Math.max(0, offset), behavior });
      pinnedAnchors.current = anchors;
      readingScroll.current = container.scrollTop;
      target.tabIndex = -1;
      setActiveAnchor(anchor);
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
  }, [panelVisible, scrollPanelTo]);
  const releasePin = () => { pinnedAnchors.current = null; };

  /* Runs after React commits the selection (the panel and canonical anchors exist then). */
  function revealInPanel(node: ExplorerNode, moveFocus: boolean) {
    window.requestAnimationFrame(() => {
      const found = scrollPanelTo(node.anchors);
      setNotice(found ? null : "Esta seção não foi localizada no texto do material. O painel mostra o conteúdo completo.");
      if (moveFocus) {
        // Phone: the panel replaces the map below the material header; bring it on screen.
        panelRegionRef.current?.focus({ preventScroll: true });
      }
    });
  }

  function select(node: ExplorerNode) {
    setSelected(node.anchor);
    setActiveAnchor(node.anchor);
    setPanelOpen(true);
    setExpanded((current) => {
      const parents = ancestorsToExpand(projected, node.anchor).filter((anchor) => !current.has(anchor));
      return parents.length ? new Set([...current, ...parents]) : current;
    });
    revealInPanel(node, compact);
    setAnnouncement(`Seção “${node.title}” aberta no painel de leitura.`);
    if (compact) setCompactView("content");
    else if (manualView.current) window.requestAnimationFrame(() => {
      const target = mapRef.current?.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(node.anchor)}"]`);
      if (target) revealMapTarget(target);
    });
  }

  function focusSelectedNode() {
    window.requestAnimationFrame(() => {
      const anchor = displayedSelection;
      if (!anchor) return;
      mapRef.current?.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(anchor)}"]`)?.focus({ preventScroll: true });
    });
  }

  function closePanel() {
    releasePin();
    setSelected(displayedSelection);
    setPanelOpen(false);
    setCompactView("map");
    setActiveAnchor(null);
    focusSelectedNode();
  }

  function backToMap() {
    setCompactView("map");
    focusSelectedNode();
  }

  const toggle = (anchor: string) => setExpanded((current) => {
    const next = new Set(current);
    if (!next.delete(anchor)) next.add(anchor);
    return next;
  });

  /* Scroll spy: the active anchor is the last heading that reached the top of the panel. */
  function onPanelScroll() {
    const container = panelScrollRef.current;
    if (!container) return;
    readingScroll.current = container.scrollTop;
    if (pinnedAnchors.current) return;
    const top = container.getBoundingClientRect().top + 24;
    let current: string | null = null;
    for (const anchor of readingAnchors) {
      const heading = container.querySelector<HTMLElement>(`[id="${CSS.escape(anchor)}"]`);
      if (!heading) continue;
      if (heading.getBoundingClientRect().top <= top) current = anchor; else break;
    }
    if (container.scrollHeight - container.scrollTop - container.clientHeight < 2) {
      const last = [...readingAnchors].reverse().find((anchor) => {
        const heading = container.querySelector<HTMLElement>(`[id="${CSS.escape(anchor)}"]`);
        return heading && heading.getBoundingClientRect().top < container.getBoundingClientRect().bottom - 24;
      });
      if (last) current = last;
    }
    if (current !== activeAnchor) setActiveAnchor(current);
  }
  const activePath = activeAnchor ? explorerPath(projected, activeAnchor) : null;
  const activeNode = activePath?.find((node, index) => index < activePath.length - 1 && node !== root && !expanded.has(node.anchor))?.anchor
    ?? activePath?.at(-1)?.anchor ?? null;
  const displayedSelection = panelOpen ? activeNode ?? selected : selected;
  useLayoutEffect(() => {
    if (panelVisible && panelScrollRef.current) panelScrollRef.current.scrollTop = readingScroll.current;
  }, [panelVisible]);

  /* Divider: pointer drag and keyboard (ArrowLeft/Right, Home/End) — WCAG 2.5.7 alternative. */
  function resizeTo(value: number) {
    const share = clampPanelShare(value);
    setPanelShare(share);
    storeShare(share);
  }
  function onDividerPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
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
          : event.key === "End" ? PANEL_MIN
            : event.key === "Enter" ? PANEL_DEFAULT : null;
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
  const selectedTitle = nodeTitle(activeAnchor ?? selected);
  const explorerClass = [
    styles.explorer,
    panelOpen && !compact ? styles.explorerWithPanel : "",
    compact ? styles.explorerCompact : "",
  ].join(" ");

  return (
    <div className={styles.explorerShell}>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      {compact && panelOpen && (
        <div className={styles.explorerSwitch} role="group" aria-label="Alternar entre mapa e conteúdo">
          <button type="button" aria-pressed={compactView === "map"} aria-label="Voltar ao mapa" onClick={backToMap}>Mapa</button>
          <button type="button" aria-pressed={compactView === "content"} onClick={() => setCompactView("content")}>Conteúdo</button>
        </div>
      )}
      <div ref={explorerRef} className={explorerClass} style={{ ["--panel-share" as string]: `${panelShare}%` }}>
        <section className={styles.mapPanel} aria-label="Mapa do conteúdo" hidden={!mapVisible}>
          <div ref={viewportRef} className={`${styles.mapViewport} ${dragging ? styles.mapDragging : ""}`}
            tabIndex={0} aria-label="Canvas do mapa; use as setas para mover, mais e menos para zoom e Home para enquadrar"
            onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan}
            onLostPointerCapture={endPan} onKeyDown={onMapKeyDown} onFocus={onMapFocus}>
            <div ref={mapRef} className={styles.mindMap}
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
            {root
              ? <button className={`${styles.mindRoot} ${displayedSelection === root.anchor ? styles.mindNodeSelected : ""}`} type="button" title={rootTitle}
                  data-anchor={root.anchor} aria-current={displayedSelection === root.anchor ? "true" : undefined} onClick={() => select(root)}>{rootTitle}</button>
              : <strong className={styles.mindRoot} title={rootTitle}>{rootTitle}</strong>}
            {branches.length > 0 && (
              <ul className={styles.mindChildren}>
                {branches.map((node, index) => (
                  <MapBranch key={node.anchor} node={node} depth={1} branch={index % 6} expanded={expanded} selected={displayedSelection}
                    active={activeNode ?? null} onToggle={toggle} onSelect={select} />
                ))}
              </ul>
            )}
            </div>
          </div>
          <div className={styles.floatingMapTools} role="group" aria-label="Controles do mapa">
            <IconButton label="Diminuir zoom" onClick={() => zoomAround(-1)}><ZoomOutIcon /></IconButton>
            <output aria-label="Zoom atual">{Math.round(view.z * 100)}%</output>
            <IconButton label="Aumentar zoom" onClick={() => zoomAround(1)}><ZoomInIcon /></IconButton>
            <span aria-hidden="true" className={styles.toolSeparator} />
            <IconButton label="Ajustar mapa" onClick={() => { manualView.current = false; fit(); }}><FitIcon /></IconButton>
            <IconButton label="Expandir tudo" onClick={() => setExpanded(collectParents(branches))}><ExpandAllIcon /></IconButton>
            <IconButton label="Recolher tudo" onClick={() => setExpanded(new Set())}><CollapseAllIcon /></IconButton>
          </div>
        </section>

        {panelOpen && !compact && (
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
            onDoubleClick={() => resizeTo(PANEL_DEFAULT)}
          />
        )}

        {panelOpen && active && (
          <section ref={panelRegionRef} tabIndex={-1} className={styles.readingPanel}
            aria-label={selectedTitle ?? rootTitle} hidden={!panelVisible} onKeyDown={onPanelKeyDown}>
            <div className={styles.readingToolbar}>
              <strong>{selectedTitle ?? rootTitle}</strong>
              <IconButton className={styles.readingClose} label="Fechar painel de leitura" onClick={closePanel}><CloseIcon /></IconButton>
            </div>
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
