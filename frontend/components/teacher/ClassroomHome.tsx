import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { useId, type KeyboardEvent } from "react";
import { ClassroomSymbol } from "@/components/ui/ClassroomSymbol";
import { ArenaGlyph, type ArenaGlyphName } from "@/components/arena/live/ArenaLiveChrome";
import ClassroomIntegrationWorkspace from "@/components/ClassroomIntegrationWorkspace";
import classroomHomeStyles from "@/components/ClassroomHome.module.css";
import type { ArenaData, Classroom, Student } from "@/lib/types";
import { classroomArenaCtaState } from "@/lib/classroom-arena-cta";
import { type ClassroomTab } from "@/lib/teacher-location";
import { CLASSROOM_ACCENT_SCOPE_CLASS, classroomThemePresentation } from "@/lib/classroom-theme";
import { ClassroomSessionHub } from "@/components/teacher/ClassroomSessionHub";
import { ClassroomHomeIngress } from "@/components/teacher/ClassroomHomeIngress";
import { ClassroomStudyAccessNotice } from "@/components/teacher/ClassroomStudyAccessNotice";
import type { Notify } from "@/components/ui";

const CLASSROOM_TABS: { id: ClassroomTab; label: string; icon: ArenaGlyphName }[] = [
  { id: "home", label: "Início", icon: "home" },
  { id: "journeys", label: "Jornadas", icon: "journeys" },
  { id: "activities", label: "Atividades", icon: "activities" },
];

/**
 * I2.2 — destinos legados que saem da navegação principal e
 * passam a ser alcançados por links contextuais. O destino pai fica marcado
 * quando a aba legada está aberta (deep link, reload ou link contextual).
 */
export const CLASSROOM_CONTEXT_PARENT: Partial<Record<ClassroomTab, ClassroomTab>> = {
  ranking: "home",
};

export function ClassroomWorkspaceTabs({ tab, onTabChange, activityCount, onOpenArena, onManageClassroom, arenaDisabled = false, arenaLive = false }: {
  tab: ClassroomTab;
  onTabChange: (tab: ClassroomTab) => void;
  activityCount: number;
  /** Abre a view Arena existente; nunca inicia sessão. */
  onOpenArena?: () => void;
  onManageClassroom: () => void;
  arenaDisabled?: boolean;
  arenaLive?: boolean;
}) {
  const badgeFor = (id: ClassroomTab) => {
    if (id === "activities" && activityCount > 0) return activityCount;
    return undefined;
  };
  const contextParent = CLASSROOM_CONTEXT_PARENT[tab];

  // Manual activation: arrows move focus without pushing browser history.
  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const index = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    tabs[next]?.focus();
  }

  return (
    <nav className="classroom-section-nav" aria-label="Navegação da turma">
      <div className="classroom-section-tabs" role="tablist" aria-label="Conteúdo da turma" onKeyDown={onTabKeyDown}>
        {CLASSROOM_TABS.map((item) => {
          const badge = badgeFor(item.id);
          const classes = ["classroom-section-tab"];
          if (tab === item.id) classes.push("active");
          if (contextParent === item.id) classes.push("parent-active");
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`classroom-tab-${item.id}`}
              aria-controls={`classroom-panel-${item.id}`}
              tabIndex={tab === item.id || contextParent === item.id ? 0 : -1}
              aria-selected={tab === item.id || contextParent === item.id}
              aria-label={contextParent === item.id ? "Início (Ranking aberto)" : undefined}
              data-tab={item.id}
              className={classes.join(" ")}
              onClick={() => onTabChange(item.id)}
            >
              <span aria-hidden="true"><ArenaGlyph name={item.icon} /></span>
              <strong>{item.label}</strong>
              {badge !== undefined && <small>{badge}</small>}
            </button>
          );
        })}
      </div>
      {onOpenArena && (
        <button
          type="button"
          className="classroom-section-arena"
          data-testid="classroom-bottom-nav-arena"
          onClick={onOpenArena}
          disabled={arenaDisabled}
          aria-label={arenaLive ? "Arena (sessão em andamento)" : "Arena"}
        >
          <span aria-hidden="true"><ArenaGlyph name="arena" /></span>
          <strong>Arena</strong>
          {arenaLive && <i className="classroom-section-arena-live" aria-hidden="true" />}
        </button>
      )}
      <button type="button" className="classroom-section-manage" data-testid="classroom-nav-manage"
        onClick={onManageClassroom}>
        <InterfaceSymbol icon="settings" size={18} />
        <strong>Gerenciar turma</strong>
      </button>
    </nav>
  );
}

/**
 * Atalho contextual para destinos legados fora da navegação
 * principal. Reaproveita a navegação por aba existente: sem rota nova nem dado novo.
 */
export function ClassroomContextLink({ label, description, onClick, back = false }: {
  label: string;
  description?: string;
  onClick: () => void;
  back?: boolean;
}) {
  return (
    <div className="classroom-context" data-testid="classroom-context">
      <button type="button" className="classroom-context-link" onClick={onClick}>
        {back && <InterfaceSymbol icon="back" />}
        <span className="classroom-context-copy">
          <strong>{label}</strong>
          {description && <small>{description}</small>}
        </span>
        {!back && <InterfaceSymbol icon="forward" />}
      </button>
    </div>
  );
}

/** A single full-row target: no nested buttons or redundant click handlers. */
function HomeShortcut({ title, description, action, onClick }: {
  title: string;
  description: string;
  action?: string;
  onClick: () => void;
}) {
  const descriptionId = useId();
  return (
    <button type="button" className={classroomHomeStyles.shortcut}
      aria-label={action === "Preparar" ? "Preparar atividades" : action || title} aria-describedby={descriptionId} onClick={onClick}>
      <span className={classroomHomeStyles.summaryCopy}>
        <strong>{title}</strong>
        <small id={descriptionId}>{description}</small>
      </span>
      <span className={classroomHomeStyles.shortcutAction} aria-hidden="true">
        {action && <span>{action}</span>}
        <InterfaceSymbol icon="chevron" size={18} />
      </span>
    </button>
  );
}

export function ClassroomHome({ classroom, gestureEnabled = false, data, students, currentSession, onOpenArena, onManageClassroom, onManageStudents, onManageIntegration, shareLink, onShareLinkUnavailable, notify, onStudyAccessUpdated, onTabChange, leaderboard, hub }: {
  classroom: Classroom;
  gestureEnabled?: boolean;
  data: ArenaData;
  students: Student[];
  currentSession?: ArenaData["sessions"][number];
  onOpenArena: () => void;
  onManageClassroom: () => void;
  onManageStudents: () => void;
  onManageIntegration: () => void;
  shareLink: { url: string; expiresAt: string } | null;
  onShareLinkUnavailable: () => void;
  notify: Notify;
  onStudyAccessUpdated: () => Promise<void>;
  onTabChange: (tab: ClassroomTab) => void;
  leaderboard: { student: Student; xp: number }[];
  /** v0.12.2 central da turma (APP_CLASSROOM_HUB_ENABLED); absent keeps the v0.12.1 panel. */
  hub?: {
    refreshClassroomDomain: (classroomId?: string) => Promise<void>;
    notify: Notify;
  };
}) {
  const activityCount = data.activities.filter((activity) => activity.classroomId === classroom.id).length;
  const sessionParticipants = currentSession
    ? data.sessionParticipants.filter((participant) => participant.sessionId === currentSession.id)
    : [];
  const presentParticipantCount = sessionParticipants.filter((participant) => participant.present).length;
  const arenaCta = classroomArenaCtaState(
    classroom.active !== false,
    currentSession ? (currentSession.title || "Sessão da Arena") : undefined,
  );
  const classroomTheme = classroomThemePresentation(classroom);

  return (
    <div className={classroomHomeStyles.home}>
      {!classroom.active && (
        <div className="context-warning">
          <div><strong>Turma inativa</strong><span>O histórico está preservado, mas novas sessões ficam desabilitadas até a reativação.</span></div>
        </div>
      )}
      <section className={`${classroomHomeStyles.hero} ${CLASSROOM_ACCENT_SCOPE_CLASS}`} style={classroomTheme.style} data-testid="classroom-home-hero" data-teach-gesture-surface={gestureEnabled ? "classroom" : undefined}>
        <span className={classroomHomeStyles.heroGlyph} aria-hidden="true" data-testid="classroom-home-glyph"><ClassroomSymbol icon={classroomTheme.icon} /></span>
        <div className={classroomHomeStyles.heroHeader}>
          <div className={classroomHomeStyles.identity}>
            <span className={classroomHomeStyles.eyebrow}>TURMA</span>
            <h2>{classroom.name}</h2>
            {classroom.code && <p className={classroomHomeStyles.internalCode}>Identificação interna da turma: <strong>{classroom.code}</strong> <small>(não é código de ingresso)</small></p>}
          </div>
        </div>
      </section>

      {!hub && <section aria-label="Sessão da Arena" style={classroomTheme.style} className={`${CLASSROOM_ACCENT_SCOPE_CLASS} ${classroomHomeStyles.sessionPanel} ${arenaCta.live ? classroomHomeStyles.sessionPanelLive : ""} ${arenaCta.disabled ? classroomHomeStyles.sessionPanelDisabled : ""}`} data-testid="classroom-session-panel">
        <div className={classroomHomeStyles.sessionCopy}>
          <span className={classroomHomeStyles.sessionIcon} aria-hidden="true"><ArenaGlyph name="arena" /></span>
          <div className={classroomHomeStyles.sessionText}>
            <div className={classroomHomeStyles.sessionHeading}>
              <span className={`${classroomHomeStyles.sessionKicker} ${arenaCta.live ? classroomHomeStyles.sessionKickerLive : ""}`}>
                {arenaCta.live && <i className={classroomHomeStyles.liveDot} aria-hidden />}
                {arenaCta.live ? arenaCta.eyebrow : "Arena"}
              </span>
              {!arenaCta.live && <span id="classroom-arena-idle-state" className={classroomHomeStyles.sessionStatus}>{arenaCta.title}</span>}
            </div>
            {arenaCta.live && <strong className={classroomHomeStyles.sessionTitle}>{arenaCta.title}</strong>}
            {arenaCta.description && <p>{arenaCta.description}</p>}
            {arenaCta.live && sessionParticipants.length > 0 && (
              <small className={classroomHomeStyles.sessionMeta}>
                {presentParticipantCount} de {students.length} {students.length === 1 ? "aluno" : "alunos"} · {presentParticipantCount === 1 ? "presente" : "presentes"}
              </small>
            )}
          </div>
        </div>

        <button
          className={`${classroomHomeStyles.sessionAction} ${
            arenaCta.tone === "start"
              ? classroomHomeStyles.sessionActionStart
              : arenaCta.tone === "resume"
                ? classroomHomeStyles.sessionActionResume
                : classroomHomeStyles.sessionActionDisabled
          }`}
          type="button"
          onClick={onOpenArena}
          disabled={arenaCta.disabled}
          data-testid="classroom-session-action"
          aria-describedby={!arenaCta.live && !arenaCta.disabled ? "classroom-arena-idle-state" : undefined}
        >
          {arenaCta.live ? <InterfaceSymbol icon="resume" /> : arenaCta.disabled ? <ArenaGlyph name="arena" /> : <InterfaceSymbol icon="forward" />}
          <span className={classroomHomeStyles.sessionActionContent}>
            <strong>{arenaCta.buttonLabel}</strong>
          </span>
        </button>
      </section>}

      {/* Keep the existing hub capability and lifecycle contract. */}
      {hub && (
        <div className={classroomHomeStyles.operationsGrid} data-testid="classroom-home-operations">
          <ClassroomSessionHub
            key={classroom.id}
            classroomId={classroom.id}
            onOpenArena={onOpenArena}
            refreshClassroomDomain={hub.refreshClassroomDomain}
            notify={hub.notify}
          />
        </div>
      )}

      <ClassroomStudyAccessNotice
        classroom={classroom}
        notify={notify}
        onUpdated={onStudyAccessUpdated}
      />

      <ClassroomHomeIngress
        key={classroom.id}
        classroomId={classroom.id}
        classroomActive={classroom.active !== false}
        shareLink={shareLink}
        onShareLinkUnavailable={onShareLinkUnavailable}
        onManage={onManageClassroom}
        onDecided={onStudyAccessUpdated}
        notify={notify}
      />

      <div className={classroomHomeStyles.overview} data-testid="classroom-home-overview">
        <section className={classroomHomeStyles.summaryGrid} aria-label="Resumo da turma" data-testid="classroom-summary">
          <h3 className={classroomHomeStyles.regionHeading}>Organização</h3>
          <div className={classroomHomeStyles.summaryCard}>
            <HomeShortcut
              title="Alunos"
              description={`${students.length} ${students.length === 1 ? "matrícula ativa" : "matrículas ativas"}`}
              action={students.length ? "Ver alunos" : "Adicionar alunos"}
              onClick={onManageStudents}
            />
          </div>
          <div className={classroomHomeStyles.summaryCard}>
            <HomeShortcut
              title="Atividades"
              description={`${activityCount} ${activityCount === 1 ? "atividade preparada" : "atividades preparadas"}`}
              action={activityCount ? "Ver atividades" : "Preparar"}
              onClick={() => onTabChange("activities")}
            />
          </div>
        </section>
        <section className={`classroom-ranking-summary ${classroomHomeStyles.rankingRegion}`} aria-label="Acompanhamento">
          <h3 className={classroomHomeStyles.regionHeading}>Acompanhamento</h3>
          <div data-testid="classroom-context">
            <HomeShortcut title="Ranking da turma" description="Pontuações e histórico de XP" onClick={() => onTabChange("ranking")} />
          </div>
          {leaderboard.some(row => row.xp !== 0) && <details>
            <summary><ArenaGlyph name="chevron-down" /> Ver resumo de XP</summary>
            <ol>{leaderboard.slice(0, 3).map(row => <li key={row.student.id}>
              <span>{row.student.nickname || row.student.name}</span><strong>{row.xp} XP</strong>
            </li>)}</ol>
          </details>}
        </section>
      </div>

      <ClassroomIntegrationWorkspace
        classroomId={classroom.id}
        studentCount={students.length}
        activityCount={activityCount}
        compact
        hideEmptyOnDesktop
        onManage={onManageIntegration}
      />

      <footer className={classroomHomeStyles.managementFooter} data-testid="classroom-management-footer">
        <button className={`button ghost ${classroomHomeStyles.manageButton}`}
          type="button" onClick={onManageClassroom}>
          <ArenaGlyph name="settings" /> Gerenciar turma
        </button>
      </footer>
    </div>
  );
}
