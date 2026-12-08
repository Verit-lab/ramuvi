
"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { individualOrderLabel } from "@/lib/activity-order";
import { openSubmissionReview, saveSubmissionReviewNotes, type SubmissionReview } from "@/lib/submission-review-api";
import AssessmentRubricPanel from "@/components/AssessmentRubricPanel";
import AssessmentFeedbackPanel from "@/components/AssessmentFeedbackPanel";
import SubmissionEvidencePanel from "@/components/SubmissionEvidencePanel";

function renderContent(content: unknown) {
  if (content == null) return "—";
  if (typeof content === "string") return content;
  return JSON.stringify(content, null, 2);
}

function openErrorMessage(caught: unknown) {
  return caught instanceof Error ? caught.message : "Não foi possível abrir a entrega.";
}

export default function SubmissionReviewPanel({
  activityId,
  submissionIds,
  initialSubmissionId,
  onClose,
  onChanged,
}: {
  activityId: string;
  submissionIds: string[];
  initialSubmissionId: string;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [currentId, setCurrentId] = useState(initialSubmissionId);
  const [review, setReview] = useState<SubmissionReview | null>(null);
  const [notes, setNotes] = useState("");
  // The initial submission is opened on mount, so the panel starts in its loading state.
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  // Only the latest opened submission may replace the review and its private notes.
  const openRevision = useRef(0);

  const index = Math.max(0, submissionIds.indexOf(currentId));
  const previousId = index > 0 ? submissionIds[index - 1] : undefined;
  const nextId = index + 1 < submissionIds.length ? submissionIds[index + 1] : undefined;

  function showOpened(id: string, next: SubmissionReview) {
    setCurrentId(id); setReview(next); setNotes(next.teacherNotes ?? "");
  }

  async function load(id: string) {
    const revision = ++openRevision.current;
    setBusy(true); setError("");
    try {
      const next = await openSubmissionReview(activityId, id);
      if (revision !== openRevision.current) return;
      showOpened(id, next);
      await onChanged();
    } catch (caught) {
      if (revision === openRevision.current) setError(openErrorMessage(caught));
    } finally { if (revision === openRevision.current) setBusy(false); }
  }

  // Reads the latest parent callback after the open command without re-running the effect.
  const notifyOpened = useEffectEvent(() => onChanged());

  // One open command per mounted activity/submission (StrictMode replays the mount, as before).
  useEffect(() => {
    let active = true;
    const revision = ++openRevision.current;
    const isCurrent = () => active && revision === openRevision.current;
    void openSubmissionReview(activityId, initialSubmissionId)
      .then(async (next) => {
        if (!isCurrent()) return;
        showOpened(initialSubmissionId, next);
        await notifyOpened();
      })
      .catch((caught: unknown) => { if (isCurrent()) setError(openErrorMessage(caught)); })
      .finally(() => { if (isCurrent()) setBusy(false); });
    return () => { active = false; };
  }, [activityId, initialSubmissionId]);

  const questionById = useMemo(() => new Map((review?.questions ?? []).map((q) => [q.id, q])), [review]);

  async function save(andNext = false) {
    if (!review) return;
    setBusy(true); setError("");
    try {
      const saved = await saveSubmissionReviewNotes(activityId, review.submissionId, notes);
      setReview(saved); setNotes(saved.teacherNotes ?? "");
      if (andNext && nextId) await load(nextId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o rascunho.");
    } finally { setBusy(false); }
  }

  if (!review) return <section className="classroom-settings-card"><p>{busy ? "Abrindo entrega..." : error || "Entrega indisponível."}</p><button className="button ghost" onClick={onClose}>Fechar</button></section>;

  const objective = review.objectiveGrading;
  const automaticallyScored = new Set(objective?.questions.filter(row => row.status !== "MANUAL_REVIEW").map(row => row.questionId));
  const manualItems = review.items.filter(item => !item.questionId || !automaticallyScored.has(item.questionId));
  const objectiveLabels = { CORRECT: "Correta", INCORRECT: "Incorreta", UNANSWERED: "Sem resposta", MANUAL_REVIEW: "Revisão manual necessária", ANNULLED: "Anulada · crédito integral" } as const;

  return <section className="classroom-settings-card stack-lg">
    <div className="page-action-bar">
      <div><span className="eyebrow accent">CORREÇÃO INDIVIDUAL</span><h2>{review.displayName}</h2><p>{review.activityTitle} · tentativa {review.attemptNumber}{review.individualOptionOrder ? ` · ${individualOrderLabel(review.individualQuestionOrder)}` : ""}</p></div>
      <div className="page-action-buttons"><button className="button ghost" disabled={!previousId || busy} onClick={() => previousId && void load(previousId)}>← Anterior</button><button className="button ghost" disabled={!nextId || busy} onClick={() => nextId && void load(nextId)}>Próximo →</button><button className="button" onClick={onClose}>Fechar</button></div>
    </div>
    {error && <div className="validation-box">{error}</div>}
    {!!objective?.questions.length && <section className="classroom-settings-card stack-sm" aria-label="Correção automática">
      <strong>Correção automática: {objective.awardedPoints} / {objective.maxPoints} pontos</strong>
      <p>{objective.pendingQuestions} questão(ões) de correção manual. A pontuação objetiva é independente de XP; a soma aparece na avaliação por questões, sem alterar rubricas próprias.</p>
      <details><summary>Consultar respostas objetivas ({automaticallyScored.size})</summary>
      {objective.questions.filter(result => automaticallyScored.has(result.questionId)).map(result => <div key={result.questionId}>
        <strong>{questionById.get(result.questionId)?.statement}</strong>
        <small>Resposta registrada: {renderContent(review.items.find(item => item.questionId === result.questionId)?.content)}</small>
        <p>{objectiveLabels[result.status]}{result.awardedPoints != null ? " · " + result.awardedPoints + " / " + result.maxPoints + " pontos" : ""}</p>
      </div>)}
      </details>
    </section>}
    <div className="stack-lg">
      {manualItems.map((item, i) => {
        const question = item.questionId ? questionById.get(item.questionId) : undefined;
        return <article className="question-preview-card" key={item.id}>
          <div className="question-order">{String((item.questionId ? review.questions.findIndex(q => q.id === item.questionId) : i) + 1).padStart(2, "0")}</div>
          <div className="grow stack-sm">
            <div className="question-meta"><span>{item.kind}</span>{question && <span>{question.type}</span>}</div>
            {question && <><strong>{question.statement}</strong>{question.code && <pre>{question.code}</pre>}</>}
            <div><small>Entrega do aluno</small><pre>{renderContent(item.content)}</pre></div>
            {question?.expectedAnswer != null && <div><small>Resposta esperada / referência</small><pre>{renderContent(question.expectedAnswer)}</pre></div>}
            {question?.explanation && <div><small>Apoio ao professor</small><p>{question.explanation}</p></div>}
          </div>
        </article>;
      })}
      {!manualItems.length && <div className="mini-empty">Nenhuma resposta manual registrada nesta entrega.</div>}
    </div>
    <SubmissionEvidencePanel activityId={activityId} submissionId={review.submissionId} />
    {/* Keyed per submission: scores, comments and feedback drafts never carry over to the next one. */}
    <AssessmentRubricPanel key={"rubric:" + review.submissionId} activityId={activityId} submissionId={review.submissionId} onGraded={async () => { await onChanged(); await load(review.submissionId); }} />
    <AssessmentFeedbackPanel key={"feedback:" + review.submissionId} activityId={activityId} submissionId={review.submissionId} />
    <label className="field"><span>Anotações privadas da correção</span><textarea className="textarea" rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Registre observações para continuar a correção. Ainda não é feedback publicado ao aluno." /></label>
    <div className="modal-footer"><button className="button ghost" disabled={busy} onClick={() => void save(false)}>{busy ? "Salvando..." : "Salvar rascunho"}</button><button className="button primary" disabled={busy || !nextId} onClick={() => void save(true)}>Salvar e revisar próxima</button></div>
  </section>;
}
