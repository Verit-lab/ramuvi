"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchAllStudyAchievements, StudyApiError, type AchievementCode, type AchievementSummary } from "@/lib/study-api";
import { StudentAccountSessionUnavailable } from "@/lib/student-oidc-api";
import styles from "@/components/study/study.module.css";

function MilestoneIcon({ code }: { code: AchievementCode }) {
  const path = code === "FIRST_JOURNEY_COMPLETED" ? "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" :
    code === "FIRST_MODULE_COMPLETED" ? "M4 5h7v14H4zM13 5h7v14h-7zM7 9h1M16 9h1" :
    "M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z";
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path}/></svg>;
}

type State = { kind: "loading" } | { kind: "ready"; data: AchievementSummary } |
  { kind: "error"; message: string; accountRequired: boolean };

export default function AchievementsPage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void fetchAllStudyAchievements().then(data => {
      if (active) setState({kind:"ready",data});
    }).catch(caught => {
      if (!active) return;
      const accountRequired = caught instanceof StudentAccountSessionUnavailable ||
        (caught instanceof StudyApiError && [401,403].includes(caught.status));
      setState({kind:"error",accountRequired,message: accountRequired && caught instanceof Error
        ? caught.message : caught instanceof StudyApiError && caught.status === 404
          ? "As conquistas pela conta ainda não estão disponíveis." : "Não foi possível carregar suas conquistas. Tente novamente."});
    });
    return () => { active = false; };
  }, [attempt]);

  const data = state.kind === "ready" ? state.data : null;
  return <>
    <h1 className={styles.title}>Conquistas</h1>
    <p className={styles.lead}>Marcos do seu percurso de aprendizagem.</p>
    {state.kind === "loading" && <div className={styles.empty} role="status">Carregando conquistas…</div>}
    {state.kind === "error" && <div className={styles.error} role="alert">
      <p>{state.message}</p>
      <div className={styles.journeyRecovery}>
        <button type="button" className={styles.button} onClick={() => {setState({kind:"loading"});setAttempt(value=>value+1);}}>Tentar novamente</button>
        {state.accountRequired && <Link prefetch={false} href="/learn?account=1">Verificar minha conta</Link>}
      </div>
    </div>}
    {data && <section className={styles.achievementView} aria-labelledby="achievement-summary">
      <div className={styles.achievementSummary}>
        <div><strong id="achievement-summary">{data.unlocked} de {data.total}</strong><span>{data.unlocked === 1 ? "conquista desbloqueada" : "conquistas desbloqueadas"}</span></div>
        {data.total > 0 && <div className={styles.achievementProgress} role="progressbar" aria-label="Progresso das conquistas" aria-valuemin={0} aria-valuemax={data.total} aria-valuenow={data.unlocked}><span style={{width: `${Math.round(data.unlocked * 100 / data.total)}%`}} /></div>}
      </div>
      {data.items.length === 0 && <p role="status">Nenhuma conquista disponível no momento.</p>}
      <div className={styles.achievementList}>
        {data.items.map(item => <article key={item.code} className={`${styles.achievementRow} ${item.unlocked ? styles.achievementUnlocked : ""}`}>
          <span className={styles.achievementMark}><MilestoneIcon code={item.code}/></span>
          <div><h2>{item.title}</h2><p>{item.description}</p>
            <small>{item.unlocked ? "Conquistada" : "Ainda não conquistada"}{item.unlocked && item.unlockedAt && Number.isFinite(Date.parse(item.unlockedAt)) &&
              <> · <time dateTime={item.unlockedAt}>{new Date(item.unlockedAt).toLocaleDateString("pt-BR")}</time></>}</small>
          </div>
        </article>)}
      </div>
      {data.items.some(item => !item.unlocked) && <Link className={styles.sectionLink} href="/learn/journeys" prefetch={false}>Continuar estudando</Link>}
    </section>}
  </>;
}
