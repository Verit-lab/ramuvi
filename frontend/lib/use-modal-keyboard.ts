"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'button,a[href],input,select,textarea,summary,[contenteditable="true"],[tabindex]';
type Layer = { dialog: HTMLElement; priority: number };
const layers: Layer[] = [];
const ownedInert = new Set<Element>();

function topLayer() {
  return layers.reduce<Layer | undefined>((top, layer) =>
    !top || layer.priority >= top.priority ? layer : top, undefined);
}

/** Only remove inert attributes this manager owns; preserve independent locks. */
function reconcileBackground() {
  for (const element of ownedInert) element.removeAttribute("inert");
  ownedInert.clear();
  const top = topLayer();
  if (!top) return;
  for (let node: HTMLElement | null = top.dialog; node && node !== document.body; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement?.children ?? [])) {
      if (sibling === node || sibling.hasAttribute("inert") || sibling.hasAttribute("data-modal-announcement")) continue;
      sibling.setAttribute("inert", "");
      ownedInert.add(sibling);
    }
  }
}

function usable(element: HTMLElement | null | undefined): element is HTMLElement {
  return !!element && element.isConnected && element.getClientRects().length > 0
    && !element.matches(":disabled") && !element.closest('[inert], [hidden], [aria-hidden="true"]');
}

function focusableItems(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter(element => usable(element) && element.tabIndex >= 0)
    .filter(element => {
      if (!(element instanceof HTMLInputElement) || element.type !== "radio" || !element.name) return true;
      const group = [...dialog.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
        .filter(item => item.name === element.name && item.form === element.form && usable(item) && item.tabIndex >= 0);
      return element === (group.find(item => item.checked) ?? group[0]);
    });
}

/**
 * Shared application-modal keyboard behavior. Native dialogs and specialized
 * runner/navigation sheets retain their own contracts. Priority is reserved for
 * mandatory reauthentication. No Escape can dismiss that screen.
 */
export function useModalKeyboard(
  open: boolean,
  onClose: () => void,
  dialogRef: RefObject<HTMLElement | null>,
  initialFocusRef?: RefObject<HTMLElement | null>,
  priority = 0,
) {
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const layer = { dialog, priority };
    layers.push(layer);
    reconcileBackground();
    const isTop = () => topLayer() === layer && !document.querySelector("dialog[open]");
    const focusInitial = () => {
      const initial = initialFocusRef?.current;
      (usable(initial) ? initial : focusableItems(dialog)[0] ?? dialog).focus({ preventScroll: true });
    };
    if (isTop()) focusInitial();

    const recoverFocus = () => {
      if (!isTop()) return;
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !dialog.contains(focused) || !usable(focused)) {
        dialog.focus({ preventScroll: true });
      }
    };
    const onFocusIn = () => recoverFocus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTop() || event.defaultPrevented || event.isComposing) return;
      if (event.key === "Escape") {
        // A nested menu consumes its own Escape before the modal does.
        if (event.target instanceof Element && event.target.closest('[role="menu"]')) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = focusableItems(dialog);
      const focused = document.activeElement;
      const index = focused instanceof HTMLElement ? focusable.indexOf(focused) : -1;
      if (!focusable.length || index < 0 || (event.shiftKey ? index === 0 : index === focusable.length - 1)) {
        event.preventDefault();
        const target = event.shiftKey ? focusable.at(-1) : focusable[0];
        (target ?? dialog).focus({ preventScroll: true });
      }
    };
    const observer = new MutationObserver(recoverFocus);
    observer.observe(dialog, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "hidden", "aria-hidden", "inert"] });
    // New siblings (e.g. notifications mounted after opening) also leave the tab order.
    const backgroundObserver = new MutationObserver(() => { if (isTop()) reconcileBackground(); });
    for (let node = dialog.parentElement; node; node = node.parentElement) {
      backgroundObserver.observe(node, { childList: true });
      if (node === document.body) break;
    }
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      observer.disconnect();
      backgroundObserver.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
      const wasTop = topLayer() === layer;
      const index = layers.indexOf(layer);
      if (index >= 0) layers.splice(index, 1);
      reconcileBackground();
      if (!wasTop) return;
      const next = topLayer();
      if (usable(opener) && (!next || next.dialog.contains(opener))) opener.focus({ preventScroll: true });
      else if (next) next.dialog.focus({ preventScroll: true });
    };
  }, [open, dialogRef, initialFocusRef, priority]);
}
