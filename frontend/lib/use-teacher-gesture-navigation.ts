"use client";

import { useEffect } from "react";
import { gestureDirection } from "./teacher-gesture-history";

type Direction = -1 | 1;
const SURFACE = "[data-teach-gesture-surface]";
const BLOCKED = '[role="dialog"][aria-modal="true"], dialog[open], [role="menu"]';
function blocked() {
  return Array.from(document.querySelectorAll<HTMLElement>(BLOCKED)).some(node => node.getClientRects().length > 0);
}
function installedPhone() {
  return (window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true) &&
    window.matchMedia("(max-width: 40rem)").matches;
}

/** Complement native browser/OS gestures; never register an edge recognizer.
 * Only explicitly marked, draft-free surfaces participate; vertical scroll and zoom remain native.
 */
export function useTeacherGestureNavigation(canTravel: (direction: Direction) => boolean, travel: (direction: Direction) => void) {
  useEffect(() => {
    let drag: { id: number; x: number; y: number; surface: HTMLElement; horizontal: boolean } | null = null;
    let suppress: { surface: HTMLElement; until: number } | null = null;
    const root = document.documentElement;
    const media = window.matchMedia("(display-mode: standalone)");
    const narrow = window.matchMedia("(max-width: 40rem)");
    function reset() {
      if (drag) {
        drag.surface.style.removeProperty("--teach-gesture-offset");
        drag.surface.removeAttribute("data-teach-gesture-dragging");
      }
      drag = null;
    }
    function sync() {
      reset();
      if (installedPhone()) root.dataset.teachGestures = "true";
      else delete root.dataset.teachGestures;
    }
    function down(event: PointerEvent) {
      if (event.pointerType !== "touch") return;
      if (!event.isPrimary || drag) { reset(); return; }
      suppress = null;
      if (!installedPhone() || blocked() || event.clientX < 24 || event.clientX > innerWidth - 24) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const surface = target.closest<HTMLElement>(SURFACE);
      if (!surface || surface.closest("[inert]")) return;
      const control = target.closest('button,a,input,textarea,select,[contenteditable],[role="button"],[role="slider"],[role="tab"],iframe');
      if (control && control !== surface) return;
      if (!canTravel(-1) && !canTravel(1)) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, surface, horizontal: false };
    }
    function move(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.surface.isConnected || !drag.surface.matches(SURFACE) || blocked() || !installedPhone()) { reset(); return; }
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.horizontal) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { reset(); return; }
        if (Math.abs(dx) < 14 || Math.abs(dx) < 1.6 * Math.abs(dy)) return;
        drag.horizontal = true;
      }
      // Suppress the synthetic click even when a horizontal gesture is cancelled.
      suppress = { surface: drag.surface, until: performance.now() + 500 };
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        drag.surface.dataset.teachGestureDragging = "true";
        const allowed = canTravel(dx > 0 ? -1 : 1);
        drag.surface.style.setProperty("--teach-gesture-offset", `${allowed ? Math.max(-12, Math.min(12, dx * .22)) : 0}px`);
      }
    }
    function up(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      const direction = gestureDirection(event.clientX - drag.x, event.clientY - drag.y);
      const valid = drag.surface.isConnected && drag.surface.matches(SURFACE) && installedPhone() && !blocked() && drag.horizontal;
      if (drag.horizontal) suppress = { surface: drag.surface, until: performance.now() + 500 };
      reset();
      if (valid && direction && canTravel(direction)) travel(direction);
    }
    function cancel() { reset(); }
    function click(event: MouseEvent) {
      if (event.detail !== 0 && suppress && performance.now() <= suppress.until && event.target instanceof Node && suppress.surface.contains(event.target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        suppress = null;
      }
    }
    sync();
    media.addEventListener("change", sync);
    narrow.addEventListener("change", sync);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("popstate", cancel);
    window.addEventListener("click", click, true);
    return () => {
      reset(); delete root.dataset.teachGestures;
      media.removeEventListener("change", sync); narrow.removeEventListener("change", sync);
      window.removeEventListener("pointerdown", down, true); window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("blur", cancel); window.removeEventListener("popstate", cancel);
      window.removeEventListener("click", click, true);
    };
  }, [canTravel, travel]);
}
