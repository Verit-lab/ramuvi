import type { ReactNode } from "react";

/**
 * Library material and Mind Map Explorer icons (v0.13.2). Same 24px stroke grammar as
 * ProjectorChromeIcons / DialogCloseButton: decorative only, buttons carry the names.
 */
function Icon({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18"
    fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>;
}

export const BackIcon = () => <Icon><path d="M15 18l-6-6 6-6" /></Icon>;
export const MoreIcon = () => <Icon><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></Icon>;
export const CloseIcon = () => <Icon><path d="M18 6 6 18M6 6l12 12" /></Icon>;
export const ZoomOutIcon = () => <Icon><path d="M5 12h14" /></Icon>;
export const ZoomInIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
export const FitIcon = () => <Icon>
  <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
  <rect x="8" y="8" width="8" height="8" rx="1" />
</Icon>;
export const ExpandAllIcon = () => <Icon><path d="M7 15l5 5 5-5M7 9l5-5 5 5" /></Icon>;
export const CollapseAllIcon = () => <Icon><path d="M7 20l5-5 5 5M7 4l5 5 5-5" /></Icon>;
export const EditIcon = () => <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></Icon>;
export const JourneyIcon = () => <Icon><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h6a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h6" /></Icon>;
export const AddToIcon = () => <Icon><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M12 8v8M8 12h8" /></Icon>;
export const UsageIcon = () => <Icon><path d="M4 6h16M4 12h10M4 18h7" /><path d="M17 15l2 2 3-4" /></Icon>;
export const InfoIcon = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Icon>;
export const ShareIcon = () => <Icon><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" /></Icon>;
export const DownloadIcon = () => <Icon><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></Icon>;
export const ArchiveIcon = () => <Icon><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" /></Icon>;
export const RestoreIcon = () => <Icon><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Icon>;
