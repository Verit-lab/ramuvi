"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import styles from "./DialogCloseButton.module.css";
import { InterfaceSymbol } from "./InterfaceSymbol";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-label"> & {
  label: string;
};

/** One accessible, consistently sized dismiss control for dialogs and drawers. */
const DialogCloseButton = forwardRef<HTMLButtonElement, Props>(function DialogCloseButton(
  { label, className, title, ...props }, ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      className={[styles.close, className].filter(Boolean).join(" ")}
      aria-label={label}
      title={title ?? label}
    >
      <InterfaceSymbol icon="close" size={20} />
    </button>
  );
});

export default DialogCloseButton;
