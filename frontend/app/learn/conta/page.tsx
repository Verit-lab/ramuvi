"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import StudentIdentityLinkControls from "@/components/student/StudentIdentityLinkControls";
import StudentAccessibilityControls from "@/components/student/StudentAccessibilityControls";
import StudentDeviceProfileForm from "@/components/student/StudentDeviceProfileForm";
import { IndividualInviteForm, JoinLinkEntryForm } from "@/components/student/StudentJoinForms";
import { useOwnJoinRequests } from "@/components/student/useOwnJoinRequests";
import { Badge } from "@/components/ui";
import { fetchAllStudentProfiles, type StudentProfileEntry } from "@/lib/study-api";
import {
  fetchStudentAccessMethods,
  fetchStudentClassrooms,
  fetchStudentOidcSession,
  logoutStudentOidc,
  rememberPendingJoinLink,
  StudentAccountSessionUnavailable,
  type ClaimedEnrollment,
  type StudentAccessMethodsSnapshot,
  type StudentActiveClassroom,
  type StudentOidcSession,
} from "@/lib/student-oidc-api";
import { academicNameFor, refusedRequests } from "@/lib/student-access-view";
import styles from "@/components/study/study.module.css";

type AccountState =
  | { kind: "loading" }
  /** No verified account in this browser: code-based access keeps preferences and device records. */
  | { kind: "none" }
  | { kind: "revoked" }
  | { kind: "error" }
  | { kind: "account"; session: StudentOidcSession };

function providerName(session: StudentOidcSession) {
  return session.provider === "google" ? "Google" : session.provider === "microsoft" ? "Microsoft" : "provedor de acesso";
}

type ClassroomLoad =
  | { kind: "stale" }
  | { kind: "ready"; items: StudentActiveClassroom[] | null }
  | { kind: "failed" }
  | { kind: "revoked" };

/**
 * Reads the classrooms of `owner` and revalidates the session afterwards (it could have changed
 * in another tab while the list was loading). Never touches component state: the caller applies
 * the outcome only while the same account and request are still current.
 */
async function readOwnedClassrooms(owner: string, isCurrent: () => boolean): Promise<ClassroomLoad> {
  try {
    const items = await fetchStudentClassrooms();
    if (!isCurrent()) return { kind: "stale" };
    const current = await fetchStudentOidcSession();
    if (!isCurrent()) return { kind: "stale" };
    if (!current || current.accountId !== owner) return { kind: "revoked" };
    return { kind: "ready", items };
  } catch (caught) {
    if (!isCurrent()) return { kind: "stale" };
    return caught instanceof StudentAccountSessionUnavailable ? { kind: "revoked" } : { kind: "failed" };
  }
}

/**
 * R-19/R-20: one account page inside the study shell. The provider identity (who signs in)
 * is shown apart from the academic record of each classroom (how the teacher registered the
 * student). Nothing here links a classroom record: that only happens through a confirmed join
 * link, an individual invitation or a teacher approval — never by matching names.
 */
export default function StudentAccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountState>({ kind: "loading" });
  const [accountRetry, setAccountRetry] = useState(0);
  const classroomRevision = useRef(0);
  // Keyed by account so a session change never shows the previous account's classrooms.
  const [classroomState, setClassroomState] = useState<{ owner: string; items: StudentActiveClassroom[] | null; failed: boolean } | null>(null);
  const methodsRevision = useRef(0);
  // Keyed by account: another session never shows the previous account's access methods.
  const [methodsState, setMethodsState] = useState<{ owner: string; items: StudentAccessMethodsSnapshot | null; failed: boolean } | null>(null);
  const [profiles, setProfiles] = useState<StudentProfileEntry[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const session = account.kind === "account" ? account.session : null;
  const accountKey = session?.accountId ?? null;
  const accountRef = useRef(accountKey);
  useEffect(() => { accountRef.current = accountKey; }, [accountKey]);
  const ownClassrooms = classroomState && classroomState.owner === accountKey ? classroomState : null;
  const classrooms = ownClassrooms?.items;
  const classroomsFailed = ownClassrooms?.failed ?? false;
  const ownMethods = methodsState && methodsState.owner === accountKey ? methodsState : null;

  useEffect(() => {
    let active = true;
    void fetchStudentOidcSession()
      .then((current) => { if (active) setAccount(current ? { kind: "account", session: current } : { kind: "none" }); })
      .catch((caught: unknown) => {
        if (active) setAccount({ kind: caught instanceof StudentAccountSessionUnavailable ? "revoked" : "error" });
      });
    return () => { active = false; classroomRevision.current += 1; };
  }, [accountRetry]);

  useEffect(() => {
    let active = true;
    void fetchAllStudentProfiles().then((loaded) => { if (active) setProfiles(loaded); });
    return () => { active = false; };
  }, []);

  const loadClassrooms = useCallback((owner: string) => {
    const revision = ++classroomRevision.current;
    const isCurrent = () => accountRef.current === owner && classroomRevision.current === revision;
    return readOwnedClassrooms(owner, isCurrent).then((result) => {
      if (result.kind === "stale" || !isCurrent()) return;
      if (result.kind === "revoked") {
        accountRef.current = null;
        setClassroomState(null);
        setStatus("");
        setAccount({ kind: "revoked" });
      } else if (result.kind === "failed") setClassroomState({ owner, items: null, failed: true });
      else setClassroomState({ owner, items: result.items, failed: false });
    });
  }, []);

  useEffect(() => {
    if (accountKey) void loadClassrooms(accountKey);
  }, [accountKey, loadClassrooms]);

  const loadMethods = useCallback((owner: string) => {
    const revision = ++methodsRevision.current;
    const isCurrent = () => accountRef.current === owner && methodsRevision.current === revision;
    return (async () => {
      let items: StudentAccessMethodsSnapshot | null;
      let revoked = false;
      let failed = false;
      try {
        items = await fetchStudentAccessMethods(owner);
        if (!isCurrent()) return;
        // The session may have changed while the list was loading: revalidate before showing it.
        const current = await fetchStudentOidcSession();
        if (!isCurrent()) return;
        if (!current || current.accountId !== owner) revoked = true;
        else if (items && current.provider && items.methods.find(method => method.current)?.provider !== current.provider) revoked = true;
      } catch (caught) {
        if (!isCurrent()) return;
        items = null;
        if (caught instanceof StudentAccountSessionUnavailable) revoked = true; else failed = true;
      }
      if (revoked) {
        accountRef.current = null;
        classroomRevision.current += 1;
        setClassroomState(null);
        setMethodsState(null);
        setStatus("");
        setAccount({ kind: "revoked" });
      } else setMethodsState({ owner, items: failed ? null : items, failed });
    })();
  }, []);

  useEffect(() => {
    if (accountKey) void loadMethods(accountKey);
    return () => { methodsRevision.current += 1; };
  }, [accountKey, loadMethods]);

  const refreshAfterChange = useCallback(async (owner: string) => {
    let current: StudentOidcSession | null;
    try { current = await fetchStudentOidcSession(); }
    catch (caught) {
      if (!(caught instanceof StudentAccountSessionUnavailable)) return;
      current = null;
    }
    if (accountRef.current !== owner) return;
    if (!current || current.accountId !== owner) {
      accountRef.current = null;
      classroomRevision.current += 1;
      setClassroomState(null);
      setStatus("");
      setAccount({ kind: "revoked" });
      return;
    }
    setAccount({ kind: "account", session: current });
    setClassroomState(null);
    await loadClassrooms(owner);
  }, [loadClassrooms]);

  const own = useOwnJoinRequests(accountKey, (_message, owner) => { void refreshAfterChange(owner); });
  const pending = own.requests.filter((item) => item.status === "PENDING");
  const refused = refusedRequests(own.requests);

  function openLink(token: string) {
    // Same confirmation screen as a link opened from the address bar (ADR-0074).
    if (rememberPendingJoinLink(token)) router.push("/learn?account=1");
    else setError("Não foi possível guardar o link nesta aba. Abra o link enviado pelo professor diretamente.");
  }

  async function claimed(redeemed: ClaimedEnrollment) {
    setStatus(`Convite confirmado para a turma ${redeemed.classroomName}.`);
    if (accountKey) await refreshAfterChange(accountKey);
  }

  async function leave() {
    setLeaving(true);
    setError("");
    try {
      await logoutStudentOidc();
      accountRef.current = null;
      classroomRevision.current += 1;
      setClassroomState(null);
      setStatus("");
      setAccount({ kind: "revoked" });
      router.replace("/learn");
    } catch {
      setError("Não foi possível sair. Tente novamente.");
      setLeaving(false);
    }
  }

  return <div className={styles.accountPage}>
    <header className={styles.accountHeader}>
      <h1 className={styles.title}>Minha conta</h1>
      <p className={styles.lead}>Sua conta de acesso, suas turmas e as preferências de estudo em um só lugar.</p>
    </header>
    <p role="status" aria-live="polite" className={styles.accountLive} data-testid="account-status">{status || own.notice}</p>
    {error && <p role="alert" className={styles.profileError}>{error}</p>}

    {account.kind === "loading" && <div className={`${styles.empty} ${styles.skeleton}`} role="status">Carregando sua conta…</div>}
    {account.kind === "revoked" && <div className={styles.error} role="alert">
      <strong>Sua sessão de conta foi encerrada ou revogada.</strong>
      <p>Entre novamente para ver suas turmas. Nenhum cadastro deste dispositivo foi usado no lugar da sua conta.</p>
      <Link prefetch={false} href="/learn?account=1" className={styles.button}>Entrar novamente</Link>
    </div>}
    {account.kind === "error" && <div className={styles.error} role="alert">
      <strong>Não foi possível verificar sua conta.</strong>
      <p>Confira sua conexão e tente novamente.</p>
      <button type="button" className={styles.academicSecondary} onClick={() => { setAccount({ kind: "loading" }); setAccountRetry(value => value + 1); }}>Tentar novamente</button>
    </div>}
    {account.kind === "none" && <section className={styles.accountPanel} aria-labelledby="account-signin-title">
      <h2 id="account-signin-title">Conta de acesso</h2>
      <p>Você está usando o acesso por código neste dispositivo. Entre com sua conta para ver suas turmas em qualquer aparelho.</p>
      <Link prefetch={false} href="/learn?account=1" className={styles.button}>Entrar com minha conta</Link>
    </section>}

    <div className={styles.accountGrid}>
      {session && <section className={styles.accountPanel} aria-labelledby="account-identity-title">
        <h2 id="account-identity-title">Conta de acesso</h2>
        <p>Dados informados pelo {providerName(session)}. Servem só para você entrar; não mudam seu nome nas turmas.</p>
        <p><strong>Forma de acesso atual:</strong> {providerName(session)}.</p>
        {session.provider === "microsoft" && <p>Se sua conta institucional for desativada, você poderá perder esta forma de acesso. Não crie outro cadastro para recuperar seu progresso; procure o professor antes de trocar de conta.</p>}
        <dl className={styles.identityDetails} aria-label="Identidade da conta conectada">
          <div><dt>Nome no {providerName(session)}</dt><dd>{session.displayName || "Não informado pelo provedor"}</dd></div>
          <div><dt>E-mail verificado</dt><dd>{session.emailVerified && session.email ? session.email : "Não disponibilizado como verificado"}</dd></div>
        </dl>
        <button type="button" className={styles.accountSignOut} onClick={() => { void leave(); }} disabled={leaving}>
          {leaving ? "Encerrando..." : "Sair desta conta"}
        </button>
      </section>}

      {session && <section className={styles.accountPanel} aria-labelledby="account-methods-title" data-testid="access-methods">
        <h2 id="account-methods-title">Formas de acesso desta conta</h2>
        {ownMethods === null ? <p role="status">Carregando formas de acesso…</p>
          : ownMethods.failed ? <div role="alert"><p>Não foi possível consultar as formas de acesso.</p>
            <button type="button" className={styles.button} onClick={() => { if (accountKey) { setMethodsState(null); void loadMethods(accountKey); } }}>Tentar novamente</button></div>
            : ownMethods.items === null ? <p>A lista de formas de acesso ainda não está disponível nesta instalação.</p>
              : <>
                <ul className={styles.accountList} aria-label="Formas de acesso vinculadas">
                  {ownMethods.items.methods.map((method, index) => <li key={`${method.provider}-${method.linkedAt}-${index}`}>
                    <div><strong>{method.provider === "google" ? "Google" : method.provider === "microsoft" ? "Microsoft" : "Outro provedor"}</strong>
                      <span>Vinculada em {new Date(method.linkedAt).toLocaleDateString("pt-BR")}</span></div>
                    <Badge variant={!method.active ? "danger" : method.current ? "success" : "neutral"}>
                      {!method.active ? "Revogada" : method.current ? "Em uso agora" : "Ativa"}
                    </Badge>
                  </li>)}
                </ul>
                {ownMethods.items.canLink && session.provider ? <StudentIdentityLinkControls
                  key={`${session.accountId}:${session.provider}`} owner={session.accountId} original={session.provider}
                  removableProviders={ownMethods.items.canRemove ? ownMethods.items.methods.filter(method => method.active && !method.current).map(method => method.provider) : []}
                  onChanged={() => { void loadMethods(session.accountId); }}
                  onRevoked={() => { accountRef.current = null; classroomRevision.current += 1; methodsRevision.current += 1; setMethodsState(null); setClassroomState(null); setAccount({ kind: "revoked" }); }} />
                  : <p className={styles.muted}>Adicionar ou remover formas de acesso ainda não está disponível. Seu progresso fica na conta, não no provedor.</p>}
              </>}
      </section>}

      {session && <section className={styles.accountPanel} aria-labelledby="account-classrooms-title">
        <h2 id="account-classrooms-title">Minhas turmas</h2>
        {classroomsFailed ? <div role="alert"><p>Não foi possível consultar suas turmas.</p>
          <button type="button" className={styles.button} onClick={() => { if (accountKey) { setClassroomState(null); void loadClassrooms(accountKey); } }}>Tentar novamente</button></div>
          : classrooms === undefined ? <p role="status">Carregando turmas…</p>
            : classrooms === null ? <p>A lista de turmas por conta ainda não foi habilitada nesta instalação.</p>
              : classrooms.length === 0 ? <p>Nenhuma turma ativa foi encontrada para esta conta.</p>
                : <ul className={styles.accountList}>
                  {classrooms.map((classroom) => {
                    const academic = academicNameFor(classroom);
                    return <li key={classroom.enrollmentId}>
                      <div><strong>{classroom.classroomName}</strong>
                        <span>{academic ? <>Nome na turma: <b>{academic}</b></> : "Nome na turma definido pelo professor"}</span></div>
                      <Badge variant={classroom.studentStudyAccessEnabled ? "success" : "neutral"}>
                        {classroom.studentStudyAccessEnabled ? "Estudos liberados" : "Estudos ainda não liberados"}
                      </Badge>
                    </li>;
                  })}
                </ul>}
        {(pending.length > 0 || refused.length > 0) && <>
          <h3 className={styles.accountSubheading}>Pedidos de ingresso</h3>
          <ul className={styles.accountList} aria-label="Pedidos de ingresso">
            {pending.map((item) => <li key={item.requestId}><div><strong>{item.classroomName}</strong>
              <span>Aguardando o professor. Nada foi vinculado ainda.</span></div><Badge variant="warning">Pendente</Badge></li>)}
            {refused.map((item) => <li key={item.requestId}><div><strong>{item.classroomName}</strong>
              <span>Recusado pelo professor. Fale com ele ou peça um novo link.</span></div><Badge variant="danger">Recusado</Badge></li>)}
          </ul>
          {own.autoRefreshing && <p className={styles.muted}>Esta página confere a resposta do professor automaticamente enquanto estiver aberta.</p>}
        </>}
      </section>}

      {session && Array.isArray(classrooms) && <section className={styles.accountPanel} id="entrar-em-turma" aria-labelledby="account-join-title">
        <h2 id="account-join-title">Entrar em outra turma</h2>
        <p>Cole o link enviado pelo professor. Você confirma a turma antes de entrar.</p>
        <JoinLinkEntryForm onToken={openLink} />
        <IndividualInviteForm onClaimed={claimed} />
      </section>}

      <section className={styles.accountPanel} aria-labelledby="study-preferences-heading">
        <h2 id="study-preferences-heading">Aparência e acessibilidade</h2>
        <p>Tamanho do conteúdo, tema e movimento. O tamanho ajusta os materiais e a área de estudo, sem ampliar o menu de navegação.</p>
        <StudentAccessibilityControls settingsPage />
      </section>
    </div>

    <h2 className={styles.profileSectionHeading}>Cadastro e dispositivos</h2>
    {!profiles && <div className={`${styles.empty} ${styles.skeleton}`}>Carregando seu cadastro…</div>}
    {profiles && profiles.length === 0 && <div className={styles.empty}><strong>Nenhum cadastro lembrado neste dispositivo.</strong><p>Entre em uma aula com a opção “Lembrar neste dispositivo” marcada. <Link prefetch={false} href="/join">Participar de uma sessão</Link></p></div>}
    {profiles?.map((profile) => <StudentDeviceProfileForm
      key={profile.classroomId + ":" + profile.studentId}
      profile={profile}
      onSaved={(next) => setProfiles((current) => current?.map((item) => item.classroomId === next.classroomId && item.studentId === next.studentId ? next : item) ?? null)}
      onForgot={(classroomId, studentId) => setProfiles((current) => current?.filter((item) => item.classroomId !== classroomId || item.studentId !== studentId) ?? null)}
    />)}
  </div>;
}
