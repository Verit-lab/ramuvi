"use client";

import { useRef, useState, type ReactNode } from "react";
import { useNativeReaderDialog } from "@/lib/use-native-reader-dialog";
import studyStyles from "./study.module.css";

type TableStyles = Partial<Record<"readerTableFrame" | "readerTableActions" | "readerTableHint" | "readerTableScroll" | "readerTableDialog", string>>;

export default function ReaderTable({ children, classes }: { children?: ReactNode; classes?: TableStyles }) {
  const styles = { ...studyStyles, ...classes };
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  useNativeReaderDialog(expanded, dialog, trigger, closeButton);
  return <div className={styles.readerTableFrame}>
    <div className={styles.readerTableActions}>
      <span className={styles.readerTableHint}>Deslize se necessário.</span>
      <button type="button" ref={trigger} onClick={() => setExpanded(true)}>Ampliar tabela</button>
    </div>
    <div className={styles.readerTableScroll} role="region" aria-label="Tabela do material com rolagem horizontal" tabIndex={0}>
      <table>{children}</table>
    </div>
    <dialog ref={dialog} className={styles.readerTableDialog} aria-label="Tabela ampliada"
      onCancel={(event) => { event.preventDefault(); setExpanded(false); }}
      onClose={(event) => { if (!event.currentTarget.open) setExpanded(false); }}>
      <div className={styles.readerTableActions}><strong>Tabela ampliada</strong><button type="button" onClick={() => setExpanded(false)} ref={closeButton}>Fechar</button></div>
      {expanded && <div className={styles.readerTableScroll} role="region" aria-label="Tabela ampliada com rolagem" tabIndex={0}><table>{children}</table></div>}
    </dialog>
  </div>;
}
