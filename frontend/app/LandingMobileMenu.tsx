"use client";

import Link from "next/link";
import { useRef } from "react";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { ENTRY_ROUTES } from "@/lib/brand";
import styles from "./landing.module.css";

/** Native disclosure, not an application menu or modal. */
export default function LandingMobileMenu() {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  function close(restoreFocus = false) {
    if (disclosure.current) disclosure.current.open = false;
    if (restoreFocus) trigger.current?.focus();
  }
  return (
    <details ref={disclosure} className={styles.mobileMenu} onKeyDown={event => {
      if (event.key === "Escape" && disclosure.current?.open) {
        event.preventDefault();
        close(true);
      }
    }}>
      <summary ref={trigger} className={styles.menuTrigger} aria-label="Menu de navegação">
        <InterfaceSymbol icon="menu" size={24} className={styles.menuClosedIcon} />
        <InterfaceSymbol icon="close" size={24} className={styles.menuOpenIcon} />
      </summary>
      <nav className={styles.mobileLinks} aria-label="Navegação principal" onClick={event => {
        if ((event.target as HTMLElement).closest("a")) close();
      }}>
        <a href="#como-funciona">Como funciona</a>
        <Link href={ENTRY_ROUTES.learn}>Sou aluno</Link>
        <Link href={ENTRY_ROUTES.teach}>Sou professor</Link>
        <a href="#code-title">Participar com código</a>
        <a href="#perguntas">Perguntas</a>
      </nav>
    </details>
  );
}
