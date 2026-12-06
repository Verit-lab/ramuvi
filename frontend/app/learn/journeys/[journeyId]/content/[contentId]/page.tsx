"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import JourneyContentReader from "@/components/study/JourneyContentReader";
import { completeStudyContent, fetchStudyContent, fetchStudyJourney, fetchTeacherContentPreview, fetchTeacherStudyPreview, isInteractiveUnavailable, requiresActivityCompletion, shouldStartStudy, startStudyContent, studyDeviceClaims, type JourneyContentDetailView, type JourneyStudyView } from "@/lib/study-api";
import { completeVerifiedContent, fetchVerifiedContent, fetchVerifiedJourney, startVerifiedContent, verifiedStudyAccess } from "@/lib/verified-study-api";
import styles from "@/components/study/study.module.css";
import { journeyAccountAssets, journeyDeviceAssets, teacherAssets } from "@/lib/content-media";
import { isExcerptOfBody, studyExcerpt } from "@/lib/study-excerpt";

type ReaderData = { mode: "TEACHER" | "DEVICE" | "ACCOUNT"; token: string; journey: JourneyStudyView; content: JourneyContentDetailView };
type LoadError = { kind: "load" | "start"; message: string };

// Route and mode are isolated: a new journey/content/preview mounts a fresh reader,
// so no state, in-flight completion or key handler leaks across routes.
export default function ContentReaderPage() {
  const { journeyId, contentId } = useParams<{ journeyId: string; contentId: string }>();
  const searchParams = useSearchParams();
  const teacherPreview = searchParams.get("preview") === "teacher";
  return <ContentReader key={journeyId + ":" + contentId + ":" + (teacherPreview ? "teacher" : "learner")}
    journeyId={journeyId} contentId={contentId} teacherPreview={teacherPreview} />;
}

function ContentReader({ journeyId, contentId, teacherPreview }: { journeyId: string; contentId: string; teacherPreview: boolean }) {
  const router = useRouter();
  const query = teacherPreview ? "?preview=teacher" : "";
  const journeyHref = `/learn/journeys/${journeyId}${query}`;
  const [data, setData] = useState<ReaderData | null>(null);
  const [loadError, setLoadError] = useState<LoadError | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadNonce, setLoadNonce] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const completingRef = useRef(false);
  const mountedRef = useRef(true);
  // Explicit recovery reloads by GET only; the start POST is never repeated automatically.
  const skipStartRef = useRef(false);

  useLayoutEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  const resolveAsset = useMemo(() => !data ? undefined
    : data.mode === "TEACHER" ? teacherAssets
      : data.mode === "ACCOUNT" ? journeyAccountAssets(journeyId, contentId)
        : journeyDeviceAssets(journeyId, contentId, data.token),
  [data, journeyId, contentId]);

  useEffect(() => {
    let active = true;
    const skipStart = skipStartRef.current;
    const valid = (journey: JourneyStudyView, content: JourneyContentDetailView) => {
      const projected = journey.modules.flatMap(module => module.contents).find(item => item.id === contentId);
      if (journey.id !== journeyId || content.id !== contentId || !projected) throw new Error("Os dados recebidos não correspondem a este conteúdo.");
      if (!teacherPreview && (projected.state === "LOCKED" || content.state === "LOCKED")) throw new Error("Este conteúdo ainda está bloqueado.");
      return projected;
    };
    const accept = (next: ReaderData) => {
      if (!active) return;
      try { const projected = valid(next.journey, next.content); next = { ...next, content: { ...next.content, state: projected.state } }; } catch (caught) {
        setData(null);
        setLoadError({ kind: "load", message: caught instanceof Error ? caught.message : "Não foi possível abrir este conteúdo." });
        setLoading(false); return;
      }
      setData(next); setCompletionError(null); setLoading(false);
    };
    const fail = (error: LoadError) => { if (active) { setData(null); setLoadError(error); setLoading(false); } };
    const startFailed = (caught: unknown) => fail({ kind: "start", message: "Não foi possível registrar o início deste conteúdo." + (caught instanceof Error && caught.message ? " " + caught.message : "") });
    (async () => {
      if (teacherPreview) {
        try {
          const [journey, content] = await Promise.all([fetchTeacherStudyPreview(journeyId), fetchTeacherContentPreview(journeyId, contentId)]);
          accept({ mode: "TEACHER", token: "", journey, content });
        } catch { fail({ kind: "load", message: "Não foi possível abrir a prévia deste conteúdo." }); }
        return;
      }
      let accountMode = false;
      try {
        const access = await verifiedStudyAccess();
        accountMode = access.mode === "ACCOUNT";
      } catch (caught) {
        // Never fall back to a device claim after a verified account is denied.
        fail({ kind: "load", message: caught instanceof Error ? caught.message : "Não foi possível validar sua conta." });
        return;
      }
      if (!active) return;
      if (accountMode) {
        let journey: JourneyStudyView, content: JourneyContentDetailView;
        try {
          [journey, content] = await Promise.all([fetchVerifiedJourney(journeyId), fetchVerifiedContent(journeyId, contentId)]);
        } catch (caught) { fail({ kind: "load", message: caught instanceof Error ? caught.message : "Não foi possível abrir este conteúdo." }); return; }
        if (!active) return;
        try { valid(journey, content); } catch (caught) {
          fail({ kind: "load", message: caught instanceof Error ? caught.message : "Não foi possível abrir este conteúdo." }); return;
        }
        if (!skipStart && shouldStartStudy(content)) {
          try { journey = await startVerifiedContent(journeyId, contentId); } catch (caught) { startFailed(caught); return; }
        }
        accept({ mode: "ACCOUNT", token: "", journey, content });
        return;
      }
      for (const claim of studyDeviceClaims()) {
        if (!active) return;
        let journey: JourneyStudyView, content: JourneyContentDetailView;
        try {
          [journey, content] = await Promise.all([fetchStudyJourney(journeyId, claim.token), fetchStudyContent(journeyId, contentId, claim.token)]);
        } catch { continue; }
        if (!active) return;
        try { valid(journey, content); } catch (caught) {
          fail({ kind: "load", message: caught instanceof Error ? caught.message : "Não foi possível abrir este conteúdo." }); return;
        }
        if (!skipStart && shouldStartStudy(content)) {
          // A failed start is ambiguous: never try another device token after it.
          try { journey = await startStudyContent(journeyId, contentId, claim.token); } catch (caught) { startFailed(caught); return; }
        }
        accept({ mode: "DEVICE", token: claim.token, journey, content });
        return;
      }
      fail({ kind: "load", message: "Não foi possível abrir este conteúdo. Ele pode estar bloqueado ou sua identificação de estudo pode ter expirado." });
    })();
    return () => { active = false; };
  }, [journeyId, contentId, teacherPreview, loadNonce]);

  function reloadGetOnly() {
    skipStartRef.current = true;
    setLoading(true); setData(null); setLoadError(null);
    setLoadNonce(n => n + 1);
  }

  const navigation = useMemo(() => {
    if (!data) return { previous: null, next: null, position: 0, total: 0, moduleTitle: "Jornada" };
    const flat = data.journey.modules.flatMap(module => module.contents.map(content => ({ ...content, moduleTitle: module.title })));
    const index = flat.findIndex(content => content.id === contentId);
    return { previous: index > 0 ? flat[index - 1] : null, next: index >= 0 && index < flat.length - 1 ? flat[index + 1] : null, position: index + 1, total: flat.length, moduleTitle: flat[index]?.moduleTitle || "Jornada" };
  }, [data, contentId]);

  // Footer links and arrow shortcuts share one gate: learners never reach a LOCKED
  // neighbour (teacher preview is exempt). The right arrow only follows an existing
  // link; it never concludes a content, because completion must stay a deliberate click.
  const contentHref = (id: string) => `/learn/journeys/${journeyId}/content/${id}${query}`;
  const previousHref = navigation.previous && (teacherPreview || navigation.previous.state !== "LOCKED") ? contentHref(navigation.previous.id) : null;
  const nextHref = navigation.next && (teacherPreview || (data?.content.state === "COMPLETED" && navigation.next.state !== "LOCKED"))
    ? contentHref(navigation.next.id)
    : null;
  useEffect(() => {
    if (completing || loading || completionError !== null || loadError) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (completingRef.current) return;
      if (document.querySelector("dialog[open], [role='dialog'][aria-modal='true']")) return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
      if (arrowKeysBelongToTarget(event.target)) return;
      const href = event.key === "ArrowLeft" ? previousHref : nextHref;
      if (!href) return;
      event.preventDefault();
      router.push(href);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previousHref, nextHref, router, completing, loading, completionError, loadError]);

  const canComplete = !!data && data.mode !== "TEACHER" && !loading && !loadError && completionError === null
    && (data.content.state === "CURRENT" || data.content.state === "AVAILABLE")
    && !isInteractiveUnavailable(data.content) && !requiresActivityCompletion(data.content);

  async function conclude() {
    if (!data || !canComplete || completingRef.current) return;
    completingRef.current = true;
    setCompleting(true);
    try {
      const updated = data.mode === "ACCOUNT"
        ? await completeVerifiedContent(journeyId, contentId)
        : await completeStudyContent(journeyId, contentId, data.token);
      if (!mountedRef.current) return;
      if (updated.id !== journeyId) throw new Error("A resposta não corresponde a esta jornada.");
      const confirmed = updated.modules.flatMap(module => module.contents).find(content => content.id === contentId);
      if (confirmed?.state !== "COMPLETED") throw new Error("O servidor ainda não confirmou este conteúdo como concluído. Verifique o progresso antes de continuar.");
      updated.newlyUnlockedAchievements.forEach((achievement) => window.dispatchEvent(new CustomEvent("arena:achievement-unlocked", { detail: { title: achievement.title, description: achievement.description } })));
      const next = updated.modules.flatMap(module => module.contents).find(content => content.state === "CURRENT");
      router.push(next && next.id !== contentId ? `/learn/journeys/${journeyId}/content/${next.id}` : `/learn/journeys/${journeyId}`);
    } catch (caught) {
      if (!mountedRef.current) return;
      // Keep the material; another completion only after an authoritative re-read.
      completingRef.current = false;
      setCompleting(false);
      setCompletionError(caught instanceof Error && caught.message ? caught.message : "Verifique o progresso antes de tentar novamente.");
    }
  }

  if (loadError && !data) return <div className={styles.error} role="alert">
    {loadError.kind === "start" ? <><strong>Não foi possível iniciar este conteúdo.</strong> {loadError.message}</> : loadError.message}
    <div className={styles.readerErrorAction}>
      <button type="button" className={styles.button} onClick={reloadGetOnly} disabled={loading}>Tentar novamente</button>{" "}
      <Link prefetch={false} href={journeyHref}>Voltar à Jornada</Link>
    </div>
  </div>;
  if (!data || data.journey.id !== journeyId || data.content.id !== contentId || (data.mode === "TEACHER") !== teacherPreview) return <div className={styles.empty} role="status">Carregando conteúdo…</div>;

  const nextOpen = navigation.next && navigation.next.state !== "LOCKED";
  return <div className={styles.readerView}>
    {teacherPreview && <div className={styles.teacherPreviewBar}><span><strong>Prévia do professor</strong> · leitura sem registrar progresso</span><a href={`/teach?journey=${encodeURIComponent(journeyId)}`}>Editar jornada</a></div>}
    <header className={styles.readerTopbar} aria-label="Navegação do conteúdo">
      <div className={styles.readerTopbarRow}>
        <Link prefetch={false} className={styles.readerBackLink} href={journeyHref} onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) mountedRef.current = false; }} aria-label={"Voltar à Jornada — " + navigation.moduleTitle}>
          <span className={styles.readerBackArrow} aria-hidden="true">←</span>
          <span>Voltar à Jornada</span>
        </Link>
        <span className={styles.readerPositionBadge} aria-label={"Conteúdo " + navigation.position + " de " + navigation.total + " na Jornada"} title="Posição na Jornada (não indica progresso)">
          {navigation.position} de {navigation.total}
        </span>
      </div>
      <div className={styles.readerPositionTrack} aria-hidden="true">
        <span style={{ width: (navigation.total ? Math.min(100, navigation.position / navigation.total * 100) : 0) + "%" }} />
      </div>
    </header>
    <div className={styles.readerScaled}>
      <div className={styles.readerHeading}><p className={styles.eyebrow}>Capítulo · {navigation.moduleTitle}</p><h1>{data.content.title}</h1>{studyExcerpt(data.content.description, 220) && !isExcerptOfBody(data.content.description, data.content.body) && <p>{studyExcerpt(data.content.description, 220)}</p>}</div>
      <JourneyContentReader key={journeyId + ":" + contentId + ":" + data.mode} content={data.content} resolveAsset={resolveAsset} />
    </div>
    {completionError !== null && <div className={styles.error} role="alert">
      <strong>Não foi possível confirmar a conclusão.</strong>{completionError && " " + completionError}
      <div className={styles.readerErrorAction}>
        <button type="button" className={styles.button} onClick={reloadGetOnly} disabled={loading}>{loading ? "Verificando…" : "Verificar progresso"}</button>
      </div>
    </div>}
    {loadError && completionError === null && <div className={styles.error} role="alert">{loadError.message}</div>}
    <footer className={styles.readerFooter} aria-label="Navegação entre conteúdos">
      <div className={styles.readerFooterPrevious}>
        {previousHref && !completing && !loading && <Link prefetch={false} className={styles.readerPreviousLink} href={previousHref}
          title={navigation.previous!.title} aria-label={"Conteúdo anterior: " + navigation.previous!.title}
          aria-keyshortcuts="ArrowLeft">
          <span className={styles.readerPreviousArrow} aria-hidden="true">←</span>
          <span className={styles.readerPreviousText}>
            <span className={styles.readerPreviousMeta}>Conteúdo anterior</span>
            <span className={styles.readerPreviousTitle}>{navigation.previous!.title}</span>
          </span>
        </Link>}
      </div>
      <div className={styles.readerFooterAction}>
        {teacherPreview
          ? (nextHref
            ? <Link prefetch={false} className={styles.readerPrimary} href={nextHref} aria-keyshortcuts="ArrowRight">Próximo conteúdo <span aria-hidden="true">→</span></Link>
            : <Link prefetch={false} className={styles.readerPrimary} href={journeyHref}>Voltar à Jornada</Link>)
          : data.content.state === "COMPLETED"
            ? (nextHref
              ? <Link prefetch={false} className={styles.readerPrimary} href={nextHref} aria-keyshortcuts="ArrowRight">Próximo conteúdo <span aria-hidden="true">→</span></Link>
              : <Link prefetch={false} className={styles.readerPrimary} href={journeyHref}>Voltar à Jornada</Link>)
            : isInteractiveUnavailable(data.content)
            // ADR-0090: the server refuses start/complete; never offer a completion that cannot count.
            ? <button type="button" className={styles.readerPrimary} disabled aria-describedby="interactive-unavailable-notice">
              Conclusão indisponível
            </button>
            : data.content.state === "LOCKED"
            ? <Link prefetch={false} className={styles.readerPrimary} href={journeyHref}>Voltar à Jornada</Link>
            : requiresActivityCompletion(data.content)
            ? <div className={styles.readerErrorAction}>
                <p role="status">{data.content.completionRule === "ACTIVITY_GRADED"
                  ? "Esta etapa será concluída após a avaliação da atividade."
                  : "Esta etapa será concluída após a entrega da atividade."}</p>
                {data.mode === "ACCOUNT" && <Link prefetch={false} className={styles.sectionLink} href="/learn/activities">Consultar atividades disponíveis</Link>}
                <button type="button" className={styles.readerPrimary} disabled={loading} onClick={reloadGetOnly}>Verificar progresso</button>
              </div>
            : <button type="button" className={styles.readerPrimary} disabled={completing || !canComplete} aria-busy={completing} onClick={conclude}>
              {completing ? "Concluindo…" : nextOpen ? "Concluir e continuar" : "Concluir conteúdo"}
              {!completing && nextOpen && <span aria-hidden="true">→</span>}
            </button>}
      </div>
    </footer>
  </div>;
}

// Arrows keep their own meaning in form fields, editable text, and anything
// that scrolls sideways (wide code blocks and tables).
function arrowKeysBelongToTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest("input, textarea, select, [role='slider'], [role='tablist']")) return true;
  for (let element: HTMLElement | null = target; element && element !== document.body; element = element.parentElement) {
    const overflowX = window.getComputedStyle(element).overflowX;
    if ((overflowX === "auto" || overflowX === "scroll") && element.scrollWidth > element.clientWidth) return true;
  }
  return false;
}
