import { validWordCloudResponseCount } from "@/lib/word-cloud-limits";
import styles from "./WordCloudResponsePreview.module.css";

/** Noninteractive, exact preview of the configured slots in either authoring flow. */
export default function WordCloudResponsePreview({ count }: { count: number }) {
  if (!validWordCloudResponseCount(count)) return null;
  return <div className={styles.preview} role="group" aria-label="Prévia das respostas do aluno">
    <div className={styles.heading}>
      <strong>Como o aluno responderá</strong>
      <span>{count} {count === 1 ? "campo" : "campos"}</span>
    </div>
    <div className={styles.slots}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.slot}>
          <span>Resposta {index + 1}</span>
          <span>Uma palavra ou expressão</span>
        </div>
      ))}
    </div>
    <small>Respostas repetidas não ocupam uma nova vaga. Variações ortográficas conhecidas são agrupadas.</small>
  </div>;
}
