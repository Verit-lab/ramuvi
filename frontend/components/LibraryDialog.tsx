"use client";

import { useId, useRef, type ReactNode } from "react";
import { DialogCloseButton } from "@/components/ui";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { useModalKeyboard } from "@/lib/use-modal-keyboard";
import styles from "./LibraryWorkspace.module.css";

/**
 * On-demand Library dialog (v0.13.2): the same modal pattern the Library already used for
 * "Adicionar a uma Jornada" (scroll lock, Escape, bounded Tab, focus restored to the opener),
 * now shared by reuse, "Uso em Jornadas" and "Detalhes e revisão".
 */
export default function LibraryDialog({ eyebrow, title, description, closeLabel, onClose, children, wide = false }: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useBodyScrollLock(true);
  useModalKeyboard(true, onClose, dialogRef, closeRef);
  return (
    <div className={styles.modalBackdrop} role="presentation">
      <section ref={dialogRef} tabIndex={-1} className={`${styles.modal} ${wide ? styles.modalWide : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className={styles.modalHeading}>
          <div>{eyebrow && <span>{eyebrow}</span>}<h3 id={titleId}>{title}</h3>{description && <p>{description}</p>}</div>
          <DialogCloseButton ref={closeRef} label={closeLabel} onClick={onClose} />
        </header>
        {children}
      </section>
    </div>
  );
}
