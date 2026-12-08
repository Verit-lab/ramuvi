import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { type Notify } from "@/components/ui";
import { deleteClassroom as deleteClassroomApi, updateClassroom as updateClassroomApi } from "@/lib/classroom-api";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import type { InterfaceSymbolId } from "@/lib/interface-symbols";
import type { ManagementTab } from "@/lib/teacher-location";
import { ClassroomJoinLinkPanel } from "./ClassroomJoinLinkPanel";
import { errorMessage } from "./format";
import { ClassroomSymbol } from "@/components/ui/ClassroomSymbol";
import type { ArenaData, Classroom, ClassroomThemeColor, ClassroomThemeIcon } from "@/lib/types";
import { CLASSROOM_ACCENT_SCOPE_CLASS, CLASSROOM_THEME_COLORS, CLASSROOM_THEME_ICONS, classroomThemePresentation } from "@/lib/classroom-theme";

const SETTINGS_SECTIONS: readonly {id: ManagementTab; label: string; description: string; group: string; icon: InterfaceSymbolId}[] = [
  { id: "students", label: "Alunos", description: "Matrículas e participantes", group: "Pessoas", icon: "people" },
  { id: "entry", label: "Ingresso", description: "Convites e solicitações", group: "Pessoas", icon: "entry" },
  { id: "history", label: "Histórico", description: "Registros de sessões e XP", group: "Acompanhamento", icon: "history" },
  { id: "identification", label: "Identificação", description: "Nome e código interno", group: "Configurações", icon: "identity" },
  { id: "appearance", label: "Aparência", description: "Cor e símbolo da turma", group: "Configurações", icon: "appearance" },
  { id: "study", label: "Espaço de estudo", description: "Disponibilidade das Jornadas", group: "Configurações", icon: "study" },
  { id: "integrations", label: "Integrações", description: "Plataformas conectadas", group: "Configurações", icon: "integrations" },
  { id: "administration", label: "Gerenciamento", description: "Status, arquivamento e exclusão", group: "Administração", icon: "settings" },
];
type ManagementSection = ManagementTab | "home";

// Wide viewports expose the full document; narrow ones keep routed drill-down.
const WIDE_MANAGEMENT = "(min-width: 1200px)";
const sectionAnchor = (id: ManagementTab) => "classroom-settings-" + (
  id === "identification" ? "general" : id === "administration" ? "status" : id
);
function subscribeWide(callback: () => void) {
  const media = window.matchMedia(WIDE_MANAGEMENT);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const readWide = () => window.matchMedia(WIDE_MANAGEMENT).matches;
const serverWide = () => false;


/** Native button radios also support conventional arrow-key navigation. */
function navigateAppearanceRadios(event: KeyboardEvent<HTMLDivElement>) {
  const keys = ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
  const index = radios.findIndex(radio => radio === event.target);
  if (index < 0 || !radios.length) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? radios.length - 1
    : (index + (event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1) + radios.length) % radios.length;
  radios[next].focus();
  radios[next].click();
}


export function ClassroomManagementPage({
  classroom,
  data,
  currentSession,
  initialAction = "general",
  section = "home",
  onSectionChange,
  studentsContent,
  historyContent,
  integrationsContent,
  onBack,
  onDeleted,
  notify,
  shareUrl,
  onShareLinkIssued,
  onShareLinkRevoked,
  refreshClassroomDomain,
}: {
  classroom: Classroom;
  data: ArenaData;
  currentSession?: ArenaData["sessions"][number];
  initialAction?: "general" | "delete";
  section?: ManagementSection;
  onSectionChange: (section: ManagementSection) => void;
  studentsContent: ReactNode;
  historyContent: ReactNode;
  integrationsContent: ReactNode;
  onBack: () => void;
  onDeleted: () => void;
  notify: Notify;
  shareUrl: string | null;
  onShareLinkIssued: (url: string, expiresAt: string) => void;
  onShareLinkRevoked: () => void;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const wide = useSyncExternalStore(subscribeWide, readWide, serverWide);
  const [visibleSection, setVisibleSection] = useState<ManagementTab>("students");
  const [lastSection, setLastSection] = useState(section);
  const [name, setName] = useState(classroom.name);
  const [code, setCode] = useState(classroom.code);
  const [themeColor, setThemeColor] = useState<ClassroomThemeColor>(classroom.themeColor ?? "emerald");
  const [themeIcon, setThemeIcon] = useState<ClassroomThemeIcon>(classroom.themeIcon ?? "code");
  const [busy, setBusy] = useState(false);
  const [managementAction, setManagementAction] = useState<"archive" | "delete" | null>(
    initialAction === "delete" ? "delete" : null,
  );
  const [deleteConfirmation, setDeleteConfirmation] = useState("");

  const previousFocusSection = useRef<ManagementSection | null>(null);
  useEffect(() => {
    const sectionChanged = previousFocusSection.current !== section;
    previousFocusSection.current = section;
    const frame = requestAnimationFrame(() => {
      // A resize is not navigation. Keep an active control in the retained
      // section instead of moving keyboard focus to its heading.
      const retained = section !== "home" ? document.getElementById(sectionAnchor(section)) : null;
      if (!sectionChanged && retained?.contains(document.activeElement)) return;
      if (wide && section !== "home") {
        const target = document.getElementById(sectionAnchor(section));
        target?.scrollIntoView({ block: "start", behavior: "instant" });
        target?.setAttribute("tabindex", "-1");
        target?.focus({ preventScroll: true });
      } else {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
        heading.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [section, wide]);

  useEffect(() => {
    if (!wide) return;
    let frame = 0;
    const update = () => {
      const offset = (document.querySelector(".app-topbar")?.getBoundingClientRect().height ?? 72) + 24;
      let current: ManagementTab = "students";
      for (const item of SETTINGS_SECTIONS) {
        const target = document.getElementById(sectionAnchor(item.id));
        if (target && target.getBoundingClientRect().top <= offset + 8) current = item.id;
      }
      const scroller = document.scrollingElement;
      if (scroller && scroller.scrollTop > 0 && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 3) current = "administration";
      setVisibleSection(current);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    const content = document.getElementById("classroom-settings-content");
    if (content) observer.observe(content);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, [wide]);

  function selectSection(id: ManagementTab) {
    if (wide && section === id) {
      document.getElementById(sectionAnchor(id))?.scrollIntoView({ block: "start", behavior: "instant" });
    } else onSectionChange(id);
  }

  const hasActiveSession = Boolean(
    currentSession && currentSession.status === "ACTIVE" && !currentSession.endedAt,
  );
  const enrollmentCount = data.enrollments.filter((item) => item.classroomId === classroom.id).length;
  const sessionCount = data.sessions.filter((session) => session.classroomId === classroom.id).length;
  const activityCount = data.activities.filter((activity) => activity.classroomId === classroom.id).length;
  const scoreCount = data.scoreEvents.filter((event) => event.classroomId === classroom.id).length;
  const deleteConfirmed = deleteConfirmation === classroom.name;
  const hasUnsavedChanges = name.trim() !== classroom.name
    || code.trim() !== classroom.code.trim()
    || themeColor !== (classroom.themeColor ?? "emerald")
    || themeIcon !== (classroom.themeIcon ?? "code");
  const appearancePreview = classroomThemePresentation({ ...classroom, themeColor, themeIcon });

  const savedIdentity = JSON.stringify([classroom.id, classroom.name, classroom.code, classroom.themeColor, classroom.themeIcon]);
  const [previousIdentity, setPreviousIdentity] = useState(savedIdentity);
  if (previousIdentity !== savedIdentity) {
    setPreviousIdentity(savedIdentity);
    setName(classroom.name);
    setCode(classroom.code);
    setThemeColor(classroom.themeColor ?? "emerald");
    setThemeIcon(classroom.themeIcon ?? "code");
  }
  const actionContext = JSON.stringify([classroom.id, initialAction]);
  const [previousActionContext, setPreviousActionContext] = useState(actionContext);
  if (previousActionContext !== actionContext) {
    setPreviousActionContext(actionContext);
    setDeleteConfirmation("");
    setManagementAction(initialAction === "delete" ? "delete" : null);
  } else if (lastSection !== section && section !== "administration") {
    setDeleteConfirmation("");
    setManagementAction(null);
  }
  if (lastSection !== section) setLastSection(section);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);

  function backToClassroom() {
    if (hasUnsavedChanges && !window.confirm("Há alterações não salvas nesta turma. Deseja descartá-las?")) return;
    onBack();
  }

  async function save() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await updateClassroomApi({
        id: classroom.id,
        name: name.trim(),
        code: code.trim(),
        active: classroom.active !== false,
        themeColor,
        themeIcon,
        studentStudyAccessEnabled: classroom.studentStudyAccessEnabled ?? false,
      });
      await refreshClassroomDomain(classroom.id);
      notify("Configurações da turma salvas.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(archived: boolean) {
    if (busy || (archived && hasActiveSession)) return;
    if (hasUnsavedChanges) { notify("Salve as alterações de identificação e aparência primeiro.", "error"); return; }
    setBusy(true);
    try {
      await updateClassroomApi({
        id: classroom.id,
        name: classroom.name,
        code: classroom.code,
        active: !archived,
        themeColor: classroom.themeColor ?? "emerald",
        themeIcon: classroom.themeIcon ?? "code",
        studentStudyAccessEnabled: classroom.studentStudyAccessEnabled ?? false,
      });
      await refreshClassroomDomain(classroom.id);
      notify(archived ? "Turma arquivada. O histórico foi preservado." : "Turma reativada.");
      setManagementAction(null);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function setStudyAccess(enabled: boolean) {
    if (busy || enabled === classroom.studentStudyAccessEnabled) return;
    if (hasUnsavedChanges) { notify("Salve as alterações de identificação e aparência primeiro.", "error"); return; }
    setBusy(true);
    try {
      await updateClassroomApi({
        id: classroom.id,
        name: classroom.name,
        code: classroom.code,
        active: classroom.active !== false,
        themeColor: classroom.themeColor ?? "emerald",
        themeIcon: classroom.themeIcon ?? "code",
        studentStudyAccessEnabled: enabled,
      });
      await refreshClassroomDomain(classroom.id);
      notify(enabled
        ? "Espaço de estudo disponibilizado aos alunos."
        : "As Jornadas foram ocultadas. O progresso dos alunos foi preservado.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function removeClassroom() {
    if (busy || hasActiveSession || !deleteConfirmed) return;
    if (hasUnsavedChanges) { notify("Salve as alterações de identificação e aparência primeiro.", "error"); return; }
    setBusy(true);
    try {
      await deleteClassroomApi(classroom.id, deleteConfirmation);
      await refreshClassroomDomain();
      notify("Turma excluída definitivamente. Os cadastros globais dos alunos foram preservados.");
      onDeleted();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  const saveControl = <button className="button primary management-save" type="button" disabled={busy || !name.trim() || !hasUnsavedChanges} onClick={() => { void save(); }}>
    {busy ? "Salvando..." : "Salvar alterações"}
  </button>;

  function renderSection(target: ManagementTab) {
    return (
      target === "students" ? <div id="classroom-settings-students" className="management-data-section stack-lg">{wide && <h3 className="management-section-title">Alunos</h3>}{studentsContent}</div>
            : target === "history" ? <div id="classroom-settings-history" className="management-data-section stack-lg">{wide && <h3 className="management-section-title">Histórico</h3>}{historyContent}</div>
            : target === "integrations" ? <section id="classroom-settings-integrations" className="management-data-section stack-lg">
                <div className="classroom-settings-section-heading"><h3>Integrações</h3><p>Plataformas vinculadas a esta turma. Contas e sincronização são gerenciadas na central de integrações.</p></div>
                {integrationsContent}
              </section>
            : target === "identification" ? <section id="classroom-settings-general" className="classroom-settings-card">
            <div className="classroom-settings-section-heading">
              <span className="eyebrow accent">GERAL</span>
              <h3>Dados da turma</h3>
              <p>Defina como a turma é identificada na Ramuvi.</p>
            </div>

            <div className="classroom-settings-fields">
              <label className="field">
                <span>Nome da turma</span>
                <input className="input" value={name} onChange={(event) => setName(event.target.value)} />
              </label>
              <label className="field">
                <span>Código interno <small>(opcional)</small></span>
                <input className="input" value={code} onChange={(event) => setCode(event.target.value)} />
                <small className="classroom-settings-help">Identificador administrativo. Não serve para ingresso de alunos.</small>
              </label>
            </div>
          </section>
          : target === "appearance" ? <section id="classroom-settings-appearance" className="classroom-settings-card">
            {wide && <h3 className="management-section-title">Aparência</h3>}
            <div className="classroom-settings-appearance">
              <div className={`classroom-appearance-preview classroom-settings-preview ${CLASSROOM_ACCENT_SCOPE_CLASS}`} style={appearancePreview.style}>
                <span className="classroom-appearance-preview-icon" aria-hidden><ClassroomSymbol icon={appearancePreview.icon} size={28} /></span>
                <div>
                  <small>Pré-visualização</small>
                  <strong>{name.trim() || classroom.name}</strong>
                  {code.trim() && <span>{code.trim()}</span>}
                </div>
              </div>

              <div className="field">
                <span className="appearance-field-title">Cor da turma <small>{CLASSROOM_THEME_COLORS.find(option => option.id === themeColor)?.label}</small></span>
                <div className="classroom-color-picker" role="radiogroup" aria-label="Cor da turma" onKeyDown={navigateAppearanceRadios}>
                  {CLASSROOM_THEME_COLORS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={themeColor === option.id}
                      tabIndex={themeColor === option.id ? 0 : -1}
                      aria-label={option.label}
                      title={option.label}
                      className={themeColor === option.id ? "classroom-color-swatch selected" : "classroom-color-swatch"}
                      style={{ "--classroom-accent-dark": option.value, "--classroom-accent-light": option.lightValue } as CSSProperties}
                      onClick={() => setThemeColor(option.id)}
                    >
                      {themeColor === option.id && <span>✓</span>}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="appearance-field-title">Símbolo da turma <small>{CLASSROOM_THEME_ICONS.find(option => option.id === themeIcon)?.label}</small></span>
                <div className="classroom-icon-picker classroom-settings-icon-picker" role="radiogroup" aria-label="Ícone da turma" onKeyDown={navigateAppearanceRadios}>
                  {CLASSROOM_THEME_ICONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={themeIcon === option.id}
                      tabIndex={themeIcon === option.id ? 0 : -1}
                      className={themeIcon === option.id ? "classroom-icon-choice selected" : "classroom-icon-choice"}
                      onClick={() => setThemeIcon(option.id)}
                      title={option.label}
                      aria-label={option.label}
                    >
                      <strong><ClassroomSymbol icon={option.id} size={24} /></strong>
                      <small>{option.label}</small>
                      {themeIcon === option.id && <span className="appearance-selected-mark"><InterfaceSymbol icon="check" size={12} /></span>}
                    </button>
                  ))}
                </div>
              </div>

            </div>
          </section>
          : target === "entry" ? <div id="classroom-settings-entry" className="classroom-settings-join">
            <ClassroomJoinLinkPanel classroomId={classroom.id} classroomActive={classroom.active !== false}
              notify={notify} shareUrl={shareUrl}
              onShareLinkIssued={onShareLinkIssued} onShareLinkRevoked={onShareLinkRevoked} />
          </div>
          : target === "study" ? <section id="classroom-settings-study" className="classroom-settings-card">
            <div className="classroom-settings-section-heading">
              <span className="eyebrow accent">ESPAÇO DE ESTUDO</span>
              <h3>Jornadas dos alunos</h3>
              <p>Disponibilize as Jornadas publicadas no espaço de estudo. As sessões da Arena não são afetadas.</p>
            </div>
            <button
              className="classroom-study-access"
              type="button"
              role="switch"
              aria-checked={classroom.studentStudyAccessEnabled}
              disabled={busy}
              onClick={() => { void setStudyAccess(!classroom.studentStudyAccessEnabled); }}
            >
              <span>
                <strong>Disponibilizar Jornadas para os alunos</strong>
                <small>{classroom.studentStudyAccessEnabled ? "Disponível no espaço de estudo" : "Oculto do espaço de estudo"}</small>
              </span>
              <i className={classroom.studentStudyAccessEnabled ? "active" : ""} aria-hidden><b /></i>
            </button>
          </section>
          : <>
          <section id="classroom-settings-status" className="classroom-settings-card">
            <div className="classroom-settings-section-heading">
              <span className="eyebrow accent">STATUS</span>
              <h3>{classroom.active === false ? "Turma arquivada" : "Turma ativa"}</h3>
              <p>
                {classroom.active === false
                  ? "Fora do fluxo operacional diário, com histórico preservado."
                  : "Disponível para alunos, atividades e novas aulas."}
              </p>
            </div>

            <div className="classroom-status-summary">
              <div>
                <span>Turma</span>
                <strong>{classroom.active === false ? "Arquivada" : "Ativa"}</strong>
              </div>
              <div>
                <span>Aula</span>
                <strong>{hasActiveSession ? "Em andamento" : "Sem aula aberta"}</strong>
              </div>
            </div>
          </section>

          <section id="classroom-settings-lifecycle" className="classroom-settings-card">
            <div className="classroom-settings-section-heading">
              <span className="eyebrow accent">CICLO DE VIDA</span>
              <h3>{classroom.active === false ? "Reativar turma" : "Arquivar turma"}</h3>
              <p>
                {classroom.active === false
                  ? "Retorne a turma ao fluxo operacional."
                  : "Retire a turma do uso diário preservando alunos, atividades, sessões, histórico e XP."}
              </p>
            </div>

            {classroom.active === false ? (
              <button className="button primary full" type="button" disabled={busy} onClick={() => { void setArchived(false); }}>
                Reativar turma
              </button>
            ) : managementAction !== "archive" ? (
              <button className="button ghost full" type="button" onClick={() => setManagementAction("archive")}>
                Arquivar turma
              </button>
            ) : (
              <div className="classroom-lifecycle-confirmation">
                {hasActiveSession ? (
                  <div className="inline-note warning">
                    Há uma sessão em andamento. Encerre-a antes de arquivar a turma.
                    <button className="button ghost full" type="button" onClick={() => setManagementAction(null)}>Voltar</button>
                  </div>
                ) : (
                  <>
                    <strong>Arquivar “{classroom.name}”?</strong>
                    <p>O histórico será preservado e a turma poderá ser reativada depois.</p>
                    <div className="confirm-actions">
                      <button className="button ghost" type="button" onClick={() => setManagementAction(null)}>Cancelar</button>
                      <button className="button primary" type="button" disabled={busy} onClick={() => { void setArchived(true); }}>
                        Confirmar
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          <section id="classroom-settings-danger" className="classroom-settings-card classroom-settings-danger">
            <div className="classroom-settings-section-heading">
              <span className="eyebrow danger-eyebrow">ZONA DE RISCO</span>
              <h3>Excluir esta turma</h3>
              <p>A exclusão é permanente e remove todos os dados pertencentes a esta turma.</p>
            </div>

            <div className="classroom-delete-impact">
              <span>{enrollmentCount} vínculo(s)</span>
              <span>{activityCount} atividade(s)</span>
              <span>{sessionCount} sessão(ões)</span>
              <span>{scoreCount} evento(s) de XP</span>
            </div>

            {managementAction !== "delete" ? (
              <button className="button danger-outline full" type="button" onClick={() => setManagementAction("delete")}>
                Excluir esta turma
              </button>
            ) : hasActiveSession ? (
              <div className="classroom-delete-confirmation">
                <strong>Há uma sessão em andamento.</strong>
                <p>Encerre a sessão antes da exclusão definitiva para não interromper participantes conectados.</p>
                <button className="button ghost" type="button" onClick={() => setManagementAction(null)}>Voltar</button>
              </div>
            ) : (
              <div className="classroom-delete-confirmation">
                <strong>Esta ação não pode ser desfeita.</strong>
                <p>Digite exatamente o nome completo da turma:</p>
                <code className="classroom-delete-name">{classroom.name}</code>
                <label className="field">
                  <span>Nome completo da turma</span>
                  <input
                    className="input"
                    autoComplete="off"
                    value={deleteConfirmation}
                    onChange={(event) => setDeleteConfirmation(event.target.value)}
                    placeholder={classroom.name}
                  />
                </label>
                <div className="confirm-actions">
                  <button
                    className="button ghost"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setManagementAction(null);
                      setDeleteConfirmation("");
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    className="button danger"
                    type="button"
                    disabled={busy || !deleteConfirmed}
                    onClick={() => { void removeClassroom(); }}
                  >
                    {busy ? "Excluindo..." : "Excluir definitivamente"}
                  </button>
                </div>
              </div>
            )}
          </section>
          </>
    );
  }

  return (
    <div className="classroom-settings-page classroom-management-page stack-lg" data-management-section={section} data-management-layout={wide ? "wide" : "compact"}>
      <header className="management-heading">
        <button type="button" className="management-back" onClick={section === "home" ? backToClassroom : () => onSectionChange("home")}>
          <InterfaceSymbol icon="back" /> {section === "home" ? "Voltar para a turma" : "Voltar ao gerenciamento"}
        </button>
        <h2 ref={heading} tabIndex={-1}>{wide || section === "home" ? "Gerenciar turma" : SETTINGS_SECTIONS.find(item => item.id === section)?.label}</h2>
        <p>{classroom.name}</p>
        {!wide && (section === "identification" || section === "appearance" || hasUnsavedChanges) && saveControl}
      </header>
      <div className="management-layout">
        <aside className="management-sidebar">
        <nav className="management-navigation" aria-label="Seções das configurações da turma">
          {[...new Set(SETTINGS_SECTIONS.map(item => item.group))].map(group => (
            <div className="management-nav-group" key={group}>
              <p>{group}</p>
              {SETTINGS_SECTIONS.filter(item => item.group === group).map(item => (
                <button type="button" key={item.id} aria-label={item.label}
                  aria-current={wide ? (visibleSection === item.id ? "location" : undefined) : (section === item.id ? "page" : undefined)} aria-controls={wide || section === item.id ? sectionAnchor(item.id) : undefined} onClick={() => selectSection(item.id)}>
                  <InterfaceSymbol icon={item.icon} />
                  <span><strong>{item.label}</strong><small>{item.description}</small></span>
                  <InterfaceSymbol icon="chevron" size={16} />
                </button>
              ))}
            </div>
          ))}
        </nav>
        {wide && saveControl}
        </aside>
        {(wide || section !== "home") && <div className="classroom-settings-main management-main" id="classroom-settings-content">
          {SETTINGS_SECTIONS.filter(item => wide || item.id === section).map(item => (
            // Keep the same keyed section across breakpoints: the current
            // section must retain its input, filters and pending reads.
            <Fragment key={item.id}>{renderSection(item.id)}</Fragment>
          ))}
        </div>}
      </div>
    </div>
  );
}
