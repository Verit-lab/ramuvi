"use client";

import { useState } from "react";
import { TEAM_COLORS, TEAM_SHAPES, type SessionTeam, type TeamIdentityInput } from "@/lib/session-teams-api";
import styles from "./TeamIdentityEditor.module.css";

const COLORS = { petroleo: "Petróleo", ouro: "Ouro", coral: "Coral", violeta: "Violeta", ceu: "Céu", oliva: "Oliva" };
const SHAPES = { circulo: "Círculo", quadrado: "Quadrado", triangulo: "Triângulo", losango: "Losango", hexagono: "Hexágono", estrela: "Estrela" };

export function TeamMark({ colorKey, shapeKey }: Pick<SessionTeam, "colorKey" | "shapeKey">) {
  return <svg className={styles.mark} data-color={colorKey} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
    {shapeKey === "circulo" && <circle cx="12" cy="12" r="8"/>}
    {shapeKey === "quadrado" && <rect x="4" y="4" width="16" height="16" rx="2"/>}
    {shapeKey === "triangulo" && <path d="M12 3 22 20H2Z"/>}
    {shapeKey === "losango" && <path d="m12 2 10 10-10 10L2 12Z"/>}
    {shapeKey === "hexagono" && <path d="M7 3h10l5 9-5 9H7l-5-9Z"/>}
    {shapeKey === "estrela" && <path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>}
  </svg>;
}

export default function TeamIdentityEditor({ team, disabled, onSave }: {
  team: SessionTeam; disabled: boolean; onSave: (id: string, input: TeamIdentityInput) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<TeamIdentityInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function save() {
    if (!draft || busy || disabled) return;
    setBusy(true); setError(false);
    try { if (await onSave(team.id, { ...draft, name: draft.name.trim() })) setDraft(null); else setError(true); }
    finally { setBusy(false); }
  }
  return <div className={styles.identity}>
    <div className={styles.heading}>
      <TeamMark {...team}/>
      <div className={styles.title}><strong>{team.name}</strong><small>{team.studentIds.length} participante(s) · {COLORS[team.colorKey]} · {SHAPES[team.shapeKey]}</small></div>
      {!draft && <button type="button" className="button ghost" disabled={disabled} aria-label={`Editar identidade de ${team.name}`} onClick={() => {setError(false);setDraft({name:team.name,colorKey:team.colorKey,shapeKey:team.shapeKey});}}>Editar</button>}
    </div>
    {draft && <div className={styles.form}>
      <label>Nome<input className="input" maxLength={40} value={draft.name} disabled={busy || disabled} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
      <label>Cor<select className="select" value={draft.colorKey} disabled={busy || disabled} onChange={e=>setDraft({...draft,colorKey:e.target.value as TeamIdentityInput["colorKey"]})}>{TEAM_COLORS.map(c=><option key={c} value={c}>{COLORS[c]}</option>)}</select></label>
      <label>Forma<select className="select" value={draft.shapeKey} disabled={busy || disabled} onChange={e=>setDraft({...draft,shapeKey:e.target.value as TeamIdentityInput["shapeKey"]})}>{TEAM_SHAPES.map(s=><option key={s} value={s}>{SHAPES[s]}</option>)}</select></label>
      <div className={styles.heading}><TeamMark {...draft}/><span>{draft.name || "Prévia"}</span></div>
      {error && <p role="alert">Identidade não salva. Revise os dados ou tente novamente.</p>}
      <div className={styles.actions}><button className="button ghost" type="button" disabled={busy} onClick={()=>setDraft(null)}>Cancelar</button><button className="button primary" type="button" disabled={busy || disabled || !draft.name.trim()} onClick={()=>void save()}>{busy?"Salvando…":"Salvar identidade"}</button></div>
    </div>}
  </div>;
}
