"use client";

import { useCallback, useMemo } from "react";
import { ContentImage } from "@/components/ContentImage";
import { prepareMermaid } from "@/lib/mermaid-source";
import { currentDiagramTheme, renderMermaid } from "@/components/mermaid-render";
import styles from "./ContentImage.module.css";

/** Readable fallback: source is available when the presentation policy permits it. */
function DiagramFallback({ reason, source, showSource }: { reason: string; source: string; showSource: boolean }) {
  return (
    <span className={styles.diagramFallback} role="note">
      <span>Não foi possível exibir o diagrama. {reason}</span>
      {showSource && <pre><code>{source}</code></pre>}
    </span>
  );
}

/**
 * A ```mermaid block (v0.13.0 I6): rendered locally on demand and shown as an image with
 * zoom, an accessible description and optional source. Never a section of the outline.
 */
export function MermaidFigure({ source, showSource = true }: { source: string; showSource?: boolean }) {
  const prepared = useMemo(() => prepareMermaid(source), [source]);
  const theme = useMemo(() => currentDiagramTheme(), []);
  const resolve = useCallback(
    () => prepared.ok ? renderMermaid(prepared.source, theme) : Promise.reject(new Error(prepared.reason)),
    [prepared, theme],
  );
  if (!prepared.ok) return <DiagramFallback reason={prepared.reason} source={source} showSource={showSource} />;
  return (
    <span className={styles.diagram} data-diagram-kind={prepared.kind}>
      <ContentImage assetId={`diagram:${theme}:${prepared.source.length}`} alt={prepared.alt} resolve={resolve} zoomHint="Ampliar diagrama"
        fallback={<DiagramFallback reason="Verifique a sintaxe do diagrama." source={source} showSource={showSource} />} />
      {showSource && <details className={styles.diagramSource}>
        <summary>Código do diagrama</summary>
        <pre><code>{source}</code></pre>
      </details>}
    </span>
  );
}
