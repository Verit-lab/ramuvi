"use client";

import { SegmentedMarkdown } from "@/components/SegmentedMarkdown";
import { useMemo } from "react";
import type { SnapshotInteractive } from "@/lib/student-library-api";
import type { AssetResolver } from "@/lib/content-media";
import { blockOutsideEditable } from "@/lib/copy-protection";
import { contentStudyExcerpt, isExcerptOfBody } from "@/lib/study-excerpt";
import { safeExternalUrl } from "@/lib/content-links";
import { formatLabel, type LibraryFormat } from "@/lib/student-library-api";
import styles from "@/components/study/study.module.css";
import libraryStyles from "./MyLibrary.module.css";

type Material = SnapshotInteractive & {
  title: string;
  summary: string | null;
  format: LibraryFormat;
  body: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  revision: number;
  copyProtected: boolean;
  externalReference: boolean;
};

/**
 * Renders a delivered snapshot (ADR-0076 D9). Markdown goes through SafeMarkdown (raw HTML and unsafe links are excluded;
 * managed images use the supplied resolver); plain text stays text; LINK is a reference whose
 * destination may change. Copy restriction is a UI deterrent, not DRM.
 */
export default function LibraryMaterialView({ material, resolveAsset, embedded = false }: { material: Material; resolveAsset?: AssetResolver; embedded?: boolean }) {
  const interactive=useMemo(()=>new Map((material.interactiveStatus === "AVAILABLE" ? material.interactive ?? [] : []).map(p=>[p.slot,p.documentJson])),[material.interactiveStatus,material.interactive]);
  const Heading = embedded ? "h2" : "h1";
  const external = safeExternalUrl(material.sourceUrl);
  const summary = isExcerptOfBody(material.summary, material.body) ? "" : contentStudyExcerpt(material.summary, material.title, 300);
  const protection = material.copyProtected ? {
    onCopy: blockOutsideEditable,
    onCut: blockOutsideEditable,
    onContextMenu: blockOutsideEditable,
    onDragStart: blockOutsideEditable,
  } : {};
  return <article className={`${styles.readerArticle} ${styles.librarySnapshot} ${libraryStyles.material} ${material.copyProtected ? styles.readerProtected : ""}`}
    data-copy-protected={material.copyProtected ? "true" : undefined} data-testid="library-material" {...protection}>
    <header className={styles.readerHeading}>
      <p className={styles.eyebrow}>{formatLabel(material.format)} · versão {material.revision}</p>
      <Heading>{material.title}</Heading>
      {summary && <p>{summary}</p>}
    </header>
    {material.copyProtected && <p className={styles.readerProtectedNote}>A cópia deste material foi desativada por quem o compartilhou.</p>}
    {material.interactiveStatus === "UNAVAILABLE" && <p role="status">{material.interactiveNotice ?? "Simuladores indisponíveis."}</p>}
    {material.body && material.format === "MARKDOWN" && <div className={styles.readerMarkdown}><SegmentedMarkdown focusCodeBlocks resolveAsset={resolveAsset} interactive={interactive} components={{
      table: ({ children }) => <div className={styles.readerTableFrame}>
        <p className={styles.readerTableHint} aria-hidden="true">Role lateralmente para consultar a tabela. Pelo teclado, use Tab e as setas.</p>
        <div className={styles.readerTableScroll} role="region" aria-label="Tabela do material com rolagem horizontal" tabIndex={0}><table>{children}</table></div>
      </div>,
    }}>{material.body}</SegmentedMarkdown></div>}
    {material.body && material.format !== "MARKDOWN" && <div className={styles.readerPlainText} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{material.body}</div>}
    {external && <div className={styles.readerSource}>
      <div><span>Referência externa</span><strong>{material.sourceLabel || new URL(external).hostname}</strong>
        <small>O conteúdo deste endereço pode mudar ou sair do ar; a Ramuvi guarda só a referência.</small></div>
      <a href={external} target="_blank" rel="noopener noreferrer">Abrir link</a>
    </div>}
  </article>;
}
