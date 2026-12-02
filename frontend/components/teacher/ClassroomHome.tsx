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
  { id: "students", label: "Alunos", icon: "groups" },
  { id: "ranking", label: "Ranking", icon: "ranking" },
  { id: "history", label: "Histórico", icon: "history" },
];

/**
 * I2.1 — destinos legados que, abaixo de 1024px, saem da barra inferior e
 * passam a ser alcançados por links contextuais. O destino pai fica marcado
 * quando a aba legada está aberta (deep link, reload ou link contextual).
 */
export const CLASSROOM_MOBILE_PARENT: Partial<Record<ClassroomTab, ClassroomTab>> = {
  ranking: "students",
  history: "home",
};

export function ClassroomWorkspaceTabs({ tab, onTabChange, studentCount, activityCount, onOpenArena, arenaDisabled = false, arenaLive = false }: {
  tab: ClassroomTab;
  onTabChange: (tab: ClassroomTab) => void;
  studentCount: number;
  activityCount: number;
  /** Abre a view Arena existente; nunca inicia sessão. Só visível < 1024px. */
  onOpenArena?: () => void;
  arenaDisabled?: boolean;
  arenaLive?: boolean;
}) {
  const badgeFor = (id: ClassroomTab) => {
    if (id === "students") return studentCount;
    if (id === "activities") return activityCount;
    return undefined;
  };
  const mobileParent = CLASSROOM_MOBILE_PARENT[tab];

  return (
    <nav className="classroom-section-nav" aria-label="Navegação da turma">
      <div className="classroom-section-tabs" role="tablist" aria-label="Conteúdo da turma">
        {CLASSROOM_TABS.map((item) => {
          const badge = badgeFor(item.id);
          const legacy = item.id in CLASSROOM_MOBILE_PARENT;
          const classes = ["classroom-section-tab"];
          if (tab === item.id) classes.push("active");
          if (legacy) classes.push("classroom-section-tab-desktop-only");
          if (mobileParent === item.id) classes.push("parent-active");
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-label={mobileParent === item.id ? (tab === "ranking" ? "Alunos (Ranking aberto)" : "Início (Histórico aberto)") : undefined}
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
          aria-label={arenaLive ? "Arena (aula em andamento)" : "Arena"}
        >
          <span aria-hidden="true"><ArenaGlyph name="arena" /></span>
          <strong>Arena</strong>
          {arenaLive && <i className="classroom-section-arena-live" aria-hidden="true" />}
        </button>
      )}
    </nav>
  );
}

/**
 * Atalho contextual (somente < 1024px) para destinos legados fora da barra
 * inferior. Reaproveita a navegação por aba existente: sem rota nova nem dado novo.
 */
export function ClassroomMobileContextLink({ label, description, onClick, back = false }: {
  label: string;
  description?: string;
  onClick: () => void;
  back?: boolean;
}) {
  return (
    <div className="classroom-mobile-context" data-testid="classroom-mobile-context">
      <button type="button" className="classroom-mobile-context-link" onClick={onClick}>
        {back && <span aria-hidden="true">←</span>}
        <span className="classroom-mobile-context-copy">
          <strong>{label}</strong>
          {description && <small>{description}</small>}
        </span>
        {!back && <span aria-hidden="true">→</span>}
      </button>
    </div>
  );
}

export function ClassroomHome({ classroom, data, students, currentSession, onOpenArena, onManageClassroom, onManageIntegration, shareLink, onShareLinkUnavailable, notify, onStudyAccessUpdated, onTabChange, hub }: {
  classroom: Classroom;
  data: ArenaData;
  students: Student[];
  currentSession?: ArenaData["sessions"][number];
  onOpenArena: () => void;
  onManageClassroom: () => void;
  onManageIntegration: () => void;
  shareLink: { url: string; expiresAt: string } | null;
  onShareLinkUnavailable: () => void;
  notify: Notify;
  onStudyAccessUpdated: () => Promise<void>;
  onTabChange: (tab: ClassroomTab) => void;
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
    currentSession?.title,
  );
  const classroomTheme = classroomThemePresentation(classroom);

  return (
    <div className="stack-lg">
      {!classroom.active && (
        <div className="context-warning">
          <div><strong>Turma inativa</strong><span>O histórico está preservado, mas novas aulas ficam desabilitadas até a reativação.</span></div>
          <button className="button small" onClick={onManageClassroom}>Gerenciar turma</button>
        </div>
      )}
      <section className={`${classroomHomeStyles.hero} ${CLASSROOM_ACCENT_SCOPE_CLASS}`} style={classroomTheme.style} data-testid="classroom-home-hero">
        <div className={classroomHomeStyles.heroHeader}>
          <div className={classroomHomeStyles.identity}>
            <span className="eyebrow accent">INÍCIO DA TURMA</span>
            <h2>{classroom.name}</h2>
            {classroom.code && <p className={classroomHomeStyles.internalCode}>Identificação interna da turma: <strong>{classroom.code}</strong> <small>(não é código de ingresso)</small></p>}
          </div>

          <div className={classroomHomeStyles.headerActions}>
            <button
              className={`button ghost ${classroomHomeStyles.manageButton}`}
              onClick={onManageClassroom}
            >
              Gerenciar turma
            </button>
          </div>
        </div>

        {!hub && <div className={`${classroomHomeStyles.sessionPanel} ${arenaCta.live ? classroomHomeStyles.sessionPanelLive : ""} ${arenaCta.disabled ? classroomHomeStyles.sessionPanelDisabled : ""}`} data-testid="classroom-session-panel">
          <div className={classroomHomeStyles.sessionCopy}>
            <span className={`${classroomHomeStyles.sessionKicker} ${arenaCta.live ? classroomHomeStyles.sessionKickerLive : ""}`}>
              {arenaCta.live && <i className={classroomHomeStyles.liveDot} aria-hidden />}
              {arenaCta.live ? "AULA EM ANDAMENTO" : "AULA AO VIVO"}
            </span>
            <strong className={classroomHomeStyles.sessionTitle}>
              {arenaCta.live
                ? arenaCta.title
                : arenaCta.disabled
                  ? "Arena indisponível"
                  : "Nenhuma aula em andamento"}
            </strong>
            <p>{arenaCta.description}</p>
            {arenaCta.live && sessionParticipants.length > 0 && (
              <small className={classroomHomeStyles.sessionMeta}>
                {presentParticipantCount} de {students.length} aluno(s) presente(s)
              </small>
            )}
          </div>

          <button
            className={`${classroomHomeStyles.sessionAction} ${
              arenaCta.tone === "start"
                ? classroomHomeStyles.sessionActionStart
                : arenaCta.tone === "resume"
                  ? classroomHomeStyles.sessionActionResume
                  : classroomHomeStyles.sessionActionDisabled
            }`}
            onClick={onOpenArena}
            disabled={arenaCta.disabled}
            data-testid="classroom-session-action"
          >
            <span className={classroomHomeStyles.sessionActionIcon} aria-hidden>{arenaCta.icon}</span>
            <span className={classroomHomeStyles.sessionActionContent}>
              <strong>{arenaCta.buttonLabel}</strong>
              <small>{arenaCta.supportingLabel}</small>
            </span>
          </button>
        </div>}
      </section>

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

      <section className={classroomHomeStyles.summaryGrid} aria-label="Resumo da turma" data-testid="classroom-summary">
        <div className={classroomHomeStyles.summaryCard}>
          <div className={classroomHomeStyles.summaryCopy}>
            <strong>Alunos</strong>
            <small>{students.length} vínculos ativos nesta turma</small>
          </div>
          <button type="button" className="button ghost small" onClick={() => onTabChange("students")}>Ver alunos</button>
        </div>
        <div className={classroomHomeStyles.summaryCard}>
          <div className={classroomHomeStyles.summaryCopy}>
            <strong>Atividades</strong>
            <small>{activityCount} conteúdos preparados</small>
          </div>
          <button type="button" className="button ghost small" onClick={() => onTabChange("activities")}>Ver atividades</button>
        </div>
      </section>

      <ClassroomIntegrationWorkspace
        classroomId={classroom.id}
        studentCount={students.length}
        activityCount={activityCount}
        onManage={onManageIntegration}
      />

    </div>
  );
}
