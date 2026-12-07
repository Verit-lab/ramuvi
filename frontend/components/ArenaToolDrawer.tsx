"use client";

import { useLayoutEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import styles from "./ArenaToolDrawer.module.css";
import { DialogCloseButton } from "@/components/ui";
import { useModalKeyboard } from "@/lib/use-modal-keyboard";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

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
  // A command can reach the realtime channel before its HTTP response settles.
  // Remember Escape during that window instead of silently dropping the request
  // or unmounting the panel while its mutation is still in flight.
  const pendingClose = useRef(false);
  useLayoutEffect(() => {
    if (!open) pendingClose.current = false;
    else if (!closeDisabled && pendingClose.current) {
      pendingClose.current = false;
      onClose();
    }
  }, [open, closeDisabled, onClose]);
  function requestClose() {
    if (closeDisabled) pendingClose.current = true;
    else onClose();
  }
  useBodyScrollLock(open);
  useModalKeyboard(open, requestClose, drawerRef, closeButtonRef);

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
        tabIndex={-1}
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
