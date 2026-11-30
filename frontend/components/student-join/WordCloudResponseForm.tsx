"use client";

import { useState, type FormEvent } from "react";
import { reconcileWordCloudDrafts } from "@/lib/word-cloud-visual";
import styles from "./word-cloud.module.css";

type Props = {
  maxWords: number;
  submittedWords: string[];
  disabled: boolean;
  onSubmit: (words: string[]) => void;
};

/** Keyed by round: reconcile server acknowledgements without erasing unaccepted drafts. */
export default function WordCloudResponseForm({ maxWords, submittedWords, disabled, onSubmit }: Props) {
  const remaining = Math.max(0, maxWords - submittedWords.length);
  const [drafts, setDrafts] = useState<string[]>(() => Array.from({ length: remaining }, () => ""));
  const [confirmed, setConfirmed] = useState(submittedWords);
  if (confirmed.length !== submittedWords.length || confirmed.some((word, i) => word !== submittedWords[i])) {
    setConfirmed(submittedWords);
    setDrafts((current) => reconcileWordCloudDrafts(current, confirmed, submittedWords, maxWords));
  }
  const words = drafts.slice(0, remaining).map((word) => word.trim()).filter(Boolean);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!disabled && words.length) onSubmit(words);
  }

  return <>
    <p className={styles.hint}>Escreva uma palavra ou expressão em cada campo. Você pode enviar até {maxWords} respostas, de uma vez ou aos poucos. Respostas repetidas não ocupam uma nova vaga.</p>
    <form className={styles.form} onSubmit={submit}>
      {Array.from({ length: maxWords }, (_, index) => {
        const sent = index < submittedWords.length;
        const draftIndex = index - submittedWords.length;
        return <label className={styles.responseField} key={index}>
          <span>Resposta {index + 1}{sent ? " · registrada" : ""}</span>
          <input value={sent ? submittedWords[index] : drafts[draftIndex] ?? ""}
            readOnly={sent} disabled={!sent && disabled} maxLength={60}
            placeholder="Uma palavra ou expressão"
            onChange={(event) => {
              const value = event.target.value;
              setDrafts((current) => current.map((word, position) => position === draftIndex ? value : word));
            }} />
        </label>;
      })}
      {remaining > 0 && <button type="submit" disabled={disabled || !words.length}>Enviar respostas ({words.length})</button>}
    </form>
    {remaining === 0
      ? <div className={styles.done} role="status">Envio concluído. Aguarde o professor.</div>
      : <small className={styles.remaining} role="status">{submittedWords.length} de {maxWords} respostas registradas</small>}
  </>;
}
