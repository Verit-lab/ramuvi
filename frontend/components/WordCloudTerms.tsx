import type { WordCloudTerm } from "@/lib/word-cloud-api";
import { wordCloudFontSize } from "@/lib/word-cloud-visual";
import styles from "./WordCloudTerms.module.css";

/** One frequency visual for the teacher and projector; no silent term truncation. */
export default function WordCloudTerms({ terms, projector = false }: { terms: WordCloudTerm[]; projector?: boolean }) {
  const max = terms.reduce((largest, term) => Math.max(largest, term.count), 1);
  return <ul className={styles.cloud} aria-label="Termos e frequência">
    {terms.map((term) => (
      <li key={term.normalizedText} className={term.count > 1 && term.count === max ? styles.highlight : undefined}
        style={{ "--term-size": wordCloudFontSize(term.count, max, 16, projector ? 76 : 52) } as React.CSSProperties}>
        <span>{term.text}</span><small aria-label={`${term.count} ocorrência(s)`}>×{term.count}</small>
      </li>
    ))}
  </ul>;
}
