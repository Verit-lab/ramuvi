"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  fetchStudyJourneyCatalog,
  redeemJourneyCode,
  StudyApiError,
  type MultiClassroomJourneySummary,
} from "@/lib/study-api";
import styles from "@/components/study/study.module.css";
import { useShellStudentCapabilities } from "@/components/study/StudentCapabilitiesContext";
import { apiFetch } from "@/lib/auth-api";
import { supportsOfflineV3 } from "@/lib/offline-capabilities";
import { fetchStudentClassrooms, type StudentActiveClassroom } from "@/lib/student-oidc-api";
import { journeyStudyStatus, studyCatalogRecovery, learnEmptyState, JOURNEY_STATUS_LABELS, journeyCardDescription } from "@/lib/learn-home-state";
import EmptyStudyState from "@/components/study/EmptyStudyState";

export default function JourneysPage() {
  const capabilities = useShellStudentCapabilities();
  const [journeys, setJourneys] = useState<MultiClassroomJourneySummary[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [accountRequired, setAccountRequired] = useState(false);
  const [studyMode, setStudyMode] = useState<"ACCOUNT" | "DEVICE">("DEVICE");
  const [offlineFeatureEnabled, setOfflineFeatureEnabled] = useState(false);
  const [accountClassrooms, setAccountClassrooms] = useState<StudentActiveClassroom[] | null | undefined>(undefined);
  const [classroomsFailed, setClassroomsFailed] = useState(false);
  const requestRevision = useRef(0);
  const [query, setQuery] = useState("");
  const [classroom, setClassroom] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [redeemOpen, setRedeemOpen] = useState(false);
  const [redeemCode, setRedeemCode] = useState("");
  const [redeemMessage, setRedeemMessage] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const redemptionInFlight = useRef(false);
  // ADR-0075: a Journey code plus a typed name/registration never identifies a student.
  const [needsAccount, setNeedsAccount] = useState(false);

  async function refreshJourneys() {
    const revision = ++requestRevision.current;
    const current = () => revision === requestRevision.current;
    setState("loading");
    setAccountClassrooms(undefined);
    setClassroomsFailed(false);
    setOfflineFeatureEnabled(false);
    setLoadError("");
    setAccountRequired(false);
    setJourneys([]);
    try {
      const catalog = await fetchStudyJourneyCatalog();
      if (!current()) return null;
      setStudyMode(catalog.mode);
      if (catalog.mode === "ACCOUNT" && catalog.journeys.length === 0) {
        void fetchStudentClassrooms()
          .then(items => { if (current()) setAccountClassrooms(items); })
          .catch(() => { if (current()) setClassroomsFailed(true); });
      }
      if (catalog.mode === "ACCOUNT") {
        void apiFetch("/api/student-account/study/offline/capabilities")
          .then(async response => response.ok && supportsOfflineV3(await response.json()))
          .then(enabled => { if (current()) setOfflineFeatureEnabled(enabled); })
          .catch(() => { if (current()) setOfflineFeatureEnabled(false); });
      } else setOfflineFeatureEnabled(false);
      setJourneys(catalog.journeys);
      setState("ready");
      return catalog.mode;
    } catch (caught) {
      if (!current()) return null;
      const recovery = studyCatalogRecovery(caught);
      setAccountRequired(recovery.accountRequired);
      setLoadError(recovery.message);
      setState("error");
      return null;
    }
  }

  const classrooms = useMemo(
    () => Array.from(new Map(journeys.map((journey) => [journey.classroomId, journey.classroomName || "Turma"]))).entries(),
    [journeys],
  );
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = journeys.filter((journey) =>
    (classroom === "ALL" || journey.classroomId === classroom)
    && (status === "ALL" || journeyStudyStatus(journey) === status)
    && journey.title.toLowerCase().includes(normalizedQuery));
  // Single pass grouping by classroom, preserving the API order of first appearance.
  const groupMap = new Map<string, { name: string; items: MultiClassroomJourneySummary[] }>();
  for (const journey of filtered) {
    const group = groupMap.get(journey.classroomId);
    if (group) group.items.push(journey);
    else groupMap.set(journey.classroomId, { name: journey.classroomName || "Sua turma", items: [journey] });
  }
  const groups = Array.from(groupMap.values());
  const filtersActive = classroom !== "ALL" || status !== "ALL" || normalizedQuery !== "";

  function resetRedemption() {
    setNeedsAccount(false);
    setRedeemMessage("");
  }

  async function redeem(codeValue = redeemCode) {
    const code = codeValue.trim().toUpperCase();
    if (!code || redemptionInFlight.current) return;
    redemptionInFlight.current = true;
    setRedeeming(true);
    setRedeemMessage("");
    setNeedsAccount(false);
    try {
      const result = await redeemJourneyCode(code);
      setRedeemMessage(result.alreadyAdded
        ? "Esta Jornada já faz parte do seu espaço de estudo."
        : result.title + " foi adicionada às suas Jornadas.");
      setRedeemCode("");
      await refreshJourneys();
    } catch (error) {
      if (error instanceof StudyApiError && error.status === 401) {
        // No study credential on this device: never fall back to a name/registration form.
        setNeedsAccount(true);
        setRedeemMessage("");
      } else if (error instanceof StudyApiError && error.status === 429) {
        setRedeemMessage("Muitas tentativas com códigos. Aguarde um minuto e tente novamente.");
      } else {
        setRedeemMessage(error instanceof Error ? error.message : "Não foi possível adicionar a Jornada.");
      }
    } finally {
      redemptionInFlight.current = false;
      setRedeeming(false);
    }
  }

  // One-shot consumption of ?redeem=: the URL is cleaned before the single POST is sent.
  const redeemIncomingCode = useEffectEvent((code: string) => {
    setRedeemCode(code);
    setRedeemOpen(true);
    window.history.replaceState(null, "", "/learn/journeys");
    void redeem(code);
  });

  useEffect(() => {
    let active = true;
    // Do not redeem a device code into a profile while a verified account is active.
    void (async () => {
      const mode = await refreshJourneys();
      // A superseded run (StrictMode replay, unmount) never consumes the link; only the live run does.
      if (!active || mode !== "DEVICE") return;
      const incoming = new URLSearchParams(window.location.search).get("redeem");
      if (incoming) redeemIncomingCode(incoming.toUpperCase());
    })();
    return () => { active = false; requestRevision.current += 1; };
  }, []);

  return <>
    <h1 className={styles.title}>Seus percursos de estudo</h1>
    <div className={styles.journeyHeading}>
      <p className={styles.lead}>Encontre conteúdos das suas turmas e materiais adicionados ao seu perfil.</p>
      {studyMode === "DEVICE" && state === "ready" && <button type="button" className={styles.redeemButton} disabled={redeeming} onClick={() => {
        setRedeemOpen((value) => !value);
        resetRedemption();
      }} aria-expanded={redeemOpen} aria-controls="journey-redeem-form">{redeemOpen ? "Fechar formulário" : "+ Adicionar com código"}</button>}
    </div>

    {capabilities?.personalLibrary && <Link prefetch={false} className={`${styles.redeemButton} ${styles.mobileLibraryLink}`} href="/learn/library">Minha Biblioteca</Link>}

    <div className={styles.journeyOfflineEntry}><a className={styles.sectionLink} href="/learn/offline">Jornadas baixadas neste dispositivo</a></div>
    {studyMode === "ACCOUNT" && state === "ready" && <p role="status">Acesso pela sua conta verificada. <Link prefetch={false} href="/learn/conta#entrar-em-turma">Entrar em outra turma</Link></p>}
    {studyMode === "DEVICE" && redeemOpen && !needsAccount && <form id="journey-redeem-form" className={styles.redeemPanel} onSubmit={(event) => {
      event.preventDefault();
      void redeem();
    }}>
      <div>
        <strong>Adicionar Jornada</strong>
        <span>Digite o código J-... compartilhado pelo professor. O código só funciona em um perfil de estudo já autorizado neste dispositivo.</span>
      </div>
      <div className={styles.redeemControls}>
        <input
          aria-label="Código da Jornada"
          placeholder="J-ABC123"
          disabled={redeeming}
          value={redeemCode}
          onChange={(event) => {
            setRedeemCode(event.target.value.toUpperCase());
            setRedeemMessage("");
          }}
        />
        <button type="submit" disabled={redeeming || !redeemCode.trim()}>
          {redeeming ? "Validando…" : "Continuar"}
        </button>
      </div>
      {redeemMessage && <p role="status">{redeemMessage}</p>}
    </form>}

    {studyMode === "DEVICE" && redeemOpen && needsAccount && <div id="journey-redeem-form" className={styles.redeemPanel} role="alert">
      <div>
        <strong>Entre com sua conta para estudar</strong>
        <span>Por segurança, Jornadas não são mais liberadas informando nome, matrícula ou e-mail com um código.
          Acesse <Link prefetch={false} href="/learn?account=1">Minha conta</Link>, entre com Google e use o link de ingresso da turma
          ou o convite individual enviado pelo professor. Depois disso, as Jornadas publicadas da turma aparecem sem outro código.</span>
      </div>
      <button type="button" className={styles.liveBack} onClick={resetRedemption}>← tentar outro código</button>
    </div>}

    {state === "ready" && journeys.length > 0 && <div className={styles.libraryFilters} role="group" aria-label="Filtros de Jornadas">
      <label className={styles.libraryFilterField}>
        <span>Buscar</span>
        <input aria-label="Buscar jornadas" type="search" placeholder="Nome da Jornada" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <label className={styles.libraryFilterField}>
        <span>Turma</span>
        <span className={styles.librarySelect}>
          <select aria-label="Filtrar por turma" value={classroom} onChange={(event) => setClassroom(event.target.value)}>
            <option value="ALL">Todas as turmas</option>
            {classrooms.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </label>
      <label className={styles.libraryFilterField}>
        <span>Progresso</span>
        <span className={styles.librarySelect}>
          <select aria-label="Filtrar por estado" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="ALL">Todos os estados</option>
            <option value="NEW">Não iniciadas</option>
            <option value="ACTIVE">Em andamento</option>
            <option value="DONE">Concluídas</option>
          </select>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </label>
      {filtersActive && <div className={styles.journeyFilterSummary}>
        <span role="status">{filtered.length} de {journeys.length} {journeys.length === 1 ? "jornada" : "jornadas"}</span>
        <button type="button" className={styles.journeyFilterClear} onClick={() => { setQuery(""); setClassroom("ALL"); setStatus("ALL"); }}>Limpar filtros</button>
      </div>}
    </div>}

    {state === "loading" && <div role="status" className={styles.empty}>Carregando jornadas…</div>}
    {state === "error" && <div className={styles.error} role="alert">
      <p>Não foi possível carregar suas Jornadas.</p>
      <p>{loadError}</p>
      <div className={styles.journeyRecovery}>
        <button type="button" className={styles.button} onClick={() => void refreshJourneys()}>Tentar novamente</button>
        {accountRequired && <Link prefetch={false} href="/learn?account=1">Verificar minha conta</Link>}
      </div>
    </div>}
    {state === "ready" && groups.map((group) => <section className={styles.journeyGroup} key={group.items[0].classroomId}>
      <div className={styles.sectionHead}><div><span className={styles.groupLabel}>TURMA</span><h2>{group.name}</h2></div></div>
      <div className={styles.list}>{group.items.map((journey) => (
        <div className={styles.offlineJourneyRow} key={journey.classroomId + ":" + journey.id}>
          <Link prefetch={false} href={"/learn/journeys/" + journey.id} className={styles.card}>
            <div><span className={journeyStudyStatus(journey) === "ACTIVE" ? styles.journeyStatusActive : styles.journeyStatus}>{JOURNEY_STATUS_LABELS[journeyStudyStatus(journey)]}</span><h3>{journey.title}</h3>{journeyStudyStatus(journey) !== "DONE" && <p>{journeyCardDescription(journey)}</p>}</div>
            <span className={styles.percent}>{journey.progress.percent}%</span>
          </Link>
          {studyMode === "ACCOUNT" && offlineFeatureEnabled && journey.offlineAllowed && (
            <a className={styles.offlineDownloadLink}
              href={"/learn/offline?journey=" + encodeURIComponent(journey.id)}>
              Disponibilizar offline
            </a>
          )}
        </div>
      ))}</div>
    </section>)}
    {state === "ready" && journeys.length > 0 && !filtered.length && <div role="status" className={styles.empty}>Nenhuma jornada corresponde aos filtros atuais.</div>}
    {state === "ready" && journeys.length === 0 && (studyMode === "ACCOUNT"
      ? <EmptyStudyState state={learnEmptyState(accountClassrooms, classroomsFailed)} onRetry={() => void refreshJourneys()} />
      : <div className={styles.empty}>Nenhuma Jornada disponível neste dispositivo.</div>)}
  </>;
}
