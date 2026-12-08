"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  fetchStudentOidcProviders,
  beginStudentOidcLogin,
  fetchStudentOidcSession,
  fetchStudentClassrooms,
  acceptClassroomLink,
  clearPendingJoinLink,
  ClassroomLinkError,
  fetchOwnJoinRequests,
  joinResultMessage,
  previewClassroomLink,
  rememberPendingJoinLink,
  type ClaimedEnrollment,
  type ClassroomLinkErrorKind,
  type ClassroomLinkPreview,
  type StudentActiveClassroom,
  logoutStudentOidc,
  leaveStudentAccountMode,
  type StudentOidcProvider,
  type StudentOidcSession,
} from "@/lib/student-oidc-api";
import RamuviLockup from "@/components/brand/RamuviLockup";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import LegalLinks from "@/components/legal/LegalLinks";
import { BRAND, ENTRY_ROUTES } from "@/lib/brand";
import styles from "./student-account.module.css";
import { studyDeviceClaims } from "@/lib/study-api";
import { shouldOpenStudyAfterJoin } from "@/lib/learn-home-state";
import { joinPreviewCopy, refusedRequests, studentAccessView, type StudentAccessView } from "@/lib/student-access-view";
import { useOwnJoinRequests } from "./useOwnJoinRequests";
import { IndividualInviteForm, JoinLinkEntryForm } from "./StudentJoinForms";

type Props = {
  session: StudentOidcSession | null;
  initialPendingJoinLink: string | null;
  sessionUnavailable: boolean;
  signedOut: boolean;
  sessionError: string;
  oidcError: boolean;
  onBackToStudies: () => void;
  onSessionChange: (session: StudentOidcSession | null) => void;
  /** R-11: effective membership with a linked student opens the study dashboard directly. */
  onJoinedStudy: (session: StudentOidcSession, message: string) => void;
  onLogout: () => void;
};

type LinkFailure = { message: string; retryable: boolean; kind: ClassroomLinkErrorKind };

const TITLES: Record<StudentAccessView["kind"], string> = {
  guest: "Acesse sua conta",
  "confirm-join": "Confirme sua turma",
  joined: "Matrícula vinculada",
  "request-pending": "Pedido enviado ao professor",
  "join-classroom": "Entre na sua turma",
};

/**
 * /learn entry for students (R-10): one focused task per screen — sign in, confirm the
 * classroom, follow a pending request, or paste a link. Account details, classrooms and
 * preferences live in /learn/conta. This component never grants study access by itself.
 */
export default function StudentAccountAccess({ session, initialPendingJoinLink, sessionUnavailable, signedOut, sessionError, oidcError, onBackToStudies, onSessionChange, onJoinedStudy, onLogout }: Props) {
  const router = useRouter();
  const hasDeviceClaim = studyDeviceClaims().length > 0;
  const accountKey = session?.accountId ?? null;
  const accountRef = useRef<string | null>(accountKey);
  useEffect(() => { accountRef.current = accountKey; }, [accountKey]);

  const [providers, setProviders] = useState<StudentOidcProvider[]>([]);
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Keyed by account: a different (or no) account derives "not loaded" instead of stale data.
  const [classroomState, setClassroomState] = useState<{ owner: string; items: StudentActiveClassroom[] | null } | null>(null);
  const classrooms = classroomState && classroomState.owner === accountKey ? classroomState.items : undefined;
  const setClassrooms = useCallback((items: StudentActiveClassroom[] | null) => {
    if (accountRef.current) setClassroomState({ owner: accountRef.current, items });
  }, []);
  const [claimSuccess, setClaimSuccess] = useState("");
  // ADR-0074: a join link is shown for explicit confirmation; never accepted silently.
  // LearnEntry captures the fragment during its asynchronous session check,
  // outside render. Local confirmation state never writes history during render.
  const [pendingLink, setPendingLink] = useState<string | null>(initialPendingJoinLink);
  const [linkPreview, setLinkPreview] = useState<ClassroomLinkPreview | null>(null);
  const [linkError, setLinkError] = useState<LinkFailure | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const previewRequest = useRef(0);
  const invalidatePreview = useCallback(() => { previewRequest.current++; }, []);
  const [joinStatus, setJoinStatus] = useState("");

  const handleApproved = useCallback(async (message: string, owner: string) => {
    try {
      const current = await fetchStudentOidcSession();
      if (accountRef.current !== owner || !current || current.accountId !== owner) return;
      if (current.studentId) {
        onJoinedStudy(current, message);
        return;
      }
      onSessionChange(current);
      setClassrooms(await fetchStudentClassrooms());
    } catch {
      if (accountRef.current === owner) {
        setError("Seu pedido foi aprovado, mas não foi possível atualizar suas turmas agora. Recarregue a página.");
      }
    }
  }, [onJoinedStudy, onSessionChange, setClassrooms]);
  const own = useOwnJoinRequests(accountKey, (message, owner) => { void handleApproved(message, owner); });

  const view = studentAccessView({ session, pendingLink, requests: own.requests, claimSucceeded: Boolean(claimSuccess) });
  const linked = Boolean(session?.studentId);
  const title = view.kind === "confirm-join" && !linkPreview && !linkError
    ? "Verificando sua turma"
    : view.kind === "join-classroom" && linked ? "Entrar em outra turma" : TITLES[view.kind];

  // Keyboard and screen-reader users land on the new step when the screen changes.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousView = useRef(view.kind);
  useEffect(() => {
    if (previousView.current === view.kind) return;
    previousView.current = view.kind;
    headingRef.current?.focus();
  }, [view.kind]);

  // R-25: provider list only matters before sign-in; it is not requested for a session.
  const needsProviders = !session;
  const providersLoading = needsProviders && !providersLoaded;
  useEffect(() => {
    if (!needsProviders || providersLoaded) return;
    let active = true;
    void fetchStudentOidcProviders()
      .then((items) => { if (active) setProviders(items); })
      .catch(() => { if (active) setError("Não foi possível consultar os provedores de acesso."); })
      .finally(() => { if (active) setProvidersLoaded(true); });
    return () => { active = false; };
  }, [needsProviders, providersLoaded]);

  // R-25: memberships load once per verified account, not on every session object refresh.
  useEffect(() => {
    if (!accountKey) return;
    let active = true;
    void fetchStudentClassrooms()
      .then((items) => { if (active && accountRef.current === accountKey) setClassroomState({ owner: accountKey, items }); })
      .catch(() => { if (active) setError("Não foi possível consultar suas turmas."); });
    return () => { active = false; };
  }, [accountKey]);

  // The preview (which reveals the classroom) requires a session and runs once per account and
  // link, not on every session object refresh. Its "checking" state starts in the same render
  // that observes a new account/link pair, so the previous preview or error is never shown.
  const previewKey = accountKey && pendingLink ? `${accountKey}\n${pendingLink}` : null;
  const [previewStartedFor, setPreviewStartedFor] = useState<string | null>(null);
  if (previewStartedFor !== previewKey) {
    setPreviewStartedFor(previewKey);
    if (previewKey) {
      setLinkBusy(true);
      setLinkError(null);
      setLinkPreview(null);
    }
  }

  function linkFailure(caught: unknown) {
    setLinkError(caught instanceof ClassroomLinkError
      ? { message: caught.message, retryable: caught.retryable, kind: caught.kind }
      : { message: "Não foi possível usar o link de ingresso.", retryable: true, kind: "network" });
  }

  function previewLoaded(preview: ClassroomLinkPreview) {
    setLinkBusy(false);
    // A verified existing membership is a read-only reentry, not a new enrollment.
    if (preview.alreadyMember && session?.studentId) {
      discardLink();
      onJoinedStudy(session, "");
      return;
    }
    setLinkPreview(preview);
  }

  function previewFailed(caught: unknown) {
    setLinkBusy(false);
    linkFailure(caught);
    // R-17: an unusable link is not kept for a later retry; the student asks for a new one.
    if (!(caught instanceof ClassroomLinkError && caught.retryable)) clearPendingJoinLink();
  }

  // Effect callbacks read the current session and parent callbacks without restarting the preview.
  const onPreviewLoaded = useEffectEvent((preview: ClassroomLinkPreview) => previewLoaded(preview));
  const onPreviewFailed = useEffectEvent((caught: unknown) => previewFailed(caught));

  useEffect(() => {
    if (!accountKey || !pendingLink) return;
    const request = ++previewRequest.current;
    const isCurrent = () => previewRequest.current === request && accountRef.current === accountKey;
    void previewClassroomLink(pendingLink).then(
      (preview) => { if (isCurrent()) onPreviewLoaded(preview); },
      (caught: unknown) => { if (isCurrent()) onPreviewFailed(caught); },
    );
    return invalidatePreview;
  }, [accountKey, pendingLink, invalidatePreview]);

  /** Explicit retry from the error state (same request rules as the automatic preview). */
  async function loadPreview(token: string) {
    const owner = session?.accountId;
    if (!owner) return;
    const request = ++previewRequest.current;
    const isCurrent = () => previewRequest.current === request && accountRef.current === owner;
    setLinkBusy(true);
    setLinkError(null);
    setLinkPreview(null);
    try {
      const preview = await previewClassroomLink(token);
      if (isCurrent()) previewLoaded(preview);
    } catch (caught) {
      if (isCurrent()) previewFailed(caught);
    }
  }

  function discardLink() {
    invalidatePreview();
    clearPendingJoinLink();
    setPendingLink(null);
    setLinkPreview(null);
    setLinkError(null);
  }

  function dismissJoin() {
    discardLink();
    if (session?.studentId) onJoinedStudy(session, "");
  }

  async function confirmJoin() {
    if (!pendingLink || linkBusy) return;
    setLinkBusy(true);
    setLinkError(null);
    setClaimSuccess("");
    try {
      // The accept mutation must be handled separately from the read-only refresh.
      // A successful POST is never retried just because the subsequent GETs fail.
      let result;
      try {
        result = await acceptClassroomLink(pendingLink);
      } catch (caught) {
        linkFailure(caught);
        // The pending link stays saved only when retrying the POST is safe.
        if (!(caught instanceof ClassroomLinkError && caught.retryable)) clearPendingJoinLink();
        return;
      }
      const message = joinResultMessage(result);
      // Commit locally at the same boundary as the successful server-side mutation.
      // Never keep a usable token that could send another acceptance.
      discardLink();
      setJoinStatus(message);
      try {
        const [current, memberships, requests] = await Promise.all([
          fetchStudentOidcSession(), fetchStudentClassrooms(), fetchOwnJoinRequests(),
        ]);
        if (current && shouldOpenStudyAfterJoin(result, current)) {
          onJoinedStudy(current, message);
          return;
        }
        setClassrooms(memberships);
        own.replaceRequests(requests);
        onSessionChange(current);
      } catch {
        setError("Seu ingresso foi registrado, mas não foi possível atualizar suas turmas agora. Recarregue a página para consultar o resultado.");
      }
    } finally {
      setLinkBusy(false);
    }
  }

  function openPastedLink(token: string) {
    invalidatePreview();
    rememberPendingJoinLink(token);
    setJoinStatus("");
    setPendingLink(token);
  }

  async function handleClaimed(redeemed: ClaimedEnrollment) {
    setError(null);
    const [current, memberships] = await Promise.all([fetchStudentOidcSession(), fetchStudentClassrooms()]);
    setClaimSuccess(`Convite confirmado para a turma ${redeemed.classroomName}.`);
    setClassrooms(memberships);
    onSessionChange(current);
  }

  async function leave() {
    setBusy(true);
    setError(null);
    try {
      await logoutStudentOidc();
      onLogout();
      setClaimSuccess("");
      setJoinStatus("");
      own.replaceRequests([]);
      own.setNotice("");
      discardLink();
    } catch {
      setError("Não foi possível sair. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const refused = refusedRequests(own.requests);
  const copy = linkPreview ? joinPreviewCopy(linkPreview) : null;
  // A refused/unusable link replaces the preview: confirming again could only fail.
  const linkBlocked = linkError?.kind === "invalid" || linkError?.kind === "refused";
  const dismissLabel = linkError && !linkError.retryable
    ? (linkError.kind === "session" || linkError.kind === "disabled" ? "Fechar" : "Usar outro link")
    : linkPreview?.alreadyMember || linkPreview?.pendingRequest ? "Fechar" : "Cancelar";

  return (
    <main className={styles.shell}>
      <section className={styles.card} aria-labelledby="student-login-title" data-view={view.kind}>
        <p className={styles.brand}>{session ? <RamuviLockup environment="learn" className="login-brand-lockup" /> : <Link href={ENTRY_ROUTES.landing} prefetch={false} className="login-brand-home" aria-label={`Voltar para a ${BRAND.name}`}><RamuviLockup environment="learn" className="login-brand-lockup" /></Link>}</p>
        {session && !linked && view.kind !== "joined" && <ol className={styles.steps} aria-label="Etapas do primeiro acesso">
          <li data-state="done">Conta conectada</li>
          <li data-state={view.kind === "request-pending" ? "waiting" : "current"} aria-current="step">
            {view.kind === "request-pending" ? "Aprovação do professor" : "Entrar na turma"}
          </li>
          <li>Estudar</li>
        </ol>}
        <h1 id="student-login-title" ref={headingRef} tabIndex={-1}>{title}</h1>

        {oidcError && <p role="alert" className={styles.error}>
          O provedor não concluiu a autenticação. Confira sua conta e tente novamente.
        </p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {sessionError && <p role="alert" className={styles.error}>{sessionError}</p>}
        {signedOut && <p role="status" className={styles.success}>Você saiu da sua conta com segurança.</p>}
        {sessionUnavailable && !signedOut && <p role="alert" className={styles.error}>
          Sua sessão de conta foi encerrada ou revogada. Entre novamente ou escolha explicitamente o acesso por código.
        </p>}
        {sessionUnavailable && (
          <button type="button" className={styles.secondary} onClick={() => {
            leaveStudentAccountMode();
            router.push("/learn/journeys");
          }}>
            Continuar explicitamente com acesso por código
          </button>
        )}
        {/* R-06: decisions observed by the automatic refresh, announced politely on every step. */}
        {session && <p role="status" aria-live="polite" className={own.notice ? styles.success : styles.liveEmpty}
          data-testid="join-request-notice">{own.notice}</p>}

        {view.kind === "guest" && <>
          <p className={styles.description}>
            Entre com sua conta para acessar seus estudos. Se o professor enviou um link de ingresso, você confirma a turma logo depois.
          </p>
          {providersLoading ? (
            <p role="status">Consultando opções de acesso...</p>
          ) : providers.length ? (
            <>
            {/* R-18: the captured link stays in sessionStorage; nothing about the classroom is shown before login. */}
            {pendingLink && <p role="status" className={styles.notice}>
              Você recebeu um convite. Entre com sua conta para continuar.
            </p>}
            <nav aria-label="Provedores de identidade" className={styles.actions}>
              {providers.map((provider) => (
                <a className={styles.primary} href={provider.path} key={provider.id} onClick={beginStudentOidcLogin}>
                  Continuar com {provider.name}
                </a>
              ))}
            </nav>
            </>
          ) : (
            <p className={styles.notice} role="status">
              O acesso por conta ainda não foi habilitado nesta instalação. Você pode participar de uma aula com o código informado pelo professor.
            </p>
          )}
        </>}

        {view.kind === "confirm-join" && <section className={styles.step} aria-labelledby="student-login-title" aria-busy={linkBusy || undefined}>
          {linkBusy && !linkPreview && !linkError && <p role="status">Conferindo o link...</p>}
          {copy && !linkBlocked && <div className={copy.tone === "warning" ? styles.warningBox : styles.previewBox} role="status">
            <p className={styles.previewHeadline}>{copy.headline}</p>
            <p>{copy.detail}</p>
          </div>}
          {linkError && <div role="alert" className={linkError.kind === "invalid" ? styles.warningBox : undefined}>
            {linkError.kind === "invalid" && <p className={styles.previewHeadline}>Peça um novo link ao professor</p>}
            <p className={styles.error}>{linkError.message}</p>
          </div>}
          {copy?.canConfirm && !linkBlocked && (
            <button type="button" className={styles.primary} disabled={linkBusy} onClick={() => { void confirmJoin(); }}>
              {linkBusy ? "Entrando..." : copy.confirmLabel}
            </button>
          )}
          {linkError?.retryable && (
            <button type="button" className={styles.secondary} disabled={linkBusy}
              onClick={() => { if (linkPreview) void confirmJoin(); else if (pendingLink) void loadPreview(pendingLink); }}>
              Tentar novamente
            </button>
          )}
          <button type="button" className={styles.secondary} disabled={linkBusy} onClick={dismissJoin}>
            {dismissLabel}
          </button>
        </section>}

        {view.kind === "joined" && <section className={styles.step} aria-labelledby="student-login-title">
          <p role="status" className={styles.success}>{claimSuccess}</p>
          {classrooms && classrooms.length > 0 && <ul className={styles.classroomList} aria-label="Turmas desta conta">
            {classrooms.map((classroom) => <li key={classroom.enrollmentId}><strong>{classroom.classroomName}</strong></li>)}
          </ul>}
          <Link prefetch={false} className={styles.primary} href="/learn" onClick={onBackToStudies}>Ir para meu espaço de estudo</Link>
        </section>}

        {view.kind === "request-pending" && <section className={styles.step} aria-labelledby="student-login-title">
          {joinStatus && <p role="status" className={styles.success}>{joinStatus}</p>}
          <p className={styles.description}>Assim que o professor aprovar, seu espaço de estudo abre por aqui. Você pode fechar esta página e voltar depois.</p>
          <ul className={styles.classroomList} aria-label="Pedidos aguardando o professor">
            {view.pending.map((item) => (
              <li key={item.requestId}>
                <strong>{item.classroomName}</strong>
                <small>Aguardando o professor. Nada foi vinculado ainda.</small>
              </li>
            ))}
          </ul>
          {own.autoRefreshing && <p className={styles.inviteHelp}>
            Esta página confere a resposta do professor automaticamente enquanto estiver aberta.
          </p>}
          {linked && <Link prefetch={false} className={styles.secondaryLink} href="/learn" onClick={onBackToStudies}>Voltar ao meu espaço de estudo</Link>}
        </section>}

        {view.kind === "join-classroom" && <section className={styles.step} aria-labelledby="student-login-title">
          {joinStatus && <p role="status" className={styles.success}>{joinStatus}</p>}
          <p className={styles.description}>
            {linked
              ? "Abra o link de ingresso da nova turma ou cole-o abaixo. Você confirma a turma antes de entrar."
              : "Conta verificada. Abra o link de ingresso da turma enviado pelo professor ou cole-o abaixo."}
          </p>
          {refused.length > 0 && <ul className={styles.classroomList} aria-label="Pedidos recusados">
            {refused.map((item) => (
              <li key={item.requestId}>
                <strong>{item.classroomName}</strong>
                <small>Recusado pelo professor. Fale com ele ou peça um novo link.</small>
              </li>
            ))}
          </ul>}
          {classrooms === undefined ? <p role="status">Carregando...</p> : classrooms === null
            ? <p className={styles.notice}>O vínculo de matrícula ainda não foi habilitado nesta instalação.</p>
            : <>
              <JoinLinkEntryForm onToken={openPastedLink} />
              <IndividualInviteForm onClaimed={handleClaimed} />
            </>}
          {linked && <Link prefetch={false} className={styles.secondaryLink} href="/learn" onClick={onBackToStudies}>Voltar ao meu espaço de estudo</Link>}
        </section>}

        {session && <p className={styles.signedInAs}>
          Conectado{session.displayName ? <> como <strong>{session.displayName}</strong></> : " com sua conta"}.
        </p>}
        <div className={styles.footer}>
          {!session && <Link prefetch={false} href={ENTRY_ROUTES.teach}>Sou professor · Acessar Teach</Link>}
          {session && <Link prefetch={false} href="/learn/conta">Gerenciar minha conta</Link>}
          <Link prefetch={false} href={ENTRY_ROUTES.liveJoin}>Participar de uma sessão com código</Link>
          {!session && hasDeviceClaim && !sessionUnavailable && <Link prefetch={false} href="/learn/journeys">Acessar Jornadas com código</Link>}
          {session && <button type="button" className={styles.linkButton} onClick={() => { void leave(); }} disabled={busy}>
            {busy ? "Encerrando..." : "Sair desta conta"}
          </button>}
        </div>
      </section>
      <div className="login-footer">{!session && <Link href={ENTRY_ROUTES.landing} prefetch={false} className="login-home-link"><InterfaceSymbol icon="home" size={16} /> Página inicial</Link>}<LegalLinks className={styles.legal} /></div>
    </main>
  );
}
