import type { ReactNode } from "react";

/**
 * Projector chrome icons. Same 24px stroke grammar as the rest of the design
 * system (DialogCloseButton, ArenaLiveChrome): decorative only, the buttons
 * carry the accessible names.
 */
function Icon({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18"
    fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>;
}

export const MinusIcon = () => <Icon><path d="M5 12h14" /></Icon>;
export const PlusIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;

export const QrIcon = () => <Icon>
  <rect x="3" y="3" width="7" height="7" rx="1" />
  <rect x="14" y="3" width="7" height="7" rx="1" />
  <rect x="3" y="14" width="7" height="7" rx="1" />
  <path d="M14 14h3v3M21 14v.01M14 21h.01M17.5 21H21v-3.5" />
</Icon>;

export const PinIcon = () => <Icon>
  <path d="M12 17v5" />
  <path d="M9 10.8V5h6v5.8l2.4 2.9a1 1 0 0 1-.8 1.6H7.4a1 1 0 0 1-.8-1.6z" />
  <path d="M8 2h8" />
</Icon>;

export const ExpandIcon = () => <Icon>
  <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
</Icon>;

export const CollapseIcon = () => <Icon>
  <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
</Icon>;

/** Shown while the projection is dark: switches to the light variant. */
export const SunIcon = () => <Icon>
  <circle cx="12" cy="12" r="4" />
  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
</Icon>;

/** Shown while the projection is light: switches back to dark. */
export const MoonIcon = () => <Icon>
  <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
</Icon>;
