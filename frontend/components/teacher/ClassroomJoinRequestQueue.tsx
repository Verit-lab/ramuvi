"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { type Notify } from "@/components/ui";
import {
  approveJoinRequest,
  fetchJoinLinkCapabilities,
  fetchJoinReviewQueue,
  joinApprovalDecision,
  rejectJoinRequest,
  type JoinRequestReason,
  type JoinReviewQueue,
} from "@/lib/classroom-join-link-api";
import styles from "@/components/teacher/ClassroomJoinRequestQueue.module.css";

const REASONS: Record<JoinRequestReason, string> = {
  APPROVAL_REQUIRED: "Aprovação ligada no link",
  POSSIBLE_DUPLICATE: "Pode ser um aluno já cadastrado",
  EMAIL_REVIEW: "E-mail Google já conhecido: confirme o cadastro",
};

const formatDate = (value: string) => new Date(value).toLocaleString("pt-BR");

/**
 * R-07/R-26: the one join-request queue (ADR-0074), reused by Gerenciar turma, the classroom
 * Home and the Alunos tab. It only calls the existing teacher endpoints (ROLE_TEACHER + CSRF
 * through apiFetch) and the shared joinApprovalDecision rule. Nothing is linked by name:
 * the default is the backend e-mail match, otherwise a new record, until the teacher picks one.
 *
 * `available` lets a parent that already checked the capability skip a second request;
 * when omitted the queue checks it and renders nothing while the feature is OFF.
 */
export function ClassroomJoinRequestQueue({
  classroomId,
  available,
  notify,
  onDecided,
  title = "Pedidos de ingresso",
  testId = "classroom-join-requests",
  className,
}: {
  className?: string;
  classroomId: string;
  available?: boolean | null;
  notify?: Notify;
  /** Called after a successful approval/rejection (e.g. refresh students or link status). */
  onDecided?: () => void | Promise<void>;
  title?: string;
  testId?: string;
}) {
  const headingId = useId();
  const [discoveredEnabled, setDiscoveredEnabled] = useState<boolean | null>(null);
  const enabled = available !== undefined ? available : discoveredEnabled;
  const [queue, setQueue] = useState<JoinReviewQueue | null>(null);
  const [loadError, setLoadError] = useState("");
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [confirmingReject, setConfirmingReject] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  useEffect(() => {
    if (available !== undefined) return;
    let active = true;
    void fetchJoinLinkCapabilities()
      .then((value) => { if (active) setDiscoveredEnabled(value.classroomJoinLinksEnabled); })
      .catch(() => { if (active) setDiscoveredEnabled(false); });
    return () => { active = false; };
  }, [available]);

  const load = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      const value = await fetchJoinReviewQueue(classroomId);
      if (isActive()) {
        setLoadError("");
        setQueue(value);
      }
    } catch (error) {
      if (isActive()) setLoadError(error instanceof Error ? error.message : "Não foi possível consultar os pedidos de ingresso.");
    }
  }, [classroomId]);

  useEffect(() => {
    // The parent keys this component by classroomId, so a new classroom starts
    // with fresh local state without a synchronous cascading setState in effects.
    if (!enabled) return;
    let active = true;
    // Async boundary: do not synchronously cascade React state updates from an effect.
    void Promise.resolve().then(() => { if (active) void load(() => active); });
    return () => { active = false; };
  }, [enabled, load]);

  if (!enabled) return null;

  function report(text: string, tone: "success" | "error") {
    if (notify) notify(text, tone === "error" ? "error" : "info");
    else setFeedback({ text, tone });
  }

  async function decide(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    let decided = false;
    try {
      await action();
      decided = true;
      setConfirmingReject(null);
      report(success, "success");
    } catch (error) {
      report(error instanceof Error ? error.message : "Não foi possível concluir a ação.", "error");
    }
    // Reload either way: on failure the request may have been decided elsewhere.
    await load();
    setBusy(false);
    // Parent refresh (roster, link counter) is best-effort: the decision already succeeded.
    if (decided) {
      try { await onDecided?.(); } catch { /* the parent keeps its last state */ }
    }
  }

  const requests = queue?.requests ?? [];

  return (
    <section className={className ? `${styles.queue} ${className}` : styles.queue} aria-labelledby={headingId} aria-busy={queue === null && !loadError}
      data-testid={testId}>
      <div className={styles.header}>
        <h4 id={headingId}>{title} ({queue ? requests.length : "…"})</h4>
        <button type="button" className="button ghost small" disabled={busy || (queue === null && !loadError)}
          onClick={() => { void load(); }}>Atualizar pedidos</button>
      </div>

      {queue === null && !loadError && <p role="status" className={styles.muted}>Carregando pedidos…</p>}
      {loadError && <p role="alert" className={styles.error}>{loadError}</p>}
      {queue && requests.length === 0 && <p className={styles.muted}>Nenhum pedido aguardando.</p>}

      {queue && requests.length > 0 && (
        <ul className={styles.list} aria-label={title}>
          {requests.map((request) => {
            const decision = joinApprovalDecision(request, choice[request.requestId]);
            const linking = decision.mode === "LINK_EXISTING";
            const selectId = `${headingId}-${request.requestId}`;
            return (
              <li key={request.requestId} className={styles.item} data-testid="join-request-item">
                <div className={styles.who}>
                  <strong>{request.displayName}</strong>
                  <small>
                    {REASONS[request.reason]}
                    {request.verifiedEmail ? ` · ${request.verifiedEmail}` : ""} · {formatDate(request.createdAt)}
                  </small>
                </div>
                {!request.accountAlreadyLinked && (
                  <div className={styles.field}>
                    <label htmlFor={selectId}>Vincular a</label>
                    <select id={selectId} className="select" disabled={busy}
                      value={choice[request.requestId] ?? request.emailMatchStudentId ?? ""}
                      onChange={(event) => setChoice({ ...choice, [request.requestId]: event.target.value })}>
                      <option value="">Cadastro novo</option>
                      {request.emailMatchStudentId &&
                        !queue.candidates.some((item) => item.studentId === request.emailMatchStudentId) &&
                        <option value={request.emailMatchStudentId}>Cadastro com este e-mail (outra turma)</option>}
                      {queue.candidates.map((candidate) => (
                        <option key={candidate.studentId} value={candidate.studentId}>
                          {candidate.preferredName || candidate.name}
                          {candidate.registration ? ` (${candidate.registration})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className={styles.actions}>
                  {confirmingReject === request.requestId ? (
                    <>
                      <span className={styles.muted}>Recusar é definitivo para este link.</span>
                      <button type="button" className="button secondary small" disabled={busy}
                        aria-label={`Confirmar recusa: ${request.displayName}`}
                        onClick={() => { void decide(() => rejectJoinRequest(classroomId, request.requestId), "Pedido recusado."); }}>
                        Confirmar recusa
                      </button>
                      <button type="button" className="button ghost small" disabled={busy}
                        onClick={() => setConfirmingReject(null)}>Cancelar</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="button small" disabled={busy}
                        aria-label={`${linking ? "Vincular ao cadastro" : "Aprovar como novo"}: ${request.displayName}`}
                        onClick={() => {
                          void decide(
                            () => approveJoinRequest(classroomId, request.requestId, decision),
                            linking ? "Conta vinculada ao cadastro existente; histórico preservado." : "Aluno aprovado com cadastro novo.",
                          );
                        }}>
                        {linking ? "Vincular ao cadastro" : "Aprovar como novo"}
                      </button>
                      <button type="button" className="button secondary small" disabled={busy}
                        aria-label={`Recusar: ${request.displayName}`}
                        onClick={() => setConfirmingReject(request.requestId)}>Recusar</button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {feedback && (
        <p role={feedback.tone === "error" ? "alert" : "status"}
          className={feedback.tone === "error" ? styles.error : styles.success}>{feedback.text}</p>
      )}
    </section>
  );
}
