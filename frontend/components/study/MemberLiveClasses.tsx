"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchStudentCapabilities } from "@/lib/student-capabilities-api";
import { useShellStudentCapabilities } from "./StudentCapabilitiesContext";
import { fetchMemberLiveClasses, joinMemberLiveClass, type MemberLiveClass } from "@/lib/member-live-api";
import styles from "./study.module.css";

/**
 * v0.12.2 I2 (ADR-0076 D4): live classes of the verified member's classrooms. Entering never asks
 * for the projected code; the backend re-checks account, enrollment, classroom and session.
 * Renders nothing while the switch is OFF, so the v0.12.1 flow stays unchanged.
 */
export default function MemberLiveClasses({ showEmptyState = false }: { showEmptyState?: boolean }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [capabilityChecked, setCapabilityChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<MemberLiveClass[]>([]);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const shellCapabilities = useShellStudentCapabilities();

  useEffect(() => {
    let active = true;
    // Inside StudyShell, wait for the switches it already loads; ask again only on retry.
    if (shellCapabilities === null && retry === 0) return () => { active = false; };
    void (async () => {
      const capabilities = shellCapabilities && retry === 0
        ? shellCapabilities
        : await fetchStudentCapabilities();
      if (!active) return;
      setCapabilityChecked(true);
      if (!capabilities.liveMemberJoin) { setEnabled(false); setClasses([]); setError(""); setLoading(false); return; }
      setEnabled(true);
      try {
        const loaded = await fetchMemberLiveClasses();
        if (active) { setClasses(loaded); setError(""); }
      } catch {
        if (active) { setClasses([]); setError("Não foi possível consultar suas sessões da Arena. Confira sua conexão."); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [retry, shellCapabilities]);

  async function enter(sessionId: string) {
    setJoining(sessionId);
    setError("");
    try {
      router.push(await joinMemberLiveClass(sessionId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível participar da sessão.");
      setClasses([]);
      setJoining(null);
    }
  }

  // Do not announce an empty catalogue before the account-scoped read settles.
  if (loading) return showEmptyState
    ? <p role="status" className={styles.muted}>Verificando sessões disponíveis para sua conta...</p>
    : null;
  if (!enabled) {
    if (!showEmptyState) return null;
    return <p role="status" className={styles.muted}>
      {capabilityChecked
        ? "O ingresso por conta ainda não está disponível. Se recebeu um código, use o acesso de convidado."
        : "Verificando sessões disponíveis para sua conta..."}
    </p>;
  }
  if (error && classes.length === 0) {
    return <div className={styles.liveLoadError} role="alert" data-testid="member-live-error">
      <span>{error}</span>
      <button type="button" onClick={() => { setLoading(true); setError(""); setRetry((value) => value + 1); }}>Tentar novamente</button>
    </div>;
  }
  if (classes.length === 0) return showEmptyState
    ? <p role="status" className={styles.muted}>Nenhuma sessão da Arena disponível para suas turmas neste momento.</p>
    : null;
  return <section className={styles.homeLive} aria-label="Suas sessões da Arena" data-testid="member-live">
    <div>
      <span>SESSÕES DISPONÍVEIS</span>
      {error && <p role="alert">{error}</p>}
      <ul className={styles.memberLiveList}>
        {classes.map((item) => <li key={item.sessionId}>
          <div><strong>{item.classroomName}</strong><p>{item.sessionTitle}</p></div>
          <button type="button" className={styles.button} onClick={() => { void enter(item.sessionId); }}
            disabled={joining !== null} aria-busy={joining === item.sessionId}
            data-testid="member-live-enter">
            {joining === item.sessionId ? "Entrando…" : "Participar da sessão"}
          </button>
        </li>)}
      </ul>
      <p>Você entra com sua conta; não precisa digitar o código da sessão.</p>
    </div>
  </section>;
}
