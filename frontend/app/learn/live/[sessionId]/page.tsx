"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import StudentJoinFlow from "@/components/StudentJoinFlow";
import { fetchStudentOidcSession, type StudentOidcSession } from "@/lib/student-oidc-api";
import { requestMemberLiveAccess, takeMemberAccess, type MemberJoinAccess } from "@/lib/member-live-api";
import styles from "@/components/study/study.module.css";

export default function MemberSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  return <MemberSession key={sessionId} sessionId={sessionId} />;
}

function MemberSession({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [account, setAccount] = useState<StudentOidcSession | null>(null);
  const [access, setAccess] = useState<MemberJoinAccess | null>(null);
  const [checking, setChecking] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void fetchStudentOidcSession().then(current => {
      if (!active) return;
      setAccount(current);
      const pending = takeMemberAccess(sessionId, current?.studentId ?? null);
      if (current && pending) setAccess(pending);
    }).catch(() => {
      if (active) { takeMemberAccess(sessionId, null); setError("Não foi possível verificar sua conta. Entre novamente."); }
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [sessionId]);

  async function resume() {
    setJoining(true);
    setError("");
    try {
      const current = await fetchStudentOidcSession();
      if (!current?.studentId || current.accountId !== account?.accountId || current.studentId !== account.studentId) {
        setAccount(null);
        throw new Error("Sua conta mudou ou expirou. Entre novamente.");
      }
      const next = await requestMemberLiveAccess(sessionId);
      if (next.studentId !== current.studentId) throw new Error("O ingresso não corresponde à sua conta.");
      setAccess(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível retomar a sessão.");
    } finally { setJoining(false); }
  }

  if (checking) return <p role="status">Verificando sua conta...</p>;
  if (access) return <div className={styles.memberArena}>
    <StudentJoinFlow key={access.token} embedded memberAccess={access} onMemberExit={reason => {
      setAccess(null);
      if (reason) setError(reason);
      else router.replace("/learn/live");
    }} />
  </div>;
  return <section className={styles.liveRemembered}>
    <h1 className={styles.title}>Arena</h1>
    {error && <p role="alert">{error}</p>}
    {account?.studentId ? <><p>Retome a sessão com sua conta, sem precisar de outro código.</p>
      <button type="button" className={styles.button} disabled={joining} onClick={() => void resume()}>{joining ? "Entrando…" : "Retomar sessão"}</button></>
      : <Link prefetch={false} href="/learn?account=1">Entrar com sua conta</Link>}
    <Link prefetch={false} href="/learn/live">Voltar para a Arena</Link>
  </section>;
}
