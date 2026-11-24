"use client";

import {
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
} from "react";
import { nextTabId, tabElementIds } from "@/lib/tabs";
import styles from "./ui.module.css";

export type TabItem = {
  id: string;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
};

/**
 * Tabs with automatic activation (WAI-ARIA APG): arrows/Home/End move focus
 * and select. `children` is the content of the selected tab, rendered in the
 * single `tabpanel` that the selected tab controls (`aria-controls`) and that
 * is named by it (`aria-labelledby`). Ids come from `useId`, so several
 * instances can share a page.
 */
export default function Tabs({
  items,
  activeId,
  onChange,
  label,
  className = "",
  panelClassName = "",
  children,
}: {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  label: string;
  className?: string;
  panelClassName?: string;
  children: ReactNode;
}) {
  const base = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const { tabId: activeTabId, panelId } = tabElementIds(base, activeId);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, currentId: string) {
    const next = nextTabId(items, currentId, event.key);
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    if (next !== currentId) onChange(next);
  }

  return (
    <div className={[styles.tabsRoot, className].filter(Boolean).join(" ")}>
      <div className={styles.tabList} role="tablist" aria-label={label}>
        {items.map((item) => {
          const active = item.id === activeId;

          return (
            <button
              key={item.id}
              id={tabElementIds(base, item.id).tabId}
              ref={(node) => {
                refs.current[item.id] = node;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              // Only the selected tab's content is in the DOM, so only it controls the panel.
              aria-controls={active ? panelId : undefined}
              aria-disabled={item.disabled || undefined}
              tabIndex={active ? 0 : -1}
              disabled={item.disabled}
              className={[
                styles.tab,
                active ? styles.tabActive : "",
              ].filter(Boolean).join(" ")}
              onClick={() => onChange(item.id)}
              onKeyDown={(event) => moveFocus(event, item.id)}
            >
              <span className={styles.tabLabel}>{item.label}</span>
              {item.description !== undefined && (
                <span className={styles.tabDescription}>
                  {item.description}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={activeTabId}
        className={panelClassName || undefined}
      >
        {children}
      </div>
    </div>
  );
}
