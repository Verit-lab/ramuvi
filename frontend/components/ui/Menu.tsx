"use client";

import {
  createContext,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import styles from "./ui.module.css";

type TriggerProps = {
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  "aria-controls"?: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
  onKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  ref: Ref<HTMLButtonElement>;
};

type MenuContextValue = {
  close: (returnFocus?: boolean) => void;
};

const MenuContext = createContext<MenuContextValue | null>(null);

function enabledMenuItems(root: HTMLElement | null): HTMLButtonElement[] {
  if (!root) return [];

  return Array.from(
    root.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)'
    )
  ).filter(item => item.getClientRects().length > 0 && !item.closest("[inert], [hidden]"));
}

export function Menu({
  trigger,
  children,
  align = "end",
}: {
  trigger: (props: TriggerProps) => ReactNode;
  children: ReactNode;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusOnOpen = useRef<"first" | "last">("first");

  function close(returnFocus = false) {
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }

  useEffect(() => {
    if (!open) return;
    const items = enabledMenuItems(rootRef.current);
    (focusOnOpen.current === "last" ? items.at(-1) : items[0])?.focus();

    const outside = (event: PointerEvent) => {
      if (
        rootRef.current
        && !rootRef.current.contains(event.target as Node)
      ) {
        close(false);
      }
    };

    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);

  const triggerProps: TriggerProps = {
    ref: triggerRef,
    "aria-haspopup": "menu",
    "aria-expanded": open,
    "aria-controls": open ? menuId : undefined,
    onClick: () => { focusOnOpen.current = "first"; setOpen((value) => !value); },
    onKeyDown: (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        focusOnOpen.current = "first";
        if (open) enabledMenuItems(rootRef.current)[0]?.focus();
        else setOpen(true);
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        focusOnOpen.current = "last";
        if (open) enabledMenuItems(rootRef.current).at(-1)?.focus();
        else setOpen(true);
      }
    },
  };

  return (
    <div className={styles.menuRoot} ref={rootRef}
      onBlur={event => { if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) close(false); }}
      onKeyDown={event => {
        if (!open || event.defaultPrevented || event.nativeEvent.isComposing) return;
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
        // Menu items are outside sequential Tab order. Resume from the trigger.
        if (event.key === "Tab") close(true);
      }}>
      {trigger(triggerProps)}

      {open && (
        <div
          className={styles.menuPopover}
          role="menu"
          id={menuId}
          style={align === "start" ? { right: "auto", left: 0 } : undefined}

        >
          <MenuContext.Provider value={{ close }}>
            {children}
          </MenuContext.Provider>
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  icon,
  children,
  description,
  danger = false,
  disabled = false,
  testId,
  onSelect,
}: {
  testId?: string;
  icon?: ReactNode;
  children: ReactNode;
  description?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  const context = useContext(MenuContext);

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }

    event.preventDefault();

    const menu = event.currentTarget.closest<HTMLElement>('[role="menu"]');
    const items = enabledMenuItems(menu);
    const current = items.indexOf(event.currentTarget);

    if (current < 0 || !items.length) return;

    if (event.key === "Home") {
      items[0]?.focus();
      return;
    }

    if (event.key === "End") {
      items.at(-1)?.focus();
      return;
    }

    const direction = event.key === "ArrowDown" ? 1 : -1;
    const next = (current + direction + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={disabled}
      data-testid={testId}
      className={[
        styles.menuItem,
        danger ? styles.menuItemDanger : "",
      ].filter(Boolean).join(" ")}
      onKeyDown={navigate}
      onClick={() => {
        // Restore focus before opening another dialog so it captures the stable trigger.
        context?.close(true);
        onSelect();
      }}
    >
      <span className={styles.menuItemIcon}>{icon ?? "·"}</span>
      <span className={styles.menuItemCopy}>
        <strong>{children}</strong>
        {description !== undefined && <small>{description}</small>}
      </span>
    </button>
  );
}

/** Visual group separator between menu items (skipped by arrow-key navigation). */
export function MenuSeparator() {
  return <div role="separator" className={styles.menuSeparator} />;
}
