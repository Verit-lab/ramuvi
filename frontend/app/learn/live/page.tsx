"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import MemberLiveClasses from "@/components/study/MemberLiveClasses";
import { fetchStudentOidcSession } from "@/lib/student-oidc-api";
import StudentJoinFlow from "@/components/StudentJoinFlow";
import { fetchAllStudyLiveSessions, studyDeviceClaims, type LiveSessionSummary } from "@/lib/study-api";
import styles from "@/components/study/study.module.css";

function GuestLivePage() {
  const [sessions, setSessions] = useState<LiveSessionSummary[]>([]);
  const [selectedCode, setSelectedCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [hasRememberedClassroom, setHasRememberedClassroom] = useState(false);

  function refresh() {
    setLoading(true);
    setLoadError(false);
    setRetry((value) => value + 1);
  }

  useEffect(() => {
    let active = true;
    void fetchAllStudyLiveSessions()
      .then((items) => {
        if (active) {
          setSessions(items);
          setHasRememberedClassroom(studyDeviceClaims().length > 0);
        }
      })
      .catch(() => { if (active) setLoadError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retry]);

  if (selectedCode) return <>
    <button type="button" className={styles.liveBack} onClick={() => { setSelectedCode(""); refresh(); }}>← Voltar para a Arena</button>
    <div className={styles.embeddedJoin}><StudentJoinFlow embedded initialCode={selectedCode} /></div>
  </>;

  return <>
    <h1 className={styles.title}>Arena</h1>
    <p className={styles.lead}>Participe da sessão para acompanhar a dinâmica, o material e as atividades liberadas pelo professor.</p>

    {loading && <p role="status" className={styles.liveLoadStatus}>Consultando sessões da Arena...</p>}
    {!loading && loadError && <div role="alert" className={styles.liveLoadError}>
      <span>Não foi possível consultar as sessões da Arena. Verifique sua conexão.</span>
      <button type="button" onClick={refresh}>Tentar novamente</button>
    </div>}

    {!loading && !loadError && sessions.length > 0 && <section className={styles.liveNow} aria-labelledby="live-now-title">
      <div className={styles.liveSectionHead}><div><span>ACONTECENDO AGORA</span><h2 id="live-now-title">{sessions.length === 1 ? "Sua sessão está em andamento" : "Sessões disponíveis agora"}</h2></div><button type="button" onClick={refresh}>Atualizar</button></div>
      <div className={styles.liveSessionList}>{sessions.map((session) =>
        <article className={styles.liveSessionCard} key={session.sessionId}>
          <div><span>{session.classroomName}</span><strong>{session.sessionTitle}</strong><small>Sessão em andamento</small></div>
          <button type="button" onClick={() => setSelectedCode(session.joinCode)}>Participar da sessão</button>
        </article>
      )}</div>
    </section>}

    {!loading && !loadError && hasRememberedClassroom && sessions.length === 0 && (
      <section className={styles.liveRemembered} aria-label="Turmas lembradas neste dispositivo">
        <strong>Nenhuma sessão da Arena encontrada neste momento.</strong>
        <p>Se o vínculo salvo ainda estiver válido, você poderá continuar as Jornadas. Caso tenha expirado, entre novamente com um código.</p>
        <Link prefetch={false} href="/learn/journeys">Ver minhas Jornadas</Link>
      </section>
    )}

    <section className={styles.liveManual}>
      {(sessions.length > 0 || hasRememberedClassroom) && <div className={styles.liveDivider}><span>OUTRA SESSÃO? ENTRE COM CÓDIGO</span></div>}
      <div className={styles.embeddedJoin}><StudentJoinFlow embedded /></div>
    </section>
  </>;
}

/**
 * Verified accounts must never discover live classes through device claims left
 * in this browser by another learner. Guests retain the explicit /join path.
 * Errors/revoked sessions fail closed; no implicit device-token fallback.
 */
export default function LivePage() {
  const [access, setAccess] = useState<"checking" | "account" | "guest" | "error">("checking");
  useEffect(() => {
    let active = true;
    void fetchStudentOidcSession()
      .then((session) => { if (active) setAccess(session ? "account" : "guest"); })
      .catch(() => { if (active) setAccess("error"); });
    return () => { active = false; };
  }, []);
  if (access === "checking") return <p role="status">Verificando suas turmas...</p>;
  if (access === "error") return <div role="alert" className={styles.liveLoadError}>
    Não foi possível verificar sua conta. <Link prefetch={false} href="/learn?account=1">Entrar novamente</Link>
  </div>;
  if (access === "guest") return <GuestLivePage />;
  return <>
    <h1 className={styles.title}>Arena</h1>
    <p className={styles.lead}>Participe da sessão da sua turma para acompanhar materiais, atividades e dinâmicas em tempo real.</p>
    <MemberLiveClasses showEmptyState />
    <section className={styles.liveManual}>
      <p>Tem um código para participar como convidado?</p>
      <Link prefetch={false} href="/join">Participar de uma sessão com código</Link>
    </section>
  </>;
}
