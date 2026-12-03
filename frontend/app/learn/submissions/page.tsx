"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchSubmissionHistory, type SubmissionHistoryPage } from "@/lib/student-submission-history-api";
import { StudentAccountSessionUnavailable } from "@/lib/student-oidc-api";
import { StudyApiError } from "@/lib/study-api";
import { studentActivityReview } from "@/lib/student-activity-review";
import styles from "@/components/study/study.module.css";

const statusLabels = { SUBMITTED: "Entregue", UNDER_REVIEW: "Em correção", GRADED: "Corrigida", RETURNED: "Devolvida" } as const;
type State = {kind:"loading"} | {kind:"ready"; data:SubmissionHistoryPage} | {kind:"error"; message:string; accountRequired:boolean};
const formatDate = (date: string) => new Date(date).toLocaleDateString("pt-BR");

export default function SubmissionHistoryPage() {
  const [state, setState] = useState<State>({kind:"loading"});
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetchSubmissionHistory(page, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({kind:"ready",data});
    }).catch(error => {
      if (controller.signal.aborted) return;
      const accountRequired = error instanceof StudentAccountSessionUnavailable ||
        (error instanceof StudyApiError && [401,403].includes(error.status));
      const message = accountRequired && error instanceof Error ? error.message :
        error instanceof StudyApiError && error.status === 404 ? "O histórico de entregas ainda não está disponível." :
        "Não foi possível consultar suas entregas. Tente novamente.";
      setState({kind:"error",message,accountRequired});
    });
    return () => controller.abort();
  }, [page,retry]);

  function load(next: number) {
    setState({kind:"loading"});
    if (next === page) setRetry(value => value + 1);
    else setPage(next);
  }

  const data = state.kind === "ready" ? state.data : null;
  return <div className={styles.submissionHistory}>
    <Link href="/learn" className={styles.sectionLink} prefetch={false}>Voltar ao início</Link>
    <h1 className={styles.title}>Minhas entregas</h1>
    <p className={styles.lead}>Consulte atividades enviadas nas suas turmas ativas e devolutivas publicadas pelo professor, mesmo após a sessão.</p>
    {state.kind === "loading" && <p className={styles.empty} role="status">Carregando suas entregas…</p>}
    {state.kind === "error" && <div className={styles.error} role="alert">
      <p>{state.message}</p>
      <div className={styles.journeyRecovery}>
        <button className={styles.button} type="button" onClick={() => load(page)}>Tentar novamente</button>
        {state.accountRequired && <Link href="/learn?account=1">Verificar minha conta</Link>}
      </div>
    </div>}
    {data && <>
      {data.items.length === 0 && <div className={styles.empty} role="status">{page === 0 ? "Nenhuma entrega registrada nas suas turmas ativas." : "Nenhuma entrega nesta página."}</div>}
      {data.items.length > 0 && <div className={styles.list}>
        {data.items.map(item => {
          const review = studentActivityReview(item);
          return <article key={item.id} className={styles.historyItem}>
            <div className={styles.historyHeading}><div>
              <span className={styles.muted}>{item.classroomName}</span>
              <h2>{item.title}</h2>
              <small>Entregue em <time dateTime={item.submittedAt}>{formatDate(item.submittedAt)}</time>{item.attemptNumber > 1 ? ` · Tentativa ${item.attemptNumber}` : ""}</small>
            </div><span className={styles.journeyStatus}>{statusLabels[item.submissionStatus]}</span></div>
            {review?.pendingMessage && <p className={styles.muted}>{review.pendingMessage}</p>}
            {review && !review.pendingMessage && <details className={styles.historyFeedback}>
              <summary>Ver devolutiva</summary>
              {review.publishedScore && <p>Nota publicada: <strong>{review.publishedScore.awardedPoints.toLocaleString("pt-BR")} / {review.publishedScore.maxPoints.toLocaleString("pt-BR")}</strong> pontos</p>}
              {review.publishedFeedback && <p className={styles.historyText}>{review.publishedFeedback}</p>}
              {item.feedbackPublishedAt && <small>Publicada em <time dateTime={item.feedbackPublishedAt}>{formatDate(item.feedbackPublishedAt)}</time></small>}
            </details>}
          </article>;
        })}
      </div>}
      <div className={styles.historyPagination} aria-label="Paginação das entregas">
        <button type="button" className={styles.button} disabled={page === 0} onClick={() => load(page-1)}>Anterior</button>
        <span>Página {page+1}</span>
        <button type="button" className={styles.button} disabled={!data.hasNext} onClick={() => load(page+1)}>Próxima</button>
      </div>
      <button type="button" className={styles.sectionLink} onClick={() => load(page)}>Atualizar entregas</button>
    </>}
  </div>;
}
