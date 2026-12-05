"use client";

import { useEffect, useState } from "react";
import {
  fetchActivityRubric,
  fetchStructuredAssessment,
  gradeStructuredAssessment,
  replaceActivityRubric,
  scoreAssessmentCriterion,
  type ActivityRubric,
  type StructuredAssessment,
} from "@/lib/assessment-rubric-api";
import styles from "./AssessmentRubricPanel.module.css";
import AiAssessmentAssistantPanel from "@/components/AiAssessmentAssistantPanel";

type DraftCriterion = { title: string; description: string; maxPoints: string };

function loadErrorMessage(caught: unknown) {
  return caught instanceof Error ? caught.message : "Não foi possível carregar a avaliação.";
}

export default function AssessmentRubricPanel({
  activityId,
  submissionId,
  onGraded,
}: {
  activityId: string;
  submissionId: string;
  onGraded: () => Promise<void> | void;
}) {
  const [assessment, setAssessment] = useState<StructuredAssessment | null>(null);
  const [rubricExists, setRubricExists] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DraftCriterion[]>([
    { title: "Critério 1", description: "", maxPoints: "10" },
  ]);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  // Starts busy: nothing can be scored or saved before this submission's rubric is loaded.
  const [busy, setBusy] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  // The rubric is applied as soon as it arrives, even if the assessment request then fails,
  // so an existing rubric is never presented as an empty editor that could overwrite it.
  function showRubric(rubric: ActivityRubric) {
    setRubricExists(rubric.criteria.length > 0);
    if (rubric.criteria.length > 0) {
      setDraft(rubric.criteria.map((item) => ({
        title: item.title,
        description: item.description ?? "",
        maxPoints: String(item.maxPoints),
      })));
    }
  }

  function showAssessment(next: StructuredAssessment) {
    setAssessment(next);
    setScores(Object.fromEntries(next.criteria.map((item) => [item.id, item.awardedPoints == null ? "" : String(item.awardedPoints)])));
    setComments(Object.fromEntries(next.criteria.map((item) => [item.id, item.teacherComment ?? ""])));
  }

  async function load() {
    setBusy(true); setLoaded(false); setError("");
    try {
      showRubric(await fetchActivityRubric(activityId));
      showAssessment(await fetchStructuredAssessment(activityId, submissionId));
      setLoaded(true);
    } catch (caught) {
      setError(loadErrorMessage(caught));
    } finally { setBusy(false); }
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const rubric = await fetchActivityRubric(activityId);
        if (!active) return;
        showRubric(rubric);
        const next = await fetchStructuredAssessment(activityId, submissionId);
        if (active) { showAssessment(next); setLoaded(true); }
      } catch (caught) {
        if (active) setError(loadErrorMessage(caught));
      } finally { if (active) setBusy(false); }
    })();
    return () => { active = false; };
  }, [activityId, submissionId]);

  async function saveRubric() {
    if (!loaded || busy) return;
    const criteria = draft.map((item) => ({
      title: item.title.trim(),
      description: item.description.trim() || null,
      maxPoints: Number(item.maxPoints),
    }));
    if (criteria.some((item) => !item.title || !Number.isFinite(item.maxPoints) || item.maxPoints <= 0)) {
      setError("Revise os títulos e as pontuações máximas da rubrica.");
      return;
    }
    setBusy(true); setError("");
    try {
      await replaceActivityRubric(activityId, criteria);
      setEditing(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar a rubrica.");
    } finally { setBusy(false); }
  }

  async function saveScore(criterionId: string, maxPoints: number) {
    if ((scores[criterionId] ?? "").trim() === "") return;
    const value = Number(scores[criterionId]);
    if (!Number.isFinite(value) || value < 0 || value > maxPoints) {
      setError(`A pontuação deve ficar entre 0 e ${maxPoints}.`);
      return;
    }
    setBusy(true); setError("");
    try {
      const next = await scoreAssessmentCriterion(
        activityId,
        submissionId,
        criterionId,
        value,
        comments[criterionId] ?? "",
      );
      setAssessment(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o critério.");
    } finally { setBusy(false); }
  }

  async function grade() {
    if (!assessment?.complete) return;
    setBusy(true); setError("");
    try {
      const next = await gradeStructuredAssessment(activityId, submissionId);
      setAssessment(next);
      await onGraded();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível concluir a correção.");
    } finally { setBusy(false); }
  }

  if (!loaded) return <section className={styles.shell} aria-label="Avaliação estruturada">
    {busy ? <p role="status">Carregando avaliação...</p> : <>
      <p role="alert">{error || "Avaliação indisponível."}</p>
      <button type="button" className={styles.button} onClick={() => void load()}>Tentar novamente avaliação</button>
    </>}
  </section>;

  return <section className={styles.shell} aria-label="Avaliação estruturada">
    <div className={styles.head}>
      <div><span className="eyebrow accent">{assessment?.questionBased ? "QUESTÕES" : "RUBRICA"}</span><h3>{assessment?.questionBased ? "Pontuação da atividade" : "Avaliação estruturada"}</h3><p>{assessment?.questionBased ? "Questões objetivas são corrigidas automaticamente; pontue apenas as demais. A soma é independente de XP." : "Nota pedagógica separada de XP. Cada critério fica auditável na entrega."}</p></div>
      <div className={styles.total}>{assessment?.criteria.length ? `${assessment.awardedPoints} / ${assessment.maxPoints}` : "—"}</div>
    </div>

    {error && <div className={styles.error} role="alert">{error}</div>}

    {assessment && assessment.criteria.some(criterion => !criterion.automatic) && <AiAssessmentAssistantPanel activityId={activityId} submissionId={submissionId} disabled={assessment.submissionStatus === "GRADED" || assessment.submissionStatus === "RETURNED"} onApplied={load} />}

    {(!rubricExists || editing) && (!assessment || (assessment.criteria.length === 0 && assessment.submissionStatus !== "GRADED" && assessment.submissionStatus !== "RETURNED")) ? <div className={styles.editor}>
      <div className={styles.hint}>Defina a rubrica antes de pontuar esta entrega. Ela será copiada como snapshot para a avaliação.</div>
      {draft.map((item, index) => <div className={styles.editorRow} key={index}>
        <input aria-label={`Título do critério ${index + 1}`} value={item.title} onChange={(e) => setDraft((current) => current.map((row, i) => i === index ? { ...row, title: e.target.value } : row))} placeholder="Ex.: Modelagem correta" />
        <input aria-label={`Pontuação máxima do critério ${index + 1}`} type="number" min="0.01" step="0.5" value={item.maxPoints} onChange={(e) => setDraft((current) => current.map((row, i) => i === index ? { ...row, maxPoints: e.target.value } : row))} />
        <button type="button" className={`${styles.button} ${styles.danger}`} disabled={draft.length === 1} onClick={() => setDraft((current) => current.filter((_, i) => i !== index))}>Remover</button>
        <textarea value={item.description} onChange={(e) => setDraft((current) => current.map((row, i) => i === index ? { ...row, description: e.target.value } : row))} placeholder="Descrição do que será observado" />
      </div>)}
      <div className={styles.editorActions}>
        <button type="button" className={styles.button} onClick={() => setDraft((current) => [...current, { title: `Critério ${current.length + 1}`, description: "", maxPoints: "10" }])}>+ Critério</button>
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={busy} onClick={() => void saveRubric()}>{busy ? "Salvando..." : "Salvar rubrica"}</button>
      </div>
    </div> : null}

    {assessment && assessment.criteria.length > 0 && <div className={styles.criteria}>
      {assessment.criteria.some(c => c.automatic) && <p className={styles.hint}>{assessment.criteria.filter(c => c.automatic).length} critérios objetivos já pontuados automaticamente.</p>}
      {assessment.criteria.filter(c => !c.automatic).map((criterion) => <div className={styles.criterion} key={criterion.id}>
        <div className={styles.criterionHead}><div><strong>{criterion.title}</strong>{criterion.description && <div className={styles.hint}>{criterion.description}</div>}</div><small>máx. {criterion.maxPoints}</small></div>
        <div className={styles.scoreRow}>
          <label><span className={styles.hint}>Pontuação</span><input type="number" min="0" max={criterion.maxPoints} step="0.5" value={scores[criterion.id] ?? ""} disabled={busy || assessment.submissionStatus === "GRADED" || assessment.submissionStatus === "RETURNED"} onChange={(e) => setScores((current) => ({ ...current, [criterion.id]: e.target.value }))} onBlur={() => void saveScore(criterion.id, criterion.maxPoints)} /></label>
          <label><span className={styles.hint}>Observação do critério</span><textarea value={comments[criterion.id] ?? ""} disabled={busy || assessment.submissionStatus === "GRADED" || assessment.submissionStatus === "RETURNED"} onChange={(e) => setComments((current) => ({ ...current, [criterion.id]: e.target.value }))} onBlur={() => scores[criterion.id] !== "" && void saveScore(criterion.id, criterion.maxPoints)} /></label>
        </div>
      </div>)}
    </div>}

    {assessment?.criteria.length === 0 && rubricExists && <button type="button" className={styles.button} disabled={busy} onClick={() => void load()}>Carregar rubrica nesta avaliação</button>}

    {assessment && assessment.criteria.length > 0 && assessment.submissionStatus !== "GRADED" && assessment.submissionStatus !== "RETURNED" && <div className={styles.editorActions}>
      <span className={styles.hint}>{assessment.complete ? "Todos os critérios foram pontuados." : "Pontue todos os critérios para concluir."}</span>
      <button type="button" className={`${styles.button} ${styles.primary}`} disabled={busy || !assessment.complete} onClick={() => void grade()}>{busy ? "Concluindo..." : "Concluir correção"}</button>
    </div>}

    {assessment?.submissionStatus === "GRADED" && <div className={styles.hint}><strong>Correção concluída.</strong> {assessment.criteria.length === 0 ? "Nenhuma rubrica manual registrada nesta entrega." : "Esta nota continua separada do XP."}</div>}
  </section>;
}
