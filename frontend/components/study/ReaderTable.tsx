"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import studyStyles from "./study.module.css";

type TableStyles = Partial<Record<"readerTableFrame" | "readerTableActions" | "readerTableHint" | "readerTableScroll" | "readerTableDialog", string>>;

export default function ReaderTable({ children, classes }: { children?: ReactNode; classes?: TableStyles }) {
  const styles = { ...studyStyles, ...classes };
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (expanded && !element.open) element.showModal();
    if (!expanded && element.open) element.close();
  }, [expanded]);
  return <div className={styles.readerTableFrame}>
    <div className={styles.readerTableActions}>
      <span className={styles.readerTableHint}>Deslize se necessário.</span>
      <button type="button" ref={trigger} onClick={() => setExpanded(true)}>Ampliar tabela</button>
    </div>
    <div className={styles.readerTableScroll} role="region" aria-label="Tabela do material com rolagem horizontal" tabIndex={0}>
      <table>{children}</table>
    </div>
    <dialog ref={dialog} className={styles.readerTableDialog} aria-label="Tabela ampliada"
      onClose={() => { setExpanded(false); trigger.current?.focus(); }}>
      <div className={styles.readerTableActions}><strong>Tabela ampliada</strong><button type="button" onClick={() => setExpanded(false)} autoFocus>Fechar</button></div>
      {expanded && <div className={styles.readerTableScroll} role="region" aria-label="Tabela ampliada com rolagem" tabIndex={0}><table>{children}</table></div>}
    </dialog>
  </div>;
}
