"use client";

import type { RankingMode, RankingPresentationInput, SessionRankingState } from "@/lib/ranking-api";
import { TeamMark } from "@/components/arena/teams/TeamIdentityEditor";
import styles from "./RankingPanel.module.css";

const MODES: { mode: RankingMode; label: string }[] = [
  { mode: "TEAMS", label: "Equipes" },
  { mode: "INDIVIDUAL", label: "Top 5 anônimo" },
  { mode: "OFF", label: "Desativado" },
];

export default function TeamsRankingPanel({ state, busy, onPresentationChange }: {
  state: SessionRankingState | null;
  busy: boolean;
  onPresentationChange: (input: RankingPresentationInput) => Promise<void> | void;
}) {
  // A missing mode means the new server contract is not available; never fall back to a named public ranking.
  const mode = state?.presentation.mode;
  const ready = Boolean(mode);
  const teams = state?.teams ?? [];
  const individuals = state?.entries.filter(entry => entry.hasScoreEvents).slice(0, 5) ?? [];
  const projected = ready && mode !== "OFF" && Boolean(state?.presentation.visible);
  const eligibleTeams = teams.filter(team => team.projectable && team.hasScoreEvents);
  const canProject = mode === "TEAMS" ? eligibleTeams.length > 0 : mode === "INDIVIDUAL" && individuals.length > 0;
  return <div className={styles.panel} data-testid="arena-session-ranking">
    <div className={styles.summary}>
      <div><strong>{mode === "TEAMS" ? "Pontuação coletiva" : mode === "INDIVIDUAL" ? "Pontuação individual" : "Acompanhamento de XP"}</strong>
        <small>XP registra participação e acertos, não domínio de aprendizagem. O acompanhamento individual do professor é privado.</small>
      </div>
      <span className={projected && canProject ? styles.publicStatus : styles.privateStatus} role="status">
        {!ready ? "CARREGANDO" : mode === "OFF" ? "DESATIVADO" : projected && canProject ? "NO PROJETOR" : projected ? "AGUARDANDO XP" : "PRIVADO"}
      </span>
    </div>
    <div className={styles.controls}>
      <div className={`${styles.segmented} ${styles.threeModes}`} role="group" aria-label="Modo do placar">
        {MODES.map(option => <button key={option.mode} type="button" disabled={busy || !ready}
          className={mode === option.mode ? styles.active : undefined} aria-pressed={mode === option.mode}
          onClick={() => { if (mode !== option.mode) void onPresentationChange({ mode: option.mode, visible: false }); }}>
          {option.label}
        </button>)}
      </div>
      <small className={styles.statusNote}>Trocar de modo oculta o placar. A projeção exige uma ação explícita.</small>
    </div>
    {!ready ? <p role="status">Aguardando estado do servidor.</p> : mode === "OFF" ? <div className={styles.empty}>
      <strong>Placar desativado</strong><p>O registro de XP continua funcionando.</p>
    </div> : <section className={styles.listSection} aria-label={mode === "TEAMS" ? "Pontuação das equipes" : "Top 5 privado"}>
      <div className={styles.listHead}><div><h3>{mode === "TEAMS" ? "Equipes da sessão" : "Top 5 · visão privada"}</h3>
        <p>{mode === "TEAMS" ? "O projetor mostra apenas equipes pontuadas com pelo menos dois membros." : "No projetor, nomes são substituídos por identificadores genéricos."}</p></div></div>
      {mode === "TEAMS" ? teams.length ? <ol className={styles.list}>
        {teams.map(team => <li key={team.teamId} className={styles.row}>
          <span className={styles.position}>#{team.position}</span>
          <div className={styles.teamName}><TeamMark {...team}/><div className={styles.person}><strong title={team.name}>{team.name}</strong>
            <small>{team.memberCount} participante(s) · {!team.projectable ? "Privada" : !team.hasScoreEvents ? "Sem XP" : "Elegível à projeção"}</small></div></div>
          <strong className={styles.score}>{team.score} pts</strong>
        </li>)}
      </ol> : <div className={styles.empty}><strong>Forme equipes para usar o placar.</strong><p>Abra Equipes na Arena para organizar os participantes.</p></div>
      : individuals.length ? <ol className={styles.list}>{individuals.map(entry => <li className={styles.row} key={entry.studentId}><span className={styles.position}>#{entry.position}</span><div className={styles.person}><strong>{entry.fullName}</strong></div><strong className={styles.score}>{entry.score} pts</strong></li>)}</ol>
      : <div className={styles.empty}>Ainda não há pontuação.</div>}
    </section>}
    {ready && mode !== "OFF" && <div className={styles.actions}>
      {projected ? <button type="button" className={styles.secondary} disabled={busy} onClick={()=>void onPresentationChange({visible:false})}>Ocultar do projetor</button>
      : <button type="button" className={styles.primary} disabled={busy || !canProject} onClick={()=>void onPresentationChange({mode,visible:true})}>Exibir no projetor</button>}
    </div>}
  </div>;
}
