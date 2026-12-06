
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchSubmissionDashboard, prepareObjectiveSubmissions, type SubmissionDashboard, type SubmissionDashboardStatus } from "@/lib/submission-dashboard-api";
import SubmissionReviewPanel from "@/components/SubmissionReviewPanel";
import BatchAssessmentToolbar from "@/components/BatchAssessmentToolbar";
import IntegrationReadinessPanel from "@/components/IntegrationReadinessPanel";
import { questionStatistics, type QuestionStats } from "@/lib/objective-key-api";
import styles from "./ActivitySubmissionDashboard.module.css";

type Filter = "ALL" | SubmissionDashboardStatus;
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "ALL", label: "Todos" }, { id: "NOT_STARTED", label: "Pendentes" },
  { id: "IN_PROGRESS", label: "Em andamento" }, { id: "SUBMITTED", label: "Entregues" },
  { id: "UNDER_REVIEW", label: "Em correção" }, { id: "GRADED", label: "Corrigidos" },
  { id: "RETURNED", label: "Devolvidos" },
];
const STATUS_LABEL: Record<SubmissionDashboardStatus, string> = {
  NOT_STARTED: "Não iniciou", IN_PROGRESS: "Em andamento", SUBMITTED: "Entregue",
  UNDER_REVIEW: "Em correção", GRADED: "Corrigido", RETURNED: "Devolvido",
};

function statusClass(status: SubmissionDashboardStatus) {
  if (status === "NOT_STARTED") return styles.notStarted;
  if (status === "IN_PROGRESS") return styles.inProgress;
  if (status === "SUBMITTED") return styles.submitted;
  if (status === "UNDER_REVIEW") return styles.underReview;
  if (status === "GRADED") return styles.graded;
  return styles.returned;
}
function dateTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function dashboardErrorMessage(caught: unknown) {
  return caught instanceof Error ? caught.message : "Não foi possível carregar as entregas.";
}

type DashboardProps = { activityId: string; activityTitle: string; onClose: () => void };

/** Keyed by activity: selection, review queue and loaded rows never cross activities. */
export default function ActivitySubmissionDashboard(props: DashboardProps) {
  return <ActivitySubmissionDashboardContent key={props.activityId} {...props} />;
}

function ActivitySubmissionDashboardContent({ activityId, activityTitle, onClose }: DashboardProps) {
  const [dashboard, setDashboard] = useState<SubmissionDashboard | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reviewQueue, setReviewQueue] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [statistics, setStatistics] = useState<QuestionStats[] | null>(null);
  const [statsError, setStatsError] = useState("");
  const [statsBusy, setStatsBusy] = useState(false);

  // Only the latest dashboard request may update the screen.
  const loadRevision = useRef(0);

  async function load() {
    const revision = ++loadRevision.current;
    setLoading(true); setError(""); setDashboard(null); setSelectedIds([]); setStatistics(null);
    try {
      const next = await fetchSubmissionDashboard(activityId);
      if (revision === loadRevision.current) setDashboard(next);
    }
    catch (caught) { if (revision === loadRevision.current) setError(dashboardErrorMessage(caught)); }
    finally { if (revision === loadRevision.current) setLoading(false); }
  }

  // Initial load; `loading` already starts true and `error` empty for this keyed activity.
  useEffect(() => {
    let active = true;
    const revision = ++loadRevision.current;
    const isCurrent = () => active && revision === loadRevision.current;
    void fetchSubmissionDashboard(activityId)
      .then((next) => { if (isCurrent()) setDashboard(next); }, (caught: unknown) => { if (isCurrent()) setError(dashboardErrorMessage(caught)); })
      .finally(() => { if (isCurrent()) setLoading(false); });
    return () => { active = false; };
  }, [activityId]);

  const rows = useMemo(() => {
    const source = dashboard?.students ?? [];
    return filter === "ALL" ? source : source.filter((row) => row.status === filter);
  }, [dashboard, filter]);
  const counts = useMemo(() => {
    const map = new Map<Filter, number>();
    map.set("ALL", dashboard?.summary.total ?? 0);
    for (const item of FILTERS.slice(1)) map.set(item.id, dashboard?.students.filter((row) => row.status === item.id).length ?? 0);
    return map;
  }, [dashboard]);
  const summary = dashboard?.summary;
  const batchEligible = (dashboard?.students ?? []).filter((row) => row.submissionId && ["SUBMITTED", "UNDER_REVIEW"].includes(row.status)).map((row) => row.submissionId as string);
  function openReview(id: string) {
    setReviewQueue(batchEligible.includes(id) ? batchEligible : [id]);
    setReviewSubmissionId(id);
  }
  async function prepareLegacy() {
    setBatchBusy(true); setNotice(""); setError("");
    try {
      const result = await prepareObjectiveSubmissions(activityId);
      setNotice(result.prepared + " entregas preparadas, " + result.completed + " concluídas automaticamente; " + result.preserved + " preservadas para revisão.");
      setStatistics(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível corrigir as entregas anteriores.");
    } finally { setBatchBusy(false); }
  }
  function toggleSelected(id:string){ setSelectedIds(current=>current.includes(id)?current.filter(x=>x!==id):current.length>=20?current:[...current,id]); }

  if (reviewSubmissionId) return <SubmissionReviewPanel key={reviewSubmissionId} activityId={activityId} submissionIds={reviewQueue} initialSubmissionId={reviewSubmissionId} onClose={() => setReviewSubmissionId(null)} onChanged={load} />;

  return <section className={styles.shell}>
    <header className={styles.header}><div><span className={styles.kicker}>ENTREGAS DA ATIVIDADE</span><h3>{dashboard?.activityTitle || activityTitle}</h3><p>Acompanhe a turma inteira sem depender de controle paralelo.</p></div><div className={styles.actions}><button className={styles.button} type="button" disabled={loading} onClick={() => void load()}>{loading ? "Atualizando..." : "Atualizar"}</button><button className={styles.button} type="button" onClick={onClose}>Fechar</button></div></header>
    {error && <div className={styles.error} role="alert">{error}</div>}
    {notice && <p role="status">{notice}</p>}
    <div className={styles.actions}>
      <button className={styles.button} type="button" disabled={loading || batchBusy || !batchEligible.length} onClick={() => void prepareLegacy()}>{batchBusy ? "Calculando..." : "Corrigir objetivas pendentes"}</button>
      <button className={styles.button} type="button" disabled={loading || !batchEligible.length || batchBusy} onClick={() => openReview(batchEligible[0])}>Corrigir pendências ({batchEligible.length})</button>
    </div>
    {!loading && dashboard && <BatchAssessmentToolbar activityId={activityId} selectedIds={selectedIds} onSelectSuggested={(ids)=>setSelectedIds(ids.filter(id=>batchEligible.includes(id)).slice(0,20))} onOpenSubmission={openReview} onChanged={load} onResult={setNotice} />}
    <details><summary>Estatísticas por questão</summary>
      <p>Considera todas as tentativas internas enviadas, conforme o gabarito vigente. Não substitui notas de rubricas próprias.</p>
      <button type="button" className={styles.button} disabled={statsBusy} onClick={async () => {
        setStatsBusy(true); setStatsError("");
        try { setStatistics(await questionStatistics(activityId)); }
        catch(e) { setStatsError(e instanceof Error ? e.message : "Falha ao consultar estatísticas."); }
        finally { setStatsBusy(false); }
      }}>{statsBusy ? "Calculando..." : "Calcular estatísticas"}</button>
      {statsError && <p role="alert">{statsError}</p>}
      {statistics?.map(row=><div key={row.questionId} className="classroom-settings-card stack-sm">
        <strong>{row.position+1}. {row.statement}</strong><p>{row.correct} acertos · {row.incorrect} erros · {row.unanswered} sem resposta · {row.manualReview} revisão manual · {row.annulled} anuladas</p>
      </div>)}
      {statistics?.length===0 && <p>Nenhuma questão objetiva.</p>}
    </details>
    <details><summary>Integrações externas</summary><IntegrationReadinessPanel activityId={activityId} /></details>
    {summary && <div className={styles.metrics}><div className={styles.metric}><span>Alunos</span><strong>{summary.total}</strong></div><div className={styles.metric}><span>Pendentes</span><strong>{summary.notStarted}</strong></div><div className={styles.metric}><span>Aguardando correção</span><strong>{summary.submitted + summary.underReview}</strong></div><div className={styles.metric}><span>Finalizados</span><strong>{summary.graded + summary.returned}</strong></div></div>}
    {!loading && dashboard && <div className={styles.filters} role="group" aria-label="Filtrar entregas por status">{FILTERS.map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id} className={`${styles.filter} ${filter === item.id ? styles.filterActive : ""}`} onClick={() => setFilter(item.id)}>{item.label} · {counts.get(item.id) ?? 0}</button>)}</div>}
    {loading ? <div className={styles.empty} role="status">Carregando entregas...</div> : !dashboard ? null : <div className={styles.table}><div className={`${styles.row} ${styles.head}`}><span aria-label="Seleção"></span><span>Aluno</span><span>Status</span><span>Itens</span><span>Tentativa</span><span>Última atualização</span><span>Ação</span></div>{rows.map((row) => <div className={styles.row} key={row.enrollmentId}><div className={styles.batchPick}>{row.submissionId && ["SUBMITTED", "UNDER_REVIEW"].includes(row.status) ? <input type="checkbox" aria-label={`Selecionar ${row.displayName}`} checked={selectedIds.includes(row.submissionId)} onChange={() => toggleSelected(row.submissionId as string)} /> : null}</div><div className={styles.student}><strong>{row.displayName}</strong><small>{row.studentName}{row.registration ? ` · ${row.registration}` : ""}</small></div><span className={`${styles.status} ${statusClass(row.status)}`}>{STATUS_LABEL[row.status]}</span><span className={styles.meta}><span className={styles.compactLabel}>Itens: </span>{row.itemCount}</span><span className={styles.meta}><span className={styles.compactLabel}>Tentativa: </span>{row.attemptNumber ?? "—"}</span><span className={styles.meta}><span className={styles.compactLabel}>Atualizada: </span>{dateTime(row.updatedAt)}</span>{row.submissionId && ["SUBMITTED", "UNDER_REVIEW", "GRADED", "RETURNED"].includes(row.status) && <button className={styles.button} type="button" onClick={() => openReview(row.submissionId!)}>{["GRADED", "RETURNED"].includes(row.status) ? "Consultar" : "Corrigir"}</button>}</div>)}{!rows.length && <div className={styles.empty}>{dashboard.students.length ? "Nenhum aluno neste filtro." : "Nenhum aluno disponível nesta atividade."}</div>}</div>}
  </section>;
}
