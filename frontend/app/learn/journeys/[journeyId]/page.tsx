"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchStudyJourney, fetchTeacherStudyPreview, studyDeviceClaims, type JourneyContentView, type JourneyStudyView } from "@/lib/study-api";
import { fetchVerifiedJourney, verifiedStudyAccess } from "@/lib/verified-study-api";
import { progressBarAttributes } from "@/lib/learn-home-state";
import styles from "@/components/study/study.module.css";
import { contentStudyExcerpt } from "@/lib/study-excerpt";

function moduleProgress(contents: JourneyContentView[]) {
  const completed = contents.filter((content) => content.state === "COMPLETED").length;
  return { completed, total: contents.length };
}

function CheckIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7.5"/></svg>; }
function CurrentIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7.5 16 12l-7 4.5z"/></svg>; }
function ChevronIcon({ collapsed }: { collapsed: boolean }) { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={collapsed ? "m7 9 5 5 5-5" : "m7 15 5-5 5 5"}/></svg>; }
function PendingIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/></svg>; }
function LockIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>; }
function ReviewIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 12s3.4-5.5 9.2-5.5 9.2 5.5 9.2 5.5-3.4 5.5-9.2 5.5S2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.7"/></svg>; }

// CURRENT from the server means "next eligible content", not proof the learner started it.
function stateLabelFor(state: JourneyContentView["state"]) {
  return state === "COMPLETED" ? "Concluído" : state === "CURRENT" ? "Próximo conteúdo" : state === "AVAILABLE" ? "Disponível" : "Bloqueado";
}

function ContentRow({ journeyId, content, preview = false, teacherLocked = false, trail = false }: { journeyId: string; content: JourneyContentView; preview?: boolean; teacherLocked?: boolean; trail?: boolean }) {
  const locked = !preview && content.state === "LOCKED";
  const completed = !preview && content.state === "COMPLETED";
  const stateLabel = stateLabelFor(content.state);
  const chapterNotReleased = preview && teacherLocked;
  const excerpt = !trail && contentStudyExcerpt(content.description, content.title);
  const marker = preview || content.state === "CURRENT" || content.state === "AVAILABLE" ? <CurrentIcon /> : completed ? <CheckIcon /> : locked ? <LockIcon /> : <PendingIcon />;
  const lockedHint = teacherLocked ? "Aguarde a liberação deste capítulo pelo professor." : "Conclua o conteúdo anterior para avançar.";
  const action = completed ? "Revisar" : preview ? "Abrir conteúdo" : content.state === "CURRENT" ? "Abrir conteúdo" : "Abrir";
  const body = <>
    <span className={`${styles.studyMarker} ${styles[`studyMarker${preview ? "AVAILABLE" : content.state}`]}`} aria-hidden="true">{marker}</span>
    <span className={styles.studyContentText}><strong>{content.title}</strong>{excerpt && <span>{excerpt}</span>}{!preview && <small>{locked ? `${stateLabel} · ${lockedHint}` : stateLabel}</small>}{chapterNotReleased && <small>Capítulo ainda não liberado</small>}</span>
    {!locked && <span className={styles.studyContinue}>{trail ? action : <>{completed ? <ReviewIcon /> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>}<span className={styles.studyVisuallyHidden}>{action}</span></>}</span>}
  </>;
  const className = `${trail ? styles.studyTrailNode : styles.studyContentRow} ${locked ? styles.studyContentLocked : !preview && content.state === "CURRENT" ? styles.studyContentCurrent : ""}`;
  return locked
    ? <div className={className} aria-disabled="true">{body}</div>
    : <Link prefetch={false} className={className} href={`/learn/journeys/${journeyId}/content/${content.id}${preview ? "?preview=teacher" : ""}`}>{body}</Link>;
}

function learnerJourneyDescription(description: string | null | undefined) {
  if (!description) return "";
  const normalized = description.trim().toLowerCase();
  const technicalDescriptions = [
    "estrutura preservada a partir do markdown fornecido.",
    "estrutura preservada a partir do texto fornecido.",
    "estrutura preservada a partir do notion fornecido.",
  ];
  return technicalDescriptions.includes(normalized) ? "" : description.trim();
}

function currentContent(journey: JourneyStudyView) {
  for (const journeyModule of journey.modules) {
    const content = journeyModule.contents.find((item) => item.state === "CURRENT");
    if (content) return { moduleTitle: journeyModule.title, content };
  }
  return null;
}

export default function JourneyStudyPage() {
  const { journeyId } = useParams<{ journeyId: string }>();
  const searchParams = useSearchParams();
  const teacherPreview = searchParams.get("preview") === "teacher";
  const [attempt, setAttempt] = useState(0);
  // Keyed child: state never leaks across journeys, preview mode or retries.
  return <JourneyStudyContent key={`${journeyId}:${teacherPreview ? "preview" : "learner"}:${attempt}`} journeyId={journeyId} teacherPreview={teacherPreview} onRetry={() => setAttempt((value) => value + 1)} />;
}

const JOURNEY_VIEW_KEY = "ramuvi.learn.journeyView";

/**
 * Presentation-only preference (no academic data); default Lista. Safe as a lazy initializer:
 * the first (server and hydration) render only shows the loading state, which does not depend
 * on the view mode, and the parent remounts this content per journey/preview/retry.
 */
function storedViewMode(teacherPreview: boolean): "list" | "trail" {
  if (teacherPreview || typeof window === "undefined") return "list";
  try { return window.localStorage.getItem(JOURNEY_VIEW_KEY) === "trail" ? "trail" : "list"; } catch { return "list"; }
}

/** Learners start with fully completed chapters collapsed; the teacher preview starts expanded. */
function initiallyCollapsedModules(journey: JourneyStudyView, teacherPreview: boolean) {
  if (teacherPreview) return new Set<string>();
  return new Set(journey.modules
    .map((journeyModule, index) => ({ key: journeyModule.id || `module-${index}`, contents: journeyModule.contents }))
    .filter(({ contents }) => contents.length > 0 && contents.every((content) => content.state === "COMPLETED"))
    .map(({ key }) => key));
}

function JourneyStudyContent({ journeyId, teacherPreview, onRetry }: { journeyId: string; teacherPreview: boolean; onRetry: () => void }) {
  const [journey, setJourney] = useState<JourneyStudyView | null>(null);
  const [error, setError] = useState("");
  const [collapsedModules, setCollapsedModules] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<"list" | "trail">(() => storedViewMode(teacherPreview));
  function chooseView(mode: "list" | "trail") {
    setViewMode(mode);
    // The teacher preview never touches the learner's stored preference.
    if (teacherPreview) return;
    try { window.localStorage.setItem(JOURNEY_VIEW_KEY, mode); } catch {}
  }
  const showTrail = viewMode === "trail";
  useEffect(() => { let active = true;
    // The journey arrives once per mount (keyed parent), so the initial collapse is set with it.
    const receive = (data: JourneyStudyView) => {
      if (data.id !== journeyId) { setError("A resposta não corresponde a esta Jornada."); return; }
      setCollapsedModules(initiallyCollapsedModules(data, teacherPreview));
      setJourney(data);
    };
    (async () => {
    if (teacherPreview) {
      try { const data = await fetchTeacherStudyPreview(journeyId); if (active) receive(data); }
      catch { if (active) setError("Não foi possível abrir a prévia desta jornada."); }
      return;
    }
    try {
      const access = await verifiedStudyAccess();
      if (!active) return;
      if (access.mode === "ACCOUNT") {
        // A verified session must not fall back to device tokens if access is denied.
        const data = await fetchVerifiedJourney(journeyId);
        if (active) receive(data);
        return;
      }
    } catch (caught) {
      if (active) setError(caught instanceof Error ? caught.message : "Não foi possível validar seu acesso.");
      return;
    }
    for (const claim of studyDeviceClaims()) { if (!active) return; try { const data = await fetchStudyJourney(journeyId, claim.token); if (active) receive(data); return; } catch {} }
    if (active) setError("Não foi possível abrir esta jornada.");
  })(); return () => { active = false; }; }, [journeyId, teacherPreview]);

  // Fallback keys use the original module index, computed before any filtering.
  const moduleKeys = journey ? journey.modules.map((journeyModule, index) => journeyModule.id || `module-${index}`) : [];

  const backHref = teacherPreview ? "/teach" : "/learn/journeys";
  const backLink = <Link prefetch={false} href={backHref} className={styles.studyBack}>← Voltar para Jornadas</Link>;

  if (error) return <div className={styles.studyView}>
    {backLink}
    <div className={styles.error} role="alert"><p>{error}</p><button type="button" className={styles.button} onClick={onRetry}>Tentar novamente</button></div>
  </div>;
  if (!journey) return <div className={styles.empty} role="status">Carregando jornada…</div>;

  function toggleModule(key: string) {
    setCollapsedModules((currentSet) => {
      const next = new Set(currentSet);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const current = !teacherPreview ? currentContent(journey) : null;
  const currentExcerpt = current ? contentStudyExcerpt(current.content.description, current.content.title) : "";
  const contentCount = (total: number) => `${total} ${total === 1 ? "conteúdo" : "conteúdos"}`;
  const percent = progressBarAttributes(journey.progress.percent, "Progresso da jornada")["aria-valuenow"];
  return <div className={`${styles.studyView} ${styles.journeyRefined}`} data-teacher-preview={teacherPreview ? "true" : undefined}>
    {teacherPreview && <div className={styles.teacherPreviewBar}><span><strong>ⓘ Prévia do professor</strong><span className={styles.previewDetail}> · sem registrar progresso</span></span><a href={`/teach?journey=${encodeURIComponent(journeyId)}`}>Editar jornada</a></div>}
    <header className={styles.studyHeader}>
      <div className={styles.journeyTitleRow}><Link prefetch={false} href={backHref} className={styles.journeyBackIcon} aria-label="Voltar para Jornadas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 5-7 7 7 7M5 12h14"/></svg></Link><h1 className={styles.studyTitle}>{journey.title}</h1></div>
      {learnerJourneyDescription(journey.description) && <p className={styles.studyLead}>{learnerJourneyDescription(journey.description)}</p>}
      {!teacherPreview && <div className={styles.studyProgressNumber}><strong>{percent}%</strong><span>concluído</span></div>}
    </header>
    {!teacherPreview && <><div className={styles.studyProgressTrack} {...progressBarAttributes(journey.progress.percent, "Progresso da jornada")}><span style={{ width: `${percent}%` }} /></div>
    <div className={styles.studyProgressMeta}><span>{journey.progress.completedContents} de {journey.progress.totalContents} conteúdos concluídos</span><span className={styles.studyProgressCompactPercent}>{percent}%</span></div>
    {current && journey.progress.totalContents > 1 && !showTrail && <Link prefetch={false} className={styles.studyResume} href={`/learn/journeys/${journey.id}/content/${current.content.id}`}><span className={styles.resumeIcon}><CurrentIcon /></span><span><small>PRÓXIMO CONTEÚDO · {current.moduleTitle}</small><strong>{current.content.title}</strong>{currentExcerpt && <em>{currentExcerpt}</em>}</span><b>Abrir conteúdo</b></Link>}
    {journey.progress.totalContents > 0 && journey.progress.completedContents === journey.progress.totalContents && <div className={styles.studyComplete}><span><CheckIcon /></span><div><small>JORNADA CONCLUÍDA</small><strong>Você concluiu todos os conteúdos.</strong></div></div>}</>}

    <div className={styles.studyModulesToolbar}>
      <span>{journey.modules.length} {journey.modules.length === 1 ? "capítulo" : "capítulos"}</span>
      <div className={styles.studyViewSwitch} role="group" aria-label="Apresentação da jornada">
        <button type="button" aria-pressed={!showTrail} onClick={() => chooseView("list")}>Lista</button>
        <button type="button" aria-pressed={showTrail} onClick={() => chooseView("trail")}>Trilha</button>
      </div>
      {!showTrail && journey.modules.length > 1 && <div><button type="button" onClick={() => setCollapsedModules(new Set(moduleKeys))}>Recolher tudo</button><button type="button" onClick={() => setCollapsedModules(new Set())}>Expandir tudo</button></div>}
    </div>
    {journey.modules.length === 0 ? <div className={styles.empty} role="status">Nenhum capítulo disponível nesta jornada.</div> : showTrail ? <ol className={styles.studyTrail} aria-label="Trilha da jornada">{journey.modules.map((journeyModule, moduleIndex) => {
      const progress = moduleProgress(journeyModule.contents);
      const teacherLocked = journey.releasedChapterCount != null && moduleIndex >= journey.releasedChapterCount;
      return <li className={styles.studyTrailChapter} key={moduleKeys[moduleIndex]}>
        <header className={styles.studyTrailChapterHeader}>
          <div>{journey.modules.length > 1 && <span>Capítulo {String(moduleIndex + 1).padStart(2, "0")}</span>}<h2>{journeyModule.title}</h2></div>
          <span>{teacherPreview ? contentCount(progress.total) : teacherLocked ? `${contentCount(progress.total)} · Bloqueado` : `${progress.completed}/${progress.total} concluídos`}</span>
        </header>
        {journeyModule.contents.length === 0 ? <p className={styles.studyLead}>Nenhum conteúdo neste capítulo.</p> :
          <ol className={styles.studyTrailSteps} data-trail-layout={progress.total === 1 ? "single" : progress.total === 2 ? "vertical" : "zigzag"} aria-label={`Conteúdos de ${journeyModule.title}`}>
            {journeyModule.contents.map((content, index) => <li key={content.id} className={styles.studyTrailStep}>
              <ContentRow journeyId={journey.id} content={content} preview={teacherPreview} teacherLocked={teacherLocked} trail />
              {index < journeyModule.contents.length - 1 && <svg className={styles.studyTrailConnector} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path d={progress.total === 2 ? "M50 0 V30" : "M25 0 C25 15 75 15 75 30"} fill="none" vectorEffect="non-scaling-stroke" />
              </svg>}
            </li>)}
          </ol>}

      </li>;
    })}</ol> : <div className={styles.studyModules}>{journey.modules.map((journeyModule, moduleIndex) => {
      const progress = moduleProgress(journeyModule.contents);
      const moduleKey = moduleKeys[moduleIndex];
      const collapsed = collapsedModules.has(moduleKey);
      const hasCurrent = !teacherPreview && journeyModule.contents.some((content) => content.state === "CURRENT");
      return <section className={`${styles.studyModule} ${collapsed ? styles.studyModuleCollapsed : ""} ${hasCurrent ? styles.studyModuleActive : ""}`} key={moduleKey} aria-labelledby={`module-${moduleIndex}`}>

        <div className={styles.studyModuleBody}>
          <header className={styles.studyModuleHeader}>
            <button type="button" className={styles.studyModuleToggle} onClick={() => toggleModule(moduleKey)} aria-expanded={!collapsed} aria-controls={`module-contents-${moduleIndex}`}>
              <span className={styles.studyModuleHeading}><h2 id={`module-${moduleIndex}`}>{journey.modules.length > 1 && <span className={styles.journeyChapterNumber} aria-hidden="true">{String(moduleIndex + 1).padStart(2,"0")} · </span>}{journeyModule.title}</h2>{journeyModule.description && <p>{journeyModule.description}</p>}</span>
              <span className={styles.studyModuleMeta}><span className={styles.studyModuleCount}>{teacherPreview ? contentCount(progress.total) : `${progress.completed}/${progress.total}`}</span><span className={styles.studyModuleChevron} aria-hidden="true"><ChevronIcon collapsed={collapsed} /></span></span>
            </button>
          </header>
          <div className={styles.studyContents} id={`module-contents-${moduleIndex}`} hidden={collapsed}>{!collapsed && journeyModule.contents.map((content) => <ContentRow key={content.id} journeyId={journey.id} content={content} preview={teacherPreview} teacherLocked={journey.releasedChapterCount != null && moduleIndex >= journey.releasedChapterCount} />)}</div>
        </div>
      </section>;
    })}</div>}
  </div>;
}
