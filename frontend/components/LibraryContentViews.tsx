"use client";

import { useMemo } from "react";
import { SafeMarkdown } from "@/components/SafeMarkdown";
import ReaderTable from "@/components/study/ReaderTable";
import type { ContentOutlineNode } from "@/lib/learning-resource-api";
import { splitNotionAsides } from "@/lib/notion-callout";
import { planHeadingAnchors } from "@/lib/content-anchors";
import type { AssetResolver } from "@/lib/content-media";
import styles from "./LibraryWorkspace.module.css";

type Navigate = (anchor: string) => void;

/**
 * Library/Arena reader. Heading ids are the backend's canonical anchors (ADR-0080);
 * without an outline (e.g. an unsaved draft preview) headings simply have no id.
 */
export function AnchoredMarkdown({ children, outline, resolveAsset, interactive, expandTables = false }: {
  children: string;
  outline?: ContentOutlineNode[] | null;
  resolveAsset?: AssetResolver;
  interactive?: ReadonlyMap<string,string>;
  expandTables?: boolean;
}) {
  const segments = useMemo(() => splitNotionAsides(children), [children]);
  const plan = useMemo(
    () => planHeadingAnchors(segments.map((segment) => segment.content), outline),
    [segments, outline],
  );
  return (
    <div className={styles.markdown}>
      {segments.map((segment, index) => {
        const formatted = (
          <SafeMarkdown headingIds={plan[index]} resolveAsset={resolveAsset} interactive={interactive}
            focusCodeBlocks components={{
              table: ({ children }) => expandTables
                ? <ReaderTable classes={{readerTableFrame:styles.tableFrame,readerTableActions:styles.tableActions,readerTableHint:styles.tableHint,readerTableScroll:styles.tableScroll,readerTableDialog:styles.tableDialog}}>{children}</ReaderTable>
                : <div className={styles.tableScroll} role="region"
                aria-label="Tabela do material com rolagem horizontal" tabIndex={0}><table>{children}</table></div>,
            }}>
            {segment.content}
          </SafeMarkdown>
        );
        return segment.kind === "aside"
          ? <aside className={styles.notionCallout} aria-label="Destaque do conteúdo" key={index}>{formatted}</aside>
          : <div key={index} className={styles.markdownSection}>{formatted}</div>;
      })}
    </div>
  );
}

function defaultNavigate(anchor: string) {
  const target = document.getElementById(anchor);
  if (!target) return;
  target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  if (target instanceof HTMLElement) {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
}

function OutlineBranch({ nodes, depth = 0, onNavigate }: {
  nodes: ContentOutlineNode[];
  depth?: number;
  onNavigate: Navigate;
}) {
  return (
    <ul className={styles.outlineList} data-depth={depth}>
      {nodes.map((node) => (
        <li key={node.anchor}>
          <button type="button" className={styles.outlineNode} onClick={() => onNavigate(node.anchor)}>
            <span>H{node.level}</span><strong>{node.title}</strong>
          </button>
          {node.children.length > 0 && <OutlineBranch nodes={node.children} depth={depth + 1} onNavigate={onNavigate} />}
        </li>
      ))}
    </ul>
  );
}

export function ContentOutlineView({ outline, onNavigate = defaultNavigate }: {
  outline: ContentOutlineNode[];
  onNavigate?: Navigate;
}) {
  if (!outline.length) return (
    <div className={styles.projectionEmpty}>
      <strong>Estrutura não detectada</strong>
      <p>Adicione headings ao Markdown para gerar navegação estrutural e o Mapa do conteúdo.</p>
    </div>
  );
  return (
    <section className={styles.outlinePanel} aria-label="Estrutura do conteúdo">
      <div className={styles.projectionIntro}>
        <strong>Estrutura do conteúdo</strong>
        <span>Hierarquia de títulos do material. Selecione um tópico para ir até ele na leitura.</span>
      </div>
      <OutlineBranch nodes={outline} onNavigate={onNavigate} />
    </section>
  );
}
