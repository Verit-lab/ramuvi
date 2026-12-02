"use client";

import DeclarativeInteractiveRenderer from "@/components/DeclarativeInteractiveRenderer";
import { SegmentedMarkdown } from "@/components/SegmentedMarkdown";
import { blockOutsideEditable } from "@/lib/copy-protection";
import { safeExternalUrl } from "@/lib/content-links";
import type { JourneyContentDetailView } from "@/lib/study-api";
import type { AssetResolver } from "@/lib/content-media";
import styles from "./study.module.css";

export default function JourneyContentReader({ content, resolveAsset }: {
  content: JourneyContentDetailView;
  /** Media resolver of the credential that read this chapter (ADR-0081). */
  resolveAsset?: AssetResolver;
}) {
  const unavailable = content.interactiveStatus === "UNAVAILABLE";
  const placements = unavailable ? [] : content.interactive ?? [];
  // When unavailable, an empty map makes every marker render as "indisponível", never as raw code.
  const interactive = placements.length || unavailable
    ? new Map(placements.map(item => [item.slot, item.documentJson])) : undefined;
  const externalUrl = safeExternalUrl(content.sourceUrl);
  const isPlainText = content.format === "TEXT" || content.format === "PLAIN_TEXT";
  const protection = content.copyProtected ? {
    onCopy: blockOutsideEditable,
    onCut: blockOutsideEditable,
    onContextMenu: blockOutsideEditable,
    onDragStart: blockOutsideEditable,
  } : {};
  return <article className={`${styles.readerArticle} ${content.copyProtected ? styles.readerProtected : ""}`}
    data-copy-protected={content.copyProtected ? "true" : undefined} {...protection}>
    {content.copyProtected && <p className={styles.readerProtectedNote}>O professor desativou a cópia deste conteúdo.</p>}
    {unavailable && <p id="interactive-unavailable-notice" role="status" className={styles.readerProtectedNote}>
      {content.interactiveNotice || "Os recursos interativos desta etapa estão indisponíveis."} A conclusão desta etapa não pode ser registrada agora.
    </p>}
    {content.body ? (isPlainText
      ? <div className={styles.readerPlainText}>{content.body}</div>
      : <div className={styles.readerMarkdown}><SegmentedMarkdown focusCodeBlocks interactive={interactive} components={{
        table: ({ children }) => <div className={styles.readerTableFrame}>
          <p className={styles.readerTableHint} aria-hidden="true">Role lateralmente para consultar a tabela. Pelo teclado, use Tab e as setas.</p>
          <div className={styles.readerTableScroll} role="region" aria-label="Tabela do material com rolagem horizontal" tabIndex={0}>
            <table>{children}</table>
          </div>
        </div>,
      }} resolveAsset={resolveAsset}>{content.body}</SegmentedMarkdown></div>)
      : placements.length ? placements.map(item => <DeclarativeInteractiveRenderer key={item.slot} instanceKey={content.id + ":" + item.slot + ":" + item.revision} documentJson={item.documentJson}/>)
      : <div className={styles.readerEmpty}>Este conteúdo não possui texto incorporado.</div>}

    {externalUrl && <aside className={styles.readerSource}>
      <div><span>Material complementar</span><strong>{content.sourceLabel || "Abrir recurso externo"}</strong></div>
      <a href={externalUrl} target="_blank" rel="noopener noreferrer">Abrir em nova aba ↗</a>
    </aside>}
  </article>;
}
