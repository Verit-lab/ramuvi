import { useEffect, useId, useRef, useState } from "react";
import { InterfaceSymbol } from "./InterfaceSymbol";
import styles from "./StatusFilter.module.css";

type Option<T extends string> = { value: T; label: string; count?: number };

/** Controlled single-choice filter; selection applies immediately. */
export function StatusFilter<T extends string>({ label, value, defaultValue, options, onChange, icon = "filter", groupLabel = "Situação", disabled = false }: {
  label: string;
  disabled?: boolean;
  icon?: "filter" | "sort";
  groupLabel?: string;
  value: T;
  defaultValue: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = options.find(option => option.value === value);
  const filtered = value !== defaultValue;

  useEffect(() => {
    if (!open || disabled) return;
    const popup = menu.current;
    const items = Array.from(popup?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);
    (items.find(item => item.getAttribute("aria-checked") === "true") ?? items[0])?.focus();
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || !items.length) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
        : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
      items[next]?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, disabled]);

  return (
    <div ref={root} className={styles.root} data-status-filter={icon}>
      <button ref={trigger} type="button" disabled={disabled} className={styles.trigger}
        data-filter-active={filtered} aria-label={label} aria-describedby={id + "-status"}
        aria-haspopup="menu" aria-expanded={open && !disabled} aria-controls={open && !disabled ? id : undefined}
        title={`${label}: ${selected?.label ?? ""}`}
        onClick={() => setOpen(current => !current)}
        onKeyDown={event => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setOpen(true);
          }
        }}>
        <InterfaceSymbol icon={icon} />
        {filtered && <span className={styles.indicator} aria-hidden="true" />}
      </button>
      <span id={id + "-status"} className={styles.hidden}>{groupLabel}: {selected?.label}{filtered ? " (personalizado)" : ""}</span>
      {open && !disabled && <div ref={menu} id={id} className={styles.menu} role="menu" aria-label={label}>
        <span className={styles.heading} aria-hidden="true">{groupLabel}</span>
        {options.map(option => <button key={option.value} type="button" role="menuitemradio"
          aria-checked={option.value === value} tabIndex={-1}
          onClick={() => {
            onChange(option.value);
            setOpen(false);
            trigger.current?.focus();
          }}>
          <span>{option.label} {option.count !== undefined && <small>({option.count})</small>}</span>
          {option.value === value && <InterfaceSymbol icon="check" size={16} />}
        </button>)}
      </div>}
    </div>
  );
}
