"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSearchParams } from "next/navigation";
import StudyShell from "@/components/study/StudyShell";
import StudentAccountAccess from "@/components/student/StudentAccountAccess";
import MemberLiveClasses from "@/components/study/MemberLiveClasses";
import { consumeShareResume } from "@/lib/student-library-api";
import { captureJoinLinkFromLocation, fetchStudentClassrooms, fetchStudentOidcSession, StudentAccountSessionUnavailable, studentAccountWasSignedOut, type StudentActiveClassroom, type StudentOidcSession } from "@/lib/student-oidc-api";
import { fetchStudyJourneyCatalog, type MultiClassroomJourneySummary } from "@/lib/study-api";
import { learnEmptyState, progressBarAttributes, type LearnEmptyState } from "@/lib/learn-home-state";
import styles from "@/components/study/study.module.css";

function learnerDescription(description: string | null | undefined) {
  if (!description) return "";
  const normalized = description.trim().toLowerCase();
  if ([
    "estrutura preservada a partir do markdown fornecido.",
    "estrutura preservada a partir do texto fornecido.",
    "estrutura preservada a partir do notion fornecido.",
  ].includes(normalized)) return "";
  return description.trim();
}


/** R-03: explains an empty dashboard from the account's classrooms, never masking a failed lookup. */
function EmptyStudyState({ state, onRetry }: { state: LearnEmptyState; onRetry: () => void }) {
  switch (state.kind) {
    case "loading":
      return <div className={styles.empty} role="status"><strong>Verificando suas turmas…</strong></div>;
    case "unknown-error":
      return <div className={styles.error} role="alert"><strong>Não foi possível verificar suas turmas.</strong><p>Suas Jornadas podem não estar aparecendo enquanto isso não for resolvido.</p>
        <button type="button" className={styles.button} onClick={onRetry}>Verificar turmas novamente</button></div>;
    case "no-classrooms":
      return <div className={styles.empty}><strong>Você ainda não participa de nenhuma turma.</strong><p>Abra o link de ingresso enviado pelo professor. <Link href="/learn/conta#entrar-em-turma">Entrar em uma turma</Link></p></div>;
    case "study-blocked":
      return <div className={styles.empty}><strong>Acesso aos estudos ainda não liberado.</strong>
        <p>O professor ainda não liberou o acesso a estudos {state.blockedClassroomNames.length === 1 ? "da turma" : "das turmas"} {state.blockedClassroomNames.join(", ")}. Quando liberar, as Jornadas disponíveis aparecerão aqui.</p>
        {state.hasEnabledClassrooms && <p>Nas demais turmas, ainda não há Jornadas disponíveis para você.</p>}</div>;
    case "no-available-journeys":
      return <div className={styles.empty}><strong>Nenhuma Jornada disponível no momento.</strong><p>O acesso a estudos das suas turmas está liberado. Quando houver Jornadas disponíveis para você, elas aparecerão aqui.</p></div>;
    case "unknown":
      return <div className={styles.empty}><strong>Seu espaço de estudo ainda está vazio.</strong><p>Quando uma jornada for publicada em uma das suas turmas, ela aparecerá aqui.</p></div>;
  }
}

function StudyDashboard({ session, notice }: { session: StudentOidcSession; notice?: string }) {
  const [journeys, setJourneys] = useState<MultiClassroomJourneySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [journeyRetry, setJourneyRetry] = useState(0);
  // undefined = not loaded yet; null = listing unavailable (switch OFF or not in ACCOUNT mode).
  const [classrooms, setClassrooms] = useState<StudentActiveClassroom[] | null | undefined>(undefined);
  const [classroomsFailed, setClassroomsFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchStudyJourneyCatalog()
      .then((catalog) => {
        if (!active) return;
        setJourneys(catalog.journeys);
        // Only an authenticated account explains classroom access; DEVICE claims are never consulted here.
        if (catalog.mode !== "ACCOUNT" || catalog.journeys.length > 0) { setClassrooms(null); return; }
        void fetchStudentClassrooms()
          .then((items) => { if (active) setClassrooms(items); })
          .catch(() => { if (active) setClassroomsFailed(true); });
      })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Não foi possível recuperar seu espaço de estudo."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [journeyRetry]);

  function retryJourneys() {
    setLoading(true);
    setError("");
    setClassrooms(undefined);
    setClassroomsFailed(false);
    setJourneyRetry((value) => value + 1);
  }

  const current = useMemo(() => journeys.find((journey) => journey.started && journey.progress.percent < 100)
    ?? journeys.find((journey) => journey.progress.percent < 100)
    ?? null, [journeys]);
  const others = current ? journeys.filter((journey) => journey.id !== current.id) : journeys;
  const currentProgress = current ? progressBarAttributes(current.progress.percent, `Progresso da jornada ${current.title}`) : null;

  return <>
    <p className={styles.eyebrow}>Seu espaço de estudo</p>
    {session.displayName && <p className={styles.lead}>Olá, {session.displayName}.</p>}
    <h1 className={styles.title}>{journeys.length ? "Continue de onde parou." : "Seu espaço de estudo"}</h1>
    <p className={styles.lead}>Retome seus estudos, acompanhe o progresso e acesse rapidamente o próximo conteúdo.</p>

    {notice && <p className={styles.lead} role="status">{notice}</p>}
    <MemberLiveClasses />
    <nav className={styles.studyQuickActions} aria-label="O que você quer fazer?">
      <Link href="/learn/live"><strong>Participar da sessão da Arena</strong><span>Participe da sessão e acompanhe materiais e atividades liberadas pelo professor.</span></Link>
      <Link href="/learn/journeys"><strong>Estudar no meu ritmo</strong><span>Acesse as jornadas e continue de onde parou.</span></Link>
    </nav>
    {loading && <div className={`${styles.hero} ${styles.skeleton}`}><h2>Carregando seus estudos…</h2><p className={styles.muted}>Recuperando jornadas e progresso.</p></div>}
    {!loading && error && <div className={styles.error} role="alert">
      <strong>Não foi possível abrir seu espaço de estudo.</strong>
      <p>{error}</p>
      <button type="button" className={styles.button} onClick={retryJourneys}>Tentar novamente</button>
      <Link href="/join" className={styles.errorSecondary}>Participar de uma sessão com código</Link>
    </div>}
    {!loading && !error && !current && journeys.length === 0 && <EmptyStudyState state={learnEmptyState(classrooms, classroomsFailed)} onRetry={retryJourneys} />}
    {!loading && !error && !current && journeys.length > 0 && <div className={styles.empty}><strong>Você está em dia.</strong><p>Todas as jornadas disponíveis foram concluídas. <Link href="/learn/journeys">Ver jornadas concluídas</Link></p></div>}


    {current && <section className={styles.hero} aria-labelledby="continue-title">
      <div className={styles.heroTop}><div><p className={styles.eyebrow}>Jornada em andamento</p><h2 id="continue-title">{current.title}</h2>{learnerDescription(current.description) && <p className={styles.muted}>{learnerDescription(current.description)}</p>}{current.currentContentTitle && <p className={styles.current}>Próximo conteúdo<strong>{current.currentContentTitle}</strong></p>}</div>
      <Link className={styles.button} href={current.currentContentId ? `/learn/journeys/${current.id}/content/${current.currentContentId}` : `/learn/journeys/${current.id}`}>{current.started ? "Continuar" : "Começar"}</Link></div>
      <div className={styles.progress} {...currentProgress}><span style={{ width: `${currentProgress?.["aria-valuenow"] ?? 0}%` }} /></div>
      <div className={styles.progressMeta}><span>{current.progress.completedContents} de {current.progress.totalContents} conteúdos</span><strong>{current.progress.percent}%</strong></div>
    </section>}

    {!loading && !error && others.filter(j=>j.progress.percent<100).length > 0 && <section className={styles.section}><div className={styles.sectionHead}><h2>Em andamento</h2><Link href="/learn/journeys" className={styles.sectionLink}>Ver todas</Link></div><div className={styles.list}>{others.filter(j=>j.progress.percent<100).slice(0,3).map((journey) => <Link key={journey.id} href={`/learn/journeys/${journey.id}`} className={styles.card}><div><h3>{journey.title}</h3><p>{journey.progress.percent === 100 ? "Jornada concluída" : journey.currentContentTitle ? `${journey.started ? "Continuar" : "Começar"} em ${journey.currentContentTitle}` : journey.description || "Jornada de estudo"}</p></div><span className={styles.percent}>{journey.progress.percent}%</span></Link>)}</div></section>}
  </>;
}


/**
 * /learn is the student entry: focused access steps (StudentAccountAccess) or the study
 * dashboard at the same URL. Account management lives in /learn/conta (R-19).
 */
function LearnEntry() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "guest" | "authenticated">("checking");
  const [session, setSession] = useState<StudentOidcSession | null>(null);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [showAccountAfterClaim, setShowAccountAfterClaim] = useState(false);
  const [hasPendingJoinLink, setHasPendingJoinLink] = useState(false);
  const [joinNotice, setJoinNotice] = useState("");
  // A late response from a request started before logout must never reauthenticate
  // this tab or silently open another student's cached study identity.
  const logoutInThisVisit = useRef(false);
  // R-25: the session is checked once per visit. Query changes made by this page itself
  // (router.replace after OIDC or after a join) must not trigger a second lookup.
  const initialQuery = useRef(searchParams.toString());

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(initialQuery.current);
    void fetchStudentOidcSession()
      .then((current) => {
        if (!active || logoutInThisVisit.current) return;
        // A shared Library material that required login: return to it (token stays in this tab).
        if (current && consumeShareResume()) {
          window.location.replace("/learn/library/shared");
          return;
        }
        // Preserve classroom invitations received before the Google redirect.
        // Existing linked students should return straight to Learn, not get stuck
        // on the account-management card simply because OAuth appended connected=1.
        const pendingJoin = current ? captureJoinLinkFromLocation() : null;
        setHasPendingJoinLink(Boolean(pendingJoin));
        if (current?.studentId && !pendingJoin && query.get("connected") === "1") {
          router.replace("/learn");
        } else if (current?.studentId && !pendingJoin && query.get("account") === "1") {
          // R-19: "Minha conta" of a linked student is a page of the study shell. Decided only
          // here, on the initial lookup, so it never races with the R-11 replace("/learn")
          // after a join or an approval observed by polling.
          router.replace("/learn/conta");
          return; // stay on the loading state while navigating
        }
        setSession(current);
        setSessionUnavailable(false);
        setSignedOut(false);
        setStatus(current ? "authenticated" : "guest");
      })
      .catch((error: unknown) => {
        if (!active || logoutInThisVisit.current) return;
        setSessionUnavailable(error instanceof StudentAccountSessionUnavailable);
        setSignedOut(error instanceof StudentAccountSessionUnavailable && studentAccountWasSignedOut());
        if (!(error instanceof StudentAccountSessionUnavailable)) setSessionError("Não foi possível verificar a sessão. Confira sua conexão e tente novamente.");
        setStatus("guest"); // Never silently fall back to a remembered device token.
      });
    return () => { active = false; };
  }, [router]);

  if (status === "checking") {
    return <main role="status" aria-live="polite" className={styles.entryLoading}>Verificando seu acesso...</main>;
  }

  const accountRequested = hasPendingJoinLink || searchParams.get("account") === "1"
    || (searchParams.get("connected") === "1" && !session?.studentId);
  if (status === "guest" || accountRequested || !session?.studentId || showAccountAfterClaim) {
    return <StudentAccountAccess
      session={session}
      sessionUnavailable={sessionUnavailable}
      signedOut={signedOut}
      sessionError={sessionError}
      oidcError={searchParams.get("error") === "oidc"}
      onBackToStudies={() => {
        setHasPendingJoinLink(false);
        setShowAccountAfterClaim(false);
        router.replace("/learn");
      }}
      onSessionChange={(updated) => {
        if (logoutInThisVisit.current) return;
        setSession(updated);
        setHasPendingJoinLink(Boolean(updated && captureJoinLinkFromLocation()));
        setSignedOut(false);
        setStatus(updated ? "authenticated" : "guest");
        setShowAccountAfterClaim(true);
      }}
      onJoinedStudy={(updated, message) => {
        if (logoutInThisVisit.current) return;
        // R-11: membership is effective and linked; open the dashboard on a clean /learn
        // (drops the account/connected query so the account card is not requested again).
        setSession(updated);
        setSignedOut(false);
        setStatus("authenticated");
        setHasPendingJoinLink(false);
        setShowAccountAfterClaim(false);
        setJoinNotice(message);
        router.replace("/learn");
      }}
      onLogout={() => {
        logoutInThisVisit.current = true;
        setJoinNotice("");
        setSession(null);
        setSessionError("");
        setSessionUnavailable(true); // Keep device-token fallback blocked until explicit selection.
        setSignedOut(true);
        setStatus("guest");
      }}
    />;
  }

  return <StudyShell><StudyDashboard session={session} notice={joinNotice} /></StudyShell>;
}

export default function LearnHomePage() {
  return <Suspense fallback={<main role="status">Verificando seu acesso...</main>}><LearnEntry /></Suspense>;
}
