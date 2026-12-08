"use client";

import RamuviMark from "@/components/brand/RamuviMark";

import { secureId } from "@/lib/secure-id";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { StudentJoinAccess } from "@/lib/realtime-api";
import {
  type ParticipantActivity,
  type ParticipantQuestion,
  type ParticipantSubmissionKind,
} from "@/lib/participant-submission-api";
import { arenaActivityRunnerClient, type ActivityRunnerClient } from "@/lib/activity-runner-client";
import styles from "./StudentActivitiesPanel.module.css";
import ParticipantDeadlineTimer from "./ParticipantDeadlineTimer";
import { DialogCloseButton } from "@/components/ui";
import StudentAccessibilityControls from "@/components/student/StudentAccessibilityControls";
import { persistChangedQuestionDrafts } from "@/lib/submission-drafts";
import { studentActivityReview } from "@/lib/student-activity-review";
import { hasUnconfirmedDrafts, useActivityRunnerModal } from "@/lib/activity-runner-modal";

function contentValue(value: unknown) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object" && "value" in (value as Record<string, unknown>)) {
    const nested = (value as Record<string, unknown>).value;
    return nested == null ? "" : String(nested);
  }
  return JSON.stringify(value);
}

function optionsOf(question: ParticipantQuestion): Array<{ id: string; text: string }> {
  if (!Array.isArray(question.options)) return [];
  return question.options
    .map((item) => item as { id?: unknown; text?: unknown; label?: unknown })
    .filter((item) => item.id != null)
    .map((item) => ({ id: String(item.id), text: String(item.text ?? item.label ?? item.id) }));
}

function existingValue(activity: ParticipantActivity, questionId: string) {
  return contentValue(activity.items.find((item) => item.questionId === questionId)?.content);
}

function genericItem(activity: ParticipantActivity) {
  return activity.items.find((item) => item.questionId == null);
}

/** Updates after a student's first attempt are informative; they never reset the submission. */
function hasActivityUpdate(activity: ParticipantActivity) {
  const baseline = activity.startedAt;
  if (!baseline || !activity.activityUpdatedAt) return false;
  const changed = Date.parse(activity.activityUpdatedAt);
  const started = Date.parse(baseline);
  return Number.isFinite(changed) && Number.isFinite(started) && changed > started;
}

function statusLabel(status: ParticipantActivity["submissionStatus"]) {
  return ({
    NOT_STARTED: "Não iniciada",
    IN_PROGRESS: "Em andamento",
    SUBMITTED: "Entregue",
    UNDER_REVIEW: "Em correção",
    GRADED: "Corrigida",
    RETURNED: "Devolvida",
  } as const)[status];
}

export default function StudentActivitiesPanel({ access, disabled, visible = true }: { access: StudentJoinAccess; disabled?: boolean; visible?: boolean }) {
  const client = useMemo(() => arenaActivityRunnerClient(access.code, access.token), [access.code, access.token]);
  // A changed credential must never inherit another runner's drafts or pending UI state.
  return <ActivityRunner key={access.sessionId + ":" + access.token} client={client} classroomName={access.classroomName} disabled={disabled} visible={visible} />;
}

function isExpired(activity: ParticipantActivity) {
  return activity.submissionStatus === "IN_PROGRESS" && !!activity.deadlineAt
    && Date.parse(activity.deadlineAt) <= Date.parse(activity.serverNow);
}

function draftsOf(activity: ParticipantActivity) {
  const restored: Record<string, string> = {};
  for (const question of activity.questions) restored["q:" + question.id] = existingValue(activity, question.id);
  restored.generic = contentValue(genericItem(activity)?.content);
  return restored;
}

export function ActivityRunner({ client, classroomName, disabled, visible = true, account }: {
  client: ActivityRunnerClient; classroomName: string; disabled?: boolean; visible?: boolean;
  /** Verified-account context only; the Arena keeps its own behavior when absent. */
  account?: { onClose: () => void; backClassName?: string };
}) {
  // Account only: no further writes until the student explicitly checks the server again.
  const [blocked, setBlocked] = useState("");
  const lockedRef = useRef(false);
  const [activities, setActivities] = useState<ParticipantActivity[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [genericKind, setGenericKind] = useState<ParticipantSubmissionKind>("TEXT");
  const [operationBusy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The list is (re)loaded whenever the runner becomes visible or its client changes. That load
  // starts during the same render that observes the change, so actions stay blocked until it ends.
  const [listLoading, setListLoading] = useState(visible);
  const [listRequest, setListRequest] = useState({ client, visible });
  if (listRequest.client !== client || listRequest.visible !== visible) {
    setListRequest({ client, visible });
    setListLoading(visible);
    if (visible) setError("");
  }
  const busy = operationBusy || listLoading;
  const [savedAt, setSavedAt] = useState<string>("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [questionIndex, setQuestionIndex] = useState(0);
  const mountedRef = useRef(false);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const activeActivityRef = useRef<ParticipantActivity | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const itemIdsRef = useRef(new Map<string, string>());
  const accessibilityMenuRef = useRef<HTMLDetailsElement>(null);
  const runnerMainRef = useRef<HTMLElement>(null);
  const runnerDialogRef = useRef<HTMLDivElement>(null);
  const runnerOpenerRef = useRef<HTMLElement | null>(null);
  const closingRef = useRef(false);
  useEffect(() => { runnerMainRef.current?.scrollTo({ top: 0 }); }, [openId, questionIndex]);

  useEffect(() => {
    // The native <details> trigger remains keyboard accessible. Close when
    // tapping outside or pressing Escape, without changing the active answer.
    function closeOnOutside(event: PointerEvent) {
      const menu = accessibilityMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    }
    function closeOnEscape(event: KeyboardEvent) {
      const menu = accessibilityMenuRef.current;
      if (event.key === "Escape" && menu?.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
        // Consumed: the runner's own Escape (close activity) must not also run.
        event.preventDefault();
        event.stopPropagation();
      }
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  function lock(message: string) {
    lockedRef.current = true;
    setBlocked(message);
  }

  /** Returns true when the account identity was lost and nothing may stay on screen. */
  function accountFailure(caught: unknown) {
    if (!account) return false;
    const status = (caught as { status?: number } | null)?.status;
    if (status === 401 || (caught instanceof Error && caught.name === "StudentAccountSessionUnavailable")) {
      lock("");
      activeActivityRef.current = null;
      setActivities([]); setDrafts({}); setOpenId(null);
      setError("Sua sessão mudou ou foi encerrada. O conteúdo e os rascunhos não salvos foram removidos desta tela. Volte ao catálogo e verifique sua conta.");
      return true;
    }
    if (status === 403 || status === 404) {
      lock("");
      activeActivityRef.current = null;
      setActivities([]); setDrafts({}); setOpenId(null);
      setError("A atividade não está mais autorizada. Respostas confirmadas permanecem no servidor; rascunhos não salvos foram removidos. Volte ao catálogo ou consulte Minhas entregas.");
      return true;
    }
    if (status === 409) {
      lock("Esta atividade não aceita alterações agora. Seus rascunhos continuam visíveis; consulte a situação ou feche.");
    }
    return false;
  }

  async function checkSituation() {
    const current = activeActivityRef.current;
    if (!current || busy) return;
    setBusy(true); setError("");
    try {
      await saveQueueRef.current.catch(() => undefined);
      const updated = (await client.list()).find((activity) => activity.id === current.id);
      if (!updated) return;
      if (updated.submissionStatus !== "IN_PROGRESS") {
        const server = draftsOf(updated);
        if (hasUnconfirmedDrafts(drafts, server) && !window.confirm("A tentativa já foi finalizada sem alguns rascunhos desta tela. Substituí-los pelas respostas registradas?")) return;
        setDrafts(server);
      }
      activeActivityRef.current = updated;
      setActivities([updated]);
      if (isExpired(updated)) {
        lock("Tempo encerrado. A finalização será feita pelo servidor com as respostas salvas.");
      } else {
        lockedRef.current = false;
        setBlocked("");
        setSaveState("idle");
      }
    } catch (caught) {
      if (!accountFailure(caught)) setError(caught instanceof Error ? caught.message : "Não foi possível consultar a situação.");
    } finally { setBusy(false); }
  }

  function receiveActivities(loaded: ParticipantActivity[]) {
    const current = activeActivityRef.current;
    if (current && current.submissionStatus !== "IN_PROGRESS") {
      activeActivityRef.current = loaded.find(activity => activity.id === current.id) ?? null;
    }
    setActivities(loaded);
  }

  function listFailed(caught: unknown) {
    if (!accountFailure(caught)) setError(caught instanceof Error ? caught.message : "Não foi possível carregar as atividades.");
  }

  async function load() {
    setBusy(true); setError("");
    try { receiveActivities(await client.list()); }
    catch (caught) { listFailed(caught); }
    finally { setBusy(false); }
  }

  // Effect callbacks read the current account context without restarting the list request.
  const onVisibleListLoaded = useEffectEvent((loaded: ParticipantActivity[]) => receiveActivities(loaded));
  const onVisibleListFailed = useEffectEvent((caught: unknown) => listFailed(caught));

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void client.list()
      .then((loaded) => { if (active) onVisibleListLoaded(loaded); }, (caught: unknown) => { if (active) onVisibleListFailed(caught); })
      .finally(() => { if (active) setListLoading(false); });
    return () => { active = false; };
  }, [client, visible]);

  const isAccount = !!account;
  const refreshAfterDeadline = useCallback(async () => {
    if (isAccount) {
      // The account GET never finalizes; keep drafts on screen and let the student check.
      lock("Tempo encerrado. Não é mais possível editar; o servidor finaliza com as respostas salvas.");
      return;
    }
    try {
      const loaded = await client.list();
      setActivities(loaded);
      const id = activeActivityRef.current?.id;
      const updated = loaded.find((activity) => activity.id === id);
      if (updated) {
        activeActivityRef.current = updated;
        if (updated.deadlineAt && updated.submissionStatus !== "IN_PROGRESS") {
          const restored: Record<string, string> = {};
          for (const question of updated.questions) restored["q:" + question.id] = existingValue(updated, question.id);
          restored.generic = contentValue(genericItem(updated)?.content);
          setDrafts(restored);
          setSaveState("saved");
          setError("Tempo encerrado. A tentativa foi finalizada com as respostas que o servidor havia salvado até o prazo. Rascunhos não salvos não foram enviados.");
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o status do prazo.");
    }
  }, [client, isAccount]);
  const onDeadlineExpired = useCallback(() => { void refreshAfterDeadline(); }, [refreshAfterDeadline]);

  const open = useMemo(() => activities.find((activity) => activity.id === openId) ?? null, [activities, openId]);

  function replaceActivity(next: ParticipantActivity) {
    if (activeActivityRef.current?.id === next.id) activeActivityRef.current = next;
    setActivities((current) => current.map((activity) => activity.id === next.id ? next : activity));
  }

  async function ensureStarted(activity: ParticipantActivity) {
    if (activity.submissionId) return activity;
    const next = await client.start(activity.id);
    replaceActivity(next);
    return next;
  }

  async function openActivity(activity: ParticipantActivity) {
    if (disabled) return;
    setBusy(true); setError("");
    try {
      const next = await ensureStarted(activity);
      const restored: Record<string, string> = {};
      for (const question of next.questions) restored[`q:${question.id}`] = existingValue(next, question.id);
      const generic = genericItem(next);
      restored.generic = contentValue(generic?.content);
      if (generic) setGenericKind(generic.kind);
      setDrafts(restored);
      activeActivityRef.current = next;
      lockedRef.current = !!account && isExpired(next);
      setBlocked(lockedRef.current ? "O prazo individual terminou. Esta tentativa está disponível apenas para consulta." : "");
      itemIdsRef.current = new Map();
      saveQueueRef.current = Promise.resolve();
      setQuestionIndex(0);
      setSaveState("idle");
      setSavedAt("");
      setOpenId(next.id);
    } catch (caught) {
      if (!accountFailure(caught)) setError(caught instanceof Error ? caught.message : "Não foi possível iniciar a atividade.");
    } finally { setBusy(false); }
  }

  async function saveQuestion(question: ParticipantQuestion, value: string): Promise<void> {
    if (!mountedRef.current) throw new Error("O contexto da atividade mudou.");
    const activity = activeActivityRef.current;
    if (lockedRef.current || !activity?.submissionId || activity.submissionStatus !== "IN_PROGRESS") {
      throw new Error("Esta atividade não aceita alterações.");
    }
    setSaveState("saving"); setError("");
    const key = "question:" + question.id;
    let itemId = activity.items.find((item) => item.questionId === question.id)?.id ?? itemIdsRef.current.get(key);
    if (!itemId) {
      itemId = secureId();
      itemIdsRef.current.set(key, itemId);
    }
    try {
      const next = await client.saveItem(
        activity.id, activity.submissionId,
        itemId,
        { kind: "QUESTION_RESPONSE", questionId: question.id, position: question.position, content: { value } },
      );
      replaceActivity(next);
      setSavedAt(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
      setSaveState("saved");
    } catch (caught) {
      setSaveState("error");
      if (!accountFailure(caught)) setError(caught instanceof Error ? caught.message : "Falha ao salvar sua resposta.");
      throw caught;
    }
  }

  async function saveGeneric(): Promise<void> {
    if (!mountedRef.current) throw new Error("O contexto da atividade mudou.");
    const activity = activeActivityRef.current;
    if (lockedRef.current || !activity?.submissionId || activity.submissionStatus !== "IN_PROGRESS") {
      throw new Error("Esta atividade não aceita alterações.");
    }
    const existing = genericItem(activity);
    let itemId = existing?.id ?? itemIdsRef.current.get("generic");
    if (!itemId) {
      itemId = secureId();
      itemIdsRef.current.set("generic", itemId);
    }
    try {
      const next = await client.saveItem(
        activity.id, activity.submissionId,
        itemId,
        { kind: genericKind, position: 1000, content: { value: drafts.generic ?? "" } },
      );
      replaceActivity(next);
      setSavedAt(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
    } catch (caught) {
      setSaveState("error");
      if (!accountFailure(caught)) setError(caught instanceof Error ? caught.message : "Falha ao salvar sua entrega complementar.");
      throw caught;
    }
  }

  function queueQuestionSave(question: ParticipantQuestion, value: string): Promise<void> {
    // Serialize writes to one attempt; a late response must never overwrite a newer answer.
    const pending = saveQueueRef.current.catch(() => undefined).then(() => saveQuestion(question, value));
    saveQueueRef.current = pending;
    return pending;
  }

  function registerPaste(itemId: string | null, characterCount: number) {
    if (lockedRef.current || !open?.submissionId || open.submissionStatus !== "IN_PROGRESS" || characterCount <= 0) return;
    void client.recordPaste(
      open.id,
      open.submissionId,
      itemId,
      characterCount,
    ).catch(() => undefined);
  }

  async function persistCurrentQuestion() {
    const activity = activeActivityRef.current;
    if (lockedRef.current || !activity || activity.submissionStatus !== "IN_PROGRESS") return;
    // An earlier autosave error can be retried from the unsaved draft below.
    await saveQueueRef.current.catch(() => undefined);
    const question = activity.questions[questionIndex];
    if (!question) return;
    await persistChangedQuestionDrafts(
      [question], drafts,
      (id) => existingValue(activeActivityRef.current ?? activity, id),
      saveQuestion,
    );
  }

  function dismissActivity() {
    setOpenId(null);
    activeActivityRef.current = null;
    account?.onClose();
  }

  /**
   * The single exit contract of an open activity, shared by the close button, "Fechar entrega"
   * and Escape, in the Arena and in the verified account: persist the current answer first; an
   * answer the server has not confirmed is discarded only after explicit confirmation;
   * cancelling keeps the activity open with every draft intact.
   */
  async function closeActivity() {
    if (busy || closingRef.current) return;
    closingRef.current = true;
    setBusy(true);
    try {
      await persistCurrentQuestion();
      const current = activeActivityRef.current;
      if (current && hasUnconfirmedDrafts(drafts, draftsOf(current))
        && !window.confirm("Há rascunhos não salvos. Fechar e descartá-los?")) return;
      dismissActivity();
    } catch (caught) {
      // A lost identity or authorization already removed the activity and explained why.
      if (!activeActivityRef.current) return;
      if (window.confirm("Não foi possível salvar. Fechar e descartar os rascunhos não salvos?")) {
        dismissActivity();
        return;
      }
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar antes de fechar.");
    } finally {
      closingRef.current = false;
      setBusy(false);
    }
  }

  useActivityRunnerModal({
    active: !!open && visible,
    busy,
    dialogRef: runnerDialogRef,
    menuRef: accessibilityMenuRef,
    returnFocusRef: runnerOpenerRef,
    onEscape: () => { void closeActivity(); },
  });

  async function goToQuestion(nextIndex: number) {
    if (!open || busy || nextIndex < 0 || nextIndex >= open.questions.length) return;
    setBusy(true);
    try {
      await persistCurrentQuestion();
      setQuestionIndex(nextIndex);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Salve sua resposta antes de avançar.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (lockedRef.current || !open?.submissionId || open.submissionStatus !== "IN_PROGRESS" || busy) return;
    if (!window.confirm("Enviar esta atividade? Depois do envio, esta tentativa deixa de aceitar alterações.")) return;
    setBusy(true); setError("");
    try {
      // Reconcile every draft with the last server response, including a failed option save.
      await saveQueueRef.current.catch(() => undefined);
      await persistChangedQuestionDrafts(
        open.questions, drafts,
        (id) => existingValue(activeActivityRef.current ?? open, id),
        saveQuestion,
      );
      const activity = activeActivityRef.current ?? open;
      if ((drafts.generic ?? "") !== contentValue(genericItem(activity)?.content)) await saveGeneric();
      if (!mountedRef.current || lockedRef.current) return;
      const next = await client.submit(open.id, open.submissionId);
      replaceActivity(next);
      setSaveState("saved");
    } catch (caught) {
      // Do not submit when even one pending write failed.
      setSaveState("error");
      if (accountFailure(caught)) return;
      // The submit may have been committed even if its response never arrived.
      if (account) lock("Não foi possível confirmar o envio. Consulte a situação antes de tentar novamente.");
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar todas as respostas. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const question = open?.questions[questionIndex] ?? null;
  const questionKey = question ? "q:" + question.id : "";
  const options = question ? optionsOf(question) : [];
  const editable = open?.submissionStatus === "IN_PROGRESS" && !blocked;
  const review = open ? studentActivityReview(open) : null;
  const total = open?.questions.length ?? 0;
  const isLast = questionIndex === total - 1;

  return <>
    {account && <button type="button" className={account.backClassName} disabled={busy} onClick={() => void closeActivity()}>Voltar ao catálogo</button>}
    <section className={styles.shell}>
    <header className={styles.head}>
      <div><span className={styles.kicker}>MINHAS ATIVIDADES</span><h2>{account ? "Realizar atividade" : "Entregas da turma"}</h2><p>Abra, continue e envie atividades sem sair da experiência do aluno.</p></div>
      <button type="button" className={styles.refresh} disabled={busy} onClick={() => void load()}>{busy ? "Atualizando..." : "↻ Atualizar"}</button>
    </header>

    {error && <div className={styles.error} role="alert">{error}</div>}

    <div className={styles.list}>
      {activities.map((activity) => <article className={`${styles.card} ${hasActivityUpdate(activity) ? styles.updatedCard : ""}`} key={activity.id}>
        <div className={styles.cardHead}>
          <div><h3>{activity.title}{hasActivityUpdate(activity) && <span className={styles.updateDot} role="img" aria-label="Atividade atualizada após o início da sua tentativa" title="Esta atividade foi atualizada após o início da sua tentativa" />}</h3><div className={styles.meta}><span>{activity.topic || "Atividade"}</span><span>{activity.points} XP previsto</span>{(!account || activity.submissionId) && <span>{activity.questions.length} questão(ões)</span>}{activity.timeLimitMinutes != null && <span>{activity.timeLimitMinutes} min após iniciar</span>}</div></div>
          <span className={styles.status}>{statusLabel(activity.submissionStatus)}</span>
        </div>
        <button type="button" className={`${styles.action} ${activity.submissionStatus === "NOT_STARTED" ? styles.primary : ""}`} disabled={disabled || busy} onClick={(event) => { runnerOpenerRef.current = event.currentTarget; void openActivity(activity); }}>
          {activity.submissionStatus === "NOT_STARTED" ? "Iniciar atividade" : activity.submissionStatus === "IN_PROGRESS" ? (account && isExpired(activity) ? "Visualizar tentativa" : "Continuar atividade") :studentActivityReview(activity)?.pendingMessage === null ? "Ver devolutiva" : "Visualizar entrega"}
        </button>

        {open?.id === activity.id && <div ref={runnerDialogRef} tabIndex={-1} className={styles.runner} role="dialog" aria-modal="true" aria-label={`Atividade ${open.title}`}>
            <header className={styles.runnerTop}>
              <div className={styles.runnerBrand}><span aria-hidden="true"><RamuviMark size={26} /></span><div><strong>RAMUVI</strong><small>{classroomName}</small></div></div>
              <div className={styles.runnerTitle}><span>ATIVIDADE</span><strong>{open.title}</strong></div>
              <div className={styles.mobileProgress}>
                <strong>{total ? `Questão ${questionIndex + 1} de ${total}` : "Atividade"}</strong>
                <div className={styles.runnerTrack} role="progressbar" aria-label="Progresso da atividade" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={total ? questionIndex + 1 : 0}><span style={{ width: `${total ? ((questionIndex + 1) / total) * 100 : 0}%` }} /></div>
              </div>
              <div className={styles.runnerActions}>
                <details ref={accessibilityMenuRef} className={styles.runnerAccessibility}>
                  <summary aria-label="Acessibilidade" title="Ajustar acessibilidade">
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="4" r="2" />
                      <path d="M4 9h16M12 9v5M12 14l-5 7M12 14l5 7" />
                    </svg>
                  </summary>
                  <div className={styles.runnerAccessibilityPanel} role="group" aria-label="Opções de acessibilidade da atividade">
                    <strong className={styles.runnerAccessibilityTitle}>Aparência e acessibilidade</strong>
                    <StudentAccessibilityControls settingsPage />
                  </div>
                </details>
                <DialogCloseButton className={styles.runnerClose} onClick={() => void closeActivity()} label="Fechar atividade" />
              </div>
            </header>

            <main ref={runnerMainRef} className={styles.runnerMain}>
              <div className={styles.runnerProgress}>
                <div><strong>{questionIndex + 1}</strong><span>/ {total}</span></div>
                <div className={styles.runnerTrack}><span style={{ width: `${total ? ((questionIndex + 1) / total) * 100 : 0}%` }} /></div>
                {open.deadlineAt && open.serverNow && open.submissionStatus === "IN_PROGRESS"
                  ? <ParticipantDeadlineTimer deadlineAt={open.deadlineAt} serverNow={open.serverNow} onExpire={onDeadlineExpired} />
                  : open.deadlineAt && open.submittedAt && <small>Prazo finalizado</small>}
                <small className={styles.saveState} role="status" aria-live="polite">{!editable ? (blocked ? "Somente leitura" : statusLabel(open.submissionStatus)) :saveState === "saving" ? "Salvando…" : saveState === "error" ? "Falha ao salvar" : saveState === "saved" ? `✓ Salvo${savedAt ? ` às ${savedAt}` : ""}` : "✓ Autosave ativo"}</small>
              </div>

              {error && <div className={styles.runnerError} role="alert">{error} Sua atividade permanece aberta para tentar novamente.</div>}
              {blocked && <div className={styles.runnerError} role="alert">{blocked} <button type="button" className={styles.runnerRefreshReview} disabled={busy} onClick={() => void checkSituation()}>Consultar situação</button></div>}
              {review && <section className={styles.runnerReview} aria-label="Devolutiva da atividade">
                <strong>{review.title}</strong>
                {review.publishedScore && <p>Nota publicada: <strong>{review.publishedScore.awardedPoints.toLocaleString("pt-BR")} / {review.publishedScore.maxPoints.toLocaleString("pt-BR")}</strong> pontos{review.publishedScore.revisedAt && <small> · Nota atualizada após revisão do gabarito em {new Date(review.publishedScore.revisedAt).toLocaleDateString("pt-BR")}</small>}</p>}
                <p>Suas respostas foram registradas e podem ser consultadas abaixo, mas não podem mais ser alteradas.</p>
                {review.publishedFeedback
                  ? <div className={styles.runnerPublishedFeedback}><strong>Feedback publicado pelo professor</strong><p>{review.publishedFeedback}</p></div>
                  : review.pendingMessage && <p className={styles.runnerReviewPending}>{review.pendingMessage}</p>}
                <button type="button" className={styles.runnerRefreshReview} disabled={busy} onClick={() => void load()}>
                  {busy ? "Atualizando..." : "Atualizar devolutiva"}
                </button>
              </section>}
              {question ? <section className={styles.runnerQuestion}>
                <div className={styles.questionLabel}>QUESTÃO {String(questionIndex + 1).padStart(2, "0")}</div>
                <p className={styles.runnerStatement}>{question.statement}</p>
                {question.code && <figure className={styles.runnerCodeBlock}>{question.language && <figcaption>{question.language}</figcaption>}<pre className={styles.runnerCode}><code data-language={question.language || undefined}>{question.code}</code></pre></figure>}
                {question.type === "TRUE_FALSE" && !options.length ? <p role="status">Não foi possível carregar as opções de verdadeiro ou falso. Atualize a atividade.</p> : options.length ? <div className={styles.runnerOptions} role="radiogroup" aria-label={`Alternativas da questão ${String(questionIndex + 1).padStart(2, "0")}`}>{options.map((option, index) => <label className={`${styles.runnerOption} ${question.type === "TRUE_FALSE" ? styles.booleanOption : ""} ${(drafts[questionKey] ?? "") === option.id ? styles.selectedOption : ""}`} key={option.id}><input type="radio" name={questionKey} value={option.id} checked={(drafts[questionKey] ?? "") === option.id} disabled={!editable || busy} onChange={(event) => { const value = event.target.value; setDrafts((current) => ({ ...current, [questionKey]: value })); void queueQuestionSave(question, value).catch(() => undefined); }} />{question.type !== "TRUE_FALSE" && <b aria-hidden="true">{String.fromCharCode(65 + index)}</b>}<span>{option.text}</span></label>)}</div> : <label className={styles.runnerField}><span>Sua resposta</span><textarea value={drafts[questionKey] ?? ""} readOnly={!!blocked} disabled={(!editable && !blocked) || busy} onChange={(event) => setDrafts((current) => ({ ...current, [questionKey]: event.target.value }))} onBlur={() => {
                  if (question && editable && (drafts[questionKey] ?? "") !== existingValue(activeActivityRef.current ?? open, question.id)) {
                    void queueQuestionSave(question, drafts[questionKey] ?? "").catch(() => undefined);
                  }
                }} onPaste={(event) => registerPaste(open.items.find((item) => item.questionId === question.id)?.id ?? null, event.clipboardData.getData("text").length)} placeholder="Digite sua resposta..." /></label>}
                {question.type === "TRUE_FALSE" && drafts[questionKey] && !options.some(option => option.id === drafts[questionKey]) && <p className={styles.legacyResponse}>Resposta registrada anteriormente: {drafts[questionKey]}{editable ? " — selecione Verdadeiro ou Falso para atualizar." : ""}</p>}
              </section> : <div className={styles.empty}>Esta atividade não possui questões objetivas. Use a entrega complementar quando solicitada.</div>}
            </main>

            <footer className={styles.runnerFooter}>
              <button type="button" className={styles.runnerSecondary} disabled={busy || questionIndex === 0} onClick={() => void goToQuestion(questionIndex - 1)}>← Anterior</button>
              <span aria-hidden="true" />
              {!isLast ? <button type="button" className={styles.runnerPrimary} disabled={busy} onClick={() => void goToQuestion(questionIndex + 1)}>Próxima →</button> : editable ? <button type="button" className={styles.runnerPrimary} disabled={busy} onClick={() => void submit()}>{busy ? "Salvando..." : "Enviar atividade"}</button> : <button type="button" className={styles.runnerPrimary} disabled={busy} onClick={() => void closeActivity()}>Fechar entrega</button>}
            </footer>
          </div>}

      </article>)}
      {!activities.length && !busy && !error && <div className={styles.empty}>{account ? "Atividade indisponível." : "Nenhuma atividade disponível nesta turma."}</div>}
    </div>
  </section></>;
}
