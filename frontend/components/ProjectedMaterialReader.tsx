"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { SafeMarkdown } from "@/components/SafeMarkdown";
import { splitNotionAsides } from "@/lib/notion-callout";
import type { PublicPresentedMaterial, PresentedInteractiveDelivery } from "@/lib/material-presentation-api";
import styles from "./ProjectedMaterialReader.module.css";
import { materialHeading } from "@/lib/material-section-sync";
import { planHeadingAnchors } from "@/lib/content-anchors";
import type { AssetResolver } from "@/lib/content-media";
import { materialBodyRepeatsTitle } from "@/lib/material-title-dedupe";

/**
 * Public renderer: Markdown with contextual declarative simulators only. Raw HTML,
 * arbitrary form controls and navigable external links remain disallowed.
 * The Notion <aside> wrapper is structural, not executable HTML.
 */
export function SafePresentationBody({ body, format, outline, resolveAsset, interactive }:
  Pick<PublicPresentedMaterial, "body" | "format"> & {
    outline?: PublicPresentedMaterial["outline"];
    resolveAsset?: AssetResolver;
    interactive?: PresentedInteractiveDelivery;
  }) {
  const segments = useMemo(() => format === "PLAIN_TEXT" ? [] : splitNotionAsides(body), [body, format]);
  const plan = useMemo(
    () => planHeadingAnchors(segments.map((segment) => segment.content), outline),
    [segments, outline],
  );
  const documents = useMemo(() => new Map((interactive?.status === "AVAILABLE"
    ? interactive.placements : []).map(pin => [pin.slot, pin.documentJson])), [interactive]);
  if (format === "PLAIN_TEXT") return <pre className={styles.plain}>{body}</pre>;

  return <div className={styles.markdown}>
    {interactive?.status === "UNAVAILABLE" && <p role="status">{interactive.notice ?? "Recursos interativos indisponíveis."}</p>}
    {segments.map((segment, index) => {
      const content = <SafeMarkdown linkMode="disabled" headingIds={plan[index]} resolveAsset={resolveAsset} interactive={documents}>
        {segment.content}
      </SafeMarkdown>;
      return segment.kind === "aside"
        ? <aside key={index} className={styles.callout} aria-label="Destaque do material">{content}</aside>
        : <div key={index} className={styles.segment}>{content}</div>;
    })}
  </div>;
}

/** Block-level elements used as the reading reference while the layout reflows. */
const READING_BLOCKS = "h1,h2,h3,h4,h5,h6,p,li,pre,table,blockquote,aside,hr";

type ReadingPoint = { element: HTMLElement; offset: number };

/** First block crossing the top edge of the viewport and its distance to it. */
function captureReadingPoint(region: HTMLElement): ReadingPoint | null {
  if (region.scrollTop <= 1) return null;
  const top = region.getBoundingClientRect().top;
  for (const element of region.querySelectorAll<HTMLElement>(READING_BLOCKS)) {
    const rect = element.getBoundingClientRect();
    if (rect.bottom > top + 1) return { element, offset: rect.top - top };
  }
  return null;
}

export default function ProjectedMaterialReader({ material, anchor, stageVersion, fontScale = 1, resolveAsset }: {
  /** Projector media resolver for the current session code (ADR-0081). */
  resolveAsset?: AssetResolver;
  material: PublicPresentedMaterial;
  anchor: string | null;
  stageVersion: number;
  /** Local, per-device reading preference. Never sent to the server. */
  fontScale?: number;
}) {
  const bodyRef = useRef<HTMLElement>(null);
  const readingPoint = useRef<ReadingPoint | null>(null);
  // When the body already opens with the title, the body's heading wins: it
  // is part of the outline, so anchors and section sync stay index-aligned.
  const titleInBody = useMemo(
    () => materialBodyRepeatsTitle(material.title, material.body, material.format),
    [material.title, material.body, material.format]);

  useEffect(() => {
    const region = bodyRef.current;
    if (!region) return;
    readingPoint.current = null;
    if (!anchor) { region.scrollTop = 0; return; }
    const target = materialHeading(region, material.outline, anchor);
    if (!target) return;
    const regionRect = region.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    region.scrollTo({ top: region.scrollTop + targetRect.top - regionRect.top - 12, behavior: "instant" });
    readingPoint.current = captureReadingPoint(region);
  }, [material, anchor, stageVersion]);

  // Retractable bars, fullscreen, rotation and font size change the reader
  // geometry. Keep the same block at the same distance from the top instead of
  // preserving a pixel offset that would point to different text.
  useEffect(() => {
    const region = bodyRef.current;
    const content = region?.firstElementChild;
    if (!region) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { readingPoint.current = captureReadingPoint(region); });
    };
    const restore = () => {
      const point = readingPoint.current;
      if (!point || !point.element.isConnected) return;
      const delta = point.element.getBoundingClientRect().top - region.getBoundingClientRect().top - point.offset;
      if (Math.abs(delta) > 1) region.scrollTop += delta;
    };
    const observer = new ResizeObserver(restore);
    observer.observe(region);
    if (content) observer.observe(content);
    region.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      region.removeEventListener("scroll", onScroll);
    };
  }, [material]);

  return <article className={styles.reader} data-testid="projector-material-stage"
    data-title-source={titleInBody ? "body" : "header"}
    aria-label={`Material apresentado: ${material.title}`}
    style={{ "--material-scale": String(fontScale) } as CSSProperties}>
    {!titleInBody && <header className={styles.heading}>
      <h1>{material.title}</h1>
    </header>}
    {/* Provenance for assistive tech and support; not a headline for the room. */}
    <span className="sr-only" data-testid="projector-material-revision">
      Revisão {material.revision}
    </span>
    <section ref={bodyRef} className={styles.body} tabIndex={0}
      aria-label="Conteúdo publicado para o projetor">
      <SafePresentationBody key={material.publicationId} body={material.body} format={material.format} outline={material.outline} resolveAsset={resolveAsset} interactive={material.interactive} />
    </section>
  </article>;
}
