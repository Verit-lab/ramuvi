/**
 * Pure behaviour of the Design System tabs (WAI-ARIA APG "Tabs", automatic
 * activation): which tab a key moves to, and the ids that tie each tab to the
 * panel it controls. Kept out of the component so it is testable without a DOM.
 */

export type TabKeyItem = { id: string; disabled?: boolean };

const NAVIGATION_KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

export function isTabNavigationKey(key: string): boolean {
  return NAVIGATION_KEYS.has(key);
}

/**
 * Next enabled tab for a navigation key, wrapping at both ends and skipping
 * disabled tabs. Returns null for other keys or when the current tab is not
 * an enabled one (nothing sensible to move from).
 */
export function nextTabId(
  items: readonly TabKeyItem[],
  currentId: string,
  key: string,
): string | null {
  if (!isTabNavigationKey(key)) return null;
  const enabled = items.filter((item) => !item.disabled);
  const index = enabled.findIndex((item) => item.id === currentId);
  if (index < 0) return null;
  if (key === "Home") return enabled[0].id;
  if (key === "End") return enabled[enabled.length - 1].id;
  const step = key === "ArrowRight" ? 1 : -1;
  return enabled[(index + step + enabled.length) % enabled.length].id;
}

/**
 * Stable DOM ids for one Tabs instance. `base` comes from React `useId`, so two
 * instances on the same page never collide; the panel id is shared because a
 * single panel shows the content of whichever tab is selected.
 */
export function tabElementIds(base: string, itemId: string) {
  return { tabId: `${base}-tab-${itemId}`, panelId: `${base}-panel` };
}
