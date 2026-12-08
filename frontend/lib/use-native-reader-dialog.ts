"use client";

import { useLayoutEffect, type RefObject } from "react";

/** Native reader viewers share a single focus lifecycle. The browser restores
 * the opener on close; a queued close event must never steal later user focus.
 * Synchronize the top layer before paint, including keyboard dismissal. */
export function useNativeReaderDialog(
  open: boolean,
  dialogRef: RefObject<HTMLDialogElement | null>,
  triggerRef: RefObject<HTMLButtonElement | null>,
  initialFocusRef: RefObject<HTMLButtonElement | null>,
) {
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // Safari pointer activation need not focus a button before opening.
      triggerRef.current?.focus({ preventScroll: true });
      dialog.showModal();
      initialFocusRef.current?.focus({ preventScroll: true });
    } else if (!open && dialog.open) {
      dialog.close();
      // Fallback only during synchronous dismissal, never in the later close event.
      if (document.activeElement === document.body || dialog.contains(document.activeElement)) {
        triggerRef.current?.focus({ preventScroll: true });
      }
    }
  }, [open, dialogRef, triggerRef, initialFocusRef]);
}
