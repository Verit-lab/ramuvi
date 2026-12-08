"use client";

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";

/**
 * Keyboard-reachable controls of the activity runner. Unlike the generic dialog hook, the
 * runner's accessibility menu is a native <summary>, which must stay inside the Tab cycle.
 */
export const RUNNER_FOCUSABLE = [
  "summary",
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** True when at least one on-screen draft differs from the answers the server confirmed. */
export function hasUnconfirmedDrafts(
  drafts: Readonly<Record<string, string>>,
  server: Readonly<Record<string, string>>,
): boolean {
  return Object.keys(drafts).some((key) => (drafts[key] ?? "") !== (server[key] ?? ""));
}

export type RunnerKeyEvent = {
  key: string;
  shiftKey: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented: boolean;
};

export type RunnerKeyContext = {
  /** The runner's own accessibility <details> menu handles its Escape first. */
  menuOpen: boolean;
  /** Visible keyboard-reachable controls inside the runner. */
  count: number;
  /** Position of the focused control in that list, or -1. */
  index: number;
  /** Whether focus is anywhere inside the runner (including the container itself). */
  focusInside: boolean;
};

/**
 * Pure keyboard policy of the modal runner:
 * - "close": request the shared exit contract (never a direct dismissal);
 * - "first"/"last": move focus to keep it inside the runner;
 * - "contain": nothing focusable, keep focus on the runner container;
 * - null: let the browser handle the key.
 */
export function runnerKeyAction(event: RunnerKeyEvent, context: RunnerKeyContext): "close" | "first" | "last" | "contain" | null {
  if (event.defaultPrevented || event.isComposing) return null;
  if (event.key === "Escape") {
    if (event.repeat || context.menuOpen) return null;
    return "close";
  }
  if (event.key !== "Tab") return null;
  if (context.count === 0) return "contain";
  if (!context.focusInside || context.index < 0) return event.shiftKey ? "last" : "first";
  if (event.shiftKey && context.index === 0) return "last";
  if (!event.shiftKey && context.index === context.count - 1) return "first";
  return null;
}

function usable(element: HTMLElement | null | undefined): element is HTMLElement {
  return !!element && element.isConnected && !element.matches(":disabled") && !element.closest("[inert]");
}

/**
 * Modal behavior for the full-screen activity runner: initial focus on the runner, background
 * made inert, Tab containment, Escape routed to `onEscape` (the same exit contract as the close
 * button), focus recovery when a busy state disabled the focused control, and focus restoration
 * to the control that opened the runner.
 */
export function useActivityRunnerModal({ active, busy, dialogRef, menuRef, returnFocusRef, onEscape }: {
  active: boolean;
  busy: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  menuRef: RefObject<HTMLDetailsElement | null>;
  returnFocusRef: RefObject<HTMLElement | null>;
  onEscape: () => void;
}) {
  const requestClose = useEffectEvent(onEscape);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = returnFocusRef.current;

    // Everything outside the runner leaves the tab order and the accessibility tree.
    // Nodes that were already inert are left untouched and are not released on close.
    const inerted: Element[] = [];
    for (let node: HTMLElement | null = dialog; node && node !== document.body; node = node.parentElement) {
      const parent: HTMLElement | null = node.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === node || sibling.hasAttribute("inert")) continue;
        sibling.setAttribute("inert", "");
        inerted.push(sibling);
      }
    }

    lastFocusedRef.current = null;
    if (!dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });

    const focusables = () => Array.from(dialog.querySelectorAll<HTMLElement>(RUNNER_FOCUSABLE))
      .filter((element) => element.tabIndex >= 0 && !element.matches(":disabled")
        && element.getClientRects().length > 0 && !element.closest('[inert], [aria-hidden="true"]'));

    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target !== dialog) lastFocusedRef.current = event.target;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const list = focusables();
      const focused = document.activeElement;
      const action = runnerKeyAction(event, {
        menuOpen: !!menuRef.current?.open,
        count: list.length,
        index: focused instanceof HTMLElement ? list.indexOf(focused) : -1,
        focusInside: dialog.contains(focused),
      });
      if (!action) return;
      event.preventDefault();
      if (action === "close") requestClose();
      else if (action === "contain") dialog.focus({ preventScroll: true });
      else (action === "first" ? list[0] : list[list.length - 1]).focus();
    };

    dialog.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      dialog.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
      for (const node of inerted) node.removeAttribute("inert");
      const focused = document.activeElement;
      const lost = !focused || focused === document.body || !focused.isConnected || dialog.contains(focused);
      if (lost && usable(opener)) opener.focus({ preventScroll: true });
    };
  }, [active, dialogRef, menuRef, returnFocusRef]);

  // Saving disables the focused control; once idle, put focus back where the student was.
  useEffect(() => {
    if (!active || busy) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused.isConnected && dialog.contains(focused)) return;
    const last = lastFocusedRef.current;
    (usable(last) && dialog.contains(last) ? last : dialog).focus({ preventScroll: true });
  }, [active, busy, dialogRef]);
}
