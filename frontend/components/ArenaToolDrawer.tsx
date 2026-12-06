"use client";

import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import styles from "./ArenaToolDrawer.module.css";
import { DialogCloseButton } from "@/components/ui";

type Props = {
  open: boolean;
  title: string;
  subtitle?: string;
  size?: "default" | "wide";
  hideScrollbar?: boolean;
  closeDisabled?: boolean;
  onClose: () => void;
  children: ReactNode;
};

export default function ArenaToolDrawer({ open, title, subtitle, size = "default", hideScrollbar = false, closeDisabled = false, onClose, children }: Props) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  // Parents recreate onClose on every render (the Arena re-renders each second
  // for the session clock); depending on it re-ran this effect and moved focus
  // back to the close button while the teacher was typing.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = () => { if (!closeDisabled) onClose(); };
  }, [onClose, closeDisabled]);

  useEffect(() => {
    if (!open) return;

    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = Array.from(
        drawerRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => !element.hasAttribute("hidden") && element.getAttribute("aria-hidden") !== "true");

      if (focusable.length === 0) {
        event.preventDefault();
        closeButtonRef.current?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      openerRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) onClose();
      }}
    >
      <aside
        ref={drawerRef}
        className={`${styles.drawer} ${size === "wide" ? styles.wide : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="arena-tool-title"
      >
        <header className={styles.header}>
          <div>
            <span className={styles.eyebrow}>FERRAMENTA DA ARENA</span>
            <h2 id="arena-tool-title">{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <DialogCloseButton ref={closeButtonRef} disabled={closeDisabled} onClick={onClose} label="Fechar ferramenta" />
        </header>
        <div
          className={`${styles.content} ${hideScrollbar ? styles.scrollbarHidden : ""}`}
          data-testid="arena-tool-drawer-content"
          role="region"
          aria-label={`Configurações e controles de ${title}`}
          tabIndex={0}
          onKeyDown={(event: ReactKeyboardEvent<HTMLDivElement>) => {
            // WebKit iOS may not scroll a nested, focused region on Home/End.
            // Preserve native editing shortcuts inside fields and interactive controls.
            if (event.target !== event.currentTarget) return;
            if (event.key === "Home" || event.key === "End") {
              event.preventDefault();
              const area = event.currentTarget;
              area.scrollTop = event.key === "Home" ? 0 : area.scrollHeight;
            }
          }}
        >{children}</div>
      </aside>
    </div>
  );
}
