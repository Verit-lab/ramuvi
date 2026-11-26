"use client";

import { useMemo, type ComponentProps } from "react";
import { SafeMarkdown } from "@/components/SafeMarkdown";
import { splitNotionAsides } from "@/lib/notion-callout";
import styles from "./SegmentedMarkdown.module.css";

/**
 * Whole-body reader with the same Notion callout segmentation as the Library and the projector
 * (v0.13.1, review P3-9). Without it, a CommonMark HTML block swallowed the text that follows
 * `<aside>` on the next line and `skipHtml` dropped it in Learn and offline. Raw HTML is still
 * never rendered: each segment goes through SafeMarkdown.
 */
export function SegmentedMarkdown({ children, ...props }: ComponentProps<typeof SafeMarkdown>) {
  const segments = useMemo(() => splitNotionAsides(children), [children]);
  return <>{segments.map((segment, index) => segment.kind === "aside"
    ? <aside key={index} className={styles.callout} aria-label="Destaque do conteúdo"><SafeMarkdown {...props}>{segment.content}</SafeMarkdown></aside>
    : <SafeMarkdown key={index} {...props}>{segment.content}</SafeMarkdown>)}</>;
}
