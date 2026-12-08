"use client";

import { useEffect, useRef } from "react";
import { IconButton } from "@/components/ui";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import styles from "./DrawSettingsDrawer.module.css";
import type { ParticipantSelectorMode } from "./selection.types";
import type { DrawPolicy } from "@/lib/draw-api";

type Props = {
  open: boolean;
  mode: ParticipantSelectorMode;
  busy: boolean;
  policy: DrawPolicy;
  policyLocked: boolean;
  onPolicyChange: (policy: DrawPolicy) => void;
  onClose: () => void;
  onPresentationChange: (mode: ParticipantSelectorMode) => void;
};

/** Two settings, no full-screen drawer. Inline on mobile, contextual panel on desktop. */
export default function DrawSettingsDrawer({ open, mode, busy, policy, policyLocked,
  onPolicyChange, onClose, onPresentationChange }: Props) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const triggers = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-controls="arena-draw-settings"]'));
    const restoreFocus = () => triggers().find(button => button.getClientRects().length > 0 && !button.disabled)?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && (panel.current?.contains(document.activeElement) || triggers().includes(document.activeElement as HTMLButtonElement))) {
        event.preventDefault(); close.current(); restoreFocus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (window.matchMedia("(max-width: 48rem)").matches || !(event.target instanceof Node)) return;
      if (panel.current?.contains(event.target) || triggers().some(trigger => trigger.contains(event.target as Node))) return;
      close.current();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    panel.current?.focus({ preventScroll: true });
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [open]);
  if (!open) return null;

  return (
    <section ref={panel} id="arena-draw-settings" tabIndex={-1} className={styles.panel}
      role="region" aria-label="Ajustes do sorteio" aria-busy={busy || undefined}>
      <div className={styles.heading}>
        <strong>Ajustes do sorteio</strong>
        <IconButton label="Fechar ajustes do sorteio" onClick={() => {
          onClose();
          Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-controls="arena-draw-settings"]')).find(b => b.getClientRects().length > 0)?.focus({ preventScroll: true });
        }}><InterfaceSymbol icon="close" size={18}/></IconButton>
      </div>
      <label className={styles.row}><span>Critério</span>
        <select className="select" value={policy} disabled={busy || policyLocked}
          aria-describedby={policyLocked ? "draw-policy-lock" : undefined}
          onChange={event => onPolicyChange(event.target.value as DrawPolicy)}>
          <option value="ROUND_ROBIN_SHUFFLED">Rodada completa</option>
          <option value="BALANCED_WEIGHTED">Balanceado</option>
        </select>
      </label>
      {policyLocked && <small id="draw-policy-lock">Resolva o sorteio atual para alterar o critério.</small>}
      <label className={styles.row}><span>Apresentação</span>
        <select className="select" value={mode} disabled={busy}
          onChange={event => onPresentationChange(event.target.value as ParticipantSelectorMode)}>
          <option value="grid-spotlight">Grid + Spotlight</option>
          <option value="wheel">Roleta</option>
        </select>
      </label>
      <details className={styles.help}>
        <summary>Entenda as regras</summary>
        <p>Rodada completa chama todos os presentes antes de repetir. Balanceado prioriza quem foi menos chamado e evita repetição imediata quando possível.</p>
        <p>Passar a vez conta como chamado; anular não conta. Seleção não é participação. A apresentação fica salva na sessão e não altera o critério.</p>
      </details>
    </section>
  );
}
