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
import { journeyStudyStatus, learnEmptyState, progressBarAttributes, studyCatalogRecovery, JOURNEY_STATUS_LABELS, journeyDescription, journeyCardDescription } from "@/lib/learn-home-state";
import styles from "@/components/study/study.module.css";
import EmptyStudyState from "@/components/study/EmptyStudyState";
import { useShellStudentCapabilities } from "@/components/study/StudentCapabilitiesContext";

function StudyDashboard({ session, notice }: { session: StudentOidcSession; notice?: string }) {
  const capabilities = useShellStudentCapabilities();
  const [journeys, setJourneys] = useState<MultiClassroomJourneySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [accountRequired, setAccountRequired] = useState(false);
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
      .catch((caught) => {
        if (!active) return;
        const recovery = studyCatalogRecovery(caught);
        setJourneys([]);
        setError(recovery.message);
        setAccountRequired(recovery.accountRequired);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [journeyRetry]);

  function retryJourneys() {
    setLoading(true);
    setError("");
    setAccountRequired(false);
    setJourneys([]);
    setClassrooms(undefined);
    setClassroomsFailed(false);
    setJourneyRetry((value) => value + 1);
  }

  // Server order is preserved: first ACTIVE, then first NEW; DONE never becomes the hero.
  const { current, currentStatus, others } = useMemo(() => {
    const pending = journeys
      .map((journey) => ({ journey, status: journeyStudyStatus(journey) }))
      .filter((item) => item.status !== "DONE");
    const hero = pending.find((item) => item.status === "ACTIVE") ?? pending[0] ?? null;
    const rest = pending.filter((item) => item !== hero);
    // Active first, then not-started, still in API order within each; at most 3 cards.
    const ordered = [...rest.filter((item) => item.status === "ACTIVE"), ...rest.filter((item) => item.status === "NEW")].slice(0, 3);
    return { current: hero?.journey ?? null, currentStatus: hero?.status ?? null, others: ordered };
  }, [journeys]);
  const currentDescription = current ? journeyDescription(current) : "";
  const currentProgress = current ? progressBarAttributes(current.progress.percent, `Progresso da jornada ${current.title}`) : null;
  const currentHref = current ? (current.currentContentId ? `/learn/journeys/${current.id}/content/${current.currentContentId}` : `/learn/journeys/${current.id}`) : "";
  const currentCta = !current?.currentContentId ? "Ver jornada" : currentStatus === "ACTIVE" ? "Continuar" : "Começar";

  return <>
    {session.displayName && <p className={styles.muted}>Olá, {session.displayName}.</p>}
    <h1 className={styles.title}>{!loading && !error && currentStatus === "ACTIVE" && current?.currentContentId ? "Continue de onde parou." : !loading && !error && currentStatus === "NEW" && current?.currentContentId ? "Comece seus estudos." : "Seu espaço de estudo"}</h1>

    {notice && <p className={styles.lead} role="status">{notice}</p>}
    <MemberLiveClasses />
    {loading && <div className={`${styles.hero} ${styles.skeleton}`}><h2>Carregando seus estudos…</h2><p className={styles.muted}>Recuperando jornadas e progresso.</p></div>}
    {!loading && error && <div className={styles.error} role="alert">
      <strong>Não foi possível abrir seu espaço de estudo.</strong>
      <p>{error}</p>
      <div className={styles.journeyRecovery}>
        <button type="button" className={styles.button} onClick={retryJourneys}>Tentar novamente</button>
        {accountRequired && <Link prefetch={false} href="/learn?account=1">Verificar minha conta</Link>}
        <Link prefetch={false} href="/join" className={styles.errorSecondary}>Participar de uma sessão com código</Link>
      </div>
    </div>}
    {!loading && !error && !current && journeys.length === 0 && <EmptyStudyState state={learnEmptyState(classrooms, classroomsFailed)} onRetry={retryJourneys} />}
    {!loading && !error && !current && journeys.length > 0 && <div className={styles.empty}><strong>Você está em dia.</strong><p>Todas as jornadas disponíveis foram concluídas. <Link prefetch={false} href="/learn/journeys">Ver jornadas concluídas</Link></p></div>}


    {!loading && !error && current && <section className={styles.hero} aria-labelledby="continue-title">
      <div className={styles.heroTop}><div><p className={styles.eyebrow}>{JOURNEY_STATUS_LABELS[currentStatus ?? "NEW"]}{current.classroomName ? ` · ${current.classroomName}` : ""}</p><h2 id="continue-title">{current.title}</h2>{currentDescription && <p className={styles.muted}>{currentDescription}</p>}{current.currentContentId && current.currentContentTitle && <p className={styles.current}>{currentStatus === "ACTIVE" ? "Próximo conteúdo" : "Primeiro conteúdo"}<strong>{current.currentContentTitle}</strong></p>}</div>
      <Link prefetch={false} className={styles.button} href={currentHref}>{currentCta}</Link></div>
      <div className={styles.progress} {...currentProgress}><span style={{ width: `${currentProgress?.["aria-valuenow"] ?? 0}%` }} /></div>
      <div className={styles.progressMeta}><span>{current.progress.completedContents} de {current.progress.totalContents} conteúdos</span><strong>{current.progress.percent}%</strong></div>
    </section>}

    {!loading && !error && current && others.length === 0 && <p className={styles.homeCatalogLink}><Link prefetch={false} href="/learn/journeys" className={styles.sectionLink}>Ver todas as Jornadas</Link></p>}
    {session.studentId && capabilities?.asyncActivityCatalog && <Link prefetch={false} href="/learn/activities" className={styles.historyEntry}><strong>Atividades disponíveis</strong><span>Consulte as atividades publicadas nas suas turmas.</span></Link>}
    {session.studentId && capabilities?.submissionHistory && <Link prefetch={false} href="/learn/submissions" className={styles.historyEntry}><strong>Minhas entregas</strong><span>Consulte suas atividades enviadas e devolutivas.</span></Link>}
    {capabilities?.personalLibrary && <Link prefetch={false} className={`${styles.sectionLink} ${styles.mobileLibraryLink}`} href="/learn/library">Minha Biblioteca</Link>}

    {!loading && !error && others.length > 0 && <section className={styles.section}><div className={styles.sectionHead}><h2>Outras jornadas</h2><Link prefetch={false} href="/learn/journeys" className={styles.sectionLink}>Ver todas as Jornadas</Link></div><div className={styles.list}>{others.map(({ journey, status }) => <Link prefetch={false} key={`${journey.classroomId}:${journey.id}`} href={`/learn/journeys/${journey.id}`} className={styles.card}><div><span className={status === "ACTIVE" ? styles.journeyStatusActive : styles.journeyStatus}>{JOURNEY_STATUS_LABELS[status]}</span><h3>{journey.title}</h3><p>{journeyCardDescription(journey)}</p></div><span className={styles.percent}>{journey.progress.percent}%</span></Link>)}</div></section>}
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
  const [pendingJoinLink, setPendingJoinLink] = useState<string | null>(null);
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
        const pendingJoin = captureJoinLinkFromLocation();
        setPendingJoinLink(pendingJoin);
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
        setPendingJoinLink(captureJoinLinkFromLocation());
        setStatus("guest"); // Never silently fall back to a remembered device token.
      });
    return () => { active = false; };
  }, [router]);

  if (status === "checking") {
    return <main role="status" aria-live="polite" className={styles.entryLoading}>Verificando seu acesso...</main>;
  }

  const accountRequested = Boolean(pendingJoinLink) || searchParams.get("account") === "1"
    || (searchParams.get("connected") === "1" && !session?.studentId);
  if (status === "guest" || accountRequested || !session?.studentId || showAccountAfterClaim) {
    return <StudentAccountAccess
      session={session}
      initialPendingJoinLink={pendingJoinLink}
      sessionUnavailable={sessionUnavailable}
      signedOut={signedOut}
      sessionError={sessionError}
      oidcError={searchParams.get("error") === "oidc"}
      onBackToStudies={() => {
        setPendingJoinLink(null);
        setShowAccountAfterClaim(false);
        router.replace("/learn");
      }}
      onSessionChange={(updated) => {
        if (logoutInThisVisit.current) return;
        setSession(updated);
        setPendingJoinLink(updated ? captureJoinLinkFromLocation() : null);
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
        setPendingJoinLink(null);
        setShowAccountAfterClaim(false);
        setJoinNotice(message);
        router.replace("/learn");
      }}
      onLogout={() => {
        logoutInThisVisit.current = true;
        setJoinNotice("");
        setPendingJoinLink(null);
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
