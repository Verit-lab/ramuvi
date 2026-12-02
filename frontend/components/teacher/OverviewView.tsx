import { useEffect, useState } from "react";
import { Badge, type Notify } from "@/components/ui";
import { updateClassroom as updateClassroomApi } from "@/lib/classroom-api";
import { errorMessage } from "./format";
import { EmptyState, Metric } from "./ui";
import { ClassroomCreateModal } from "./ClassroomCreateModal";
import { buildClassroomCardCounts, loadRecentClassroomIds, orderOverviewClassrooms, type ClassroomSortMode } from "@/lib/classroom-overview";
import type { ArenaData, Classroom } from "@/lib/types";
import { CLASSROOM_ACCENT_SCOPE_CLASS, classroomThemePresentation } from "@/lib/classroom-theme";

export function OverviewView({ data, onSelectClassroom, onManageClassroom, notify, refreshClassroomDomain }: {
  data: ArenaData;
  onSelectClassroom: (classroomId: string) => void;
  onManageClassroom: (classroomId: string, intent: "general" | "delete") => void;
  notify: Notify;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
}) {
  const [filter, setFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<ClassroomSortMode>("RECENT");
  const [recentClassroomIds] = useState<string[]>(() => loadRecentClassroomIds());
  const [createOpen, setCreateOpen] = useState(false);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);
  const [platformsByClassroomId, setPlatformsByClassroomId] = useState<Record<string, string[]>>({});

  useEffect(() => {
    let active = true;
    import("@/lib/classroom-integrations")
      // Skip the request entirely if the view unmounted while the chunk loaded.
      .then(({ fetchClassroomIntegrationState }) => (active ? fetchClassroomIntegrationState() : null))
      .then((state) => {
        if (active && state) setPlatformsByClassroomId(state.platformsByClassroomId);
      })
      .catch(() => {
        if (active) setPlatformsByClassroomId({});
      });
    return () => {
      active = false;
    };
  }, []);

  const activeSessions = data.sessions.filter((session) => session.status === "ACTIVE" && !session.endedAt);
  const activeCount = data.classrooms.filter((classroom) => classroom.active).length;
  const inactiveCount = data.classrooms.length - activeCount;
  const filteredClassrooms = data.classrooms.filter((classroom) => {
    if (filter === "ACTIVE") return classroom.active;
    if (filter === "INACTIVE") return !classroom.active;
    return true;
  });
  const visibleClassrooms = orderOverviewClassrooms(filteredClassrooms, {
    query,
    sortMode,
    selectedClassroomId: data.activeClassroomId,
    activeSessionClassroomIds: activeSessions.map((session) => session.classroomId),
    recentClassroomIds,
  });
  const activeClassroomIds = new Set(data.classrooms.filter((classroom) => classroom.active).map((classroom) => classroom.id));
  const activeEnrollments = data.enrollments.filter((enrollment) => enrollment.active && activeClassroomIds.has(enrollment.classroomId));
  const hasActiveFilters = Boolean(query.trim()) || filter !== "ALL";
  const cardCounts = buildClassroomCardCounts(data.enrollments, data.activities);
  const liveSessionByClassroomId = new Map([...activeSessions].reverse().map((session) => [session.classroomId, session] as const));

  useEffect(() => {
    if (!openCardMenuId) return;
    const menuId = openCardMenuId;
    const triggerFor = () =>
      document.querySelector<HTMLButtonElement>(`[data-card-menu-trigger="${CSS.escape(menuId)}"]`);
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpenCardMenuId(null);
      triggerFor()?.focus();
    }
    function onPointerDown(event: PointerEvent) {
      const wrap = triggerFor()?.closest(".classroom-card-menu-wrap");
      if (wrap && event.target instanceof Node && wrap.contains(event.target)) return;
      setOpenCardMenuId(null);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [openCardMenuId]);

  async function toggleClassroomActive(classroom: Classroom) {
    const hasActiveSession = activeSessions.some(
      (session) => session.classroomId === classroom.id,
    );

    if (classroom.active && hasActiveSession) {
      notify("Encerre a sessão ativa antes de desativar esta turma.");
      setOpenCardMenuId(null);
      return;
    }

    try {
      await updateClassroomApi({
        id: classroom.id,
        name: classroom.name,
        code: classroom.code,
        active: !classroom.active,
        studentStudyAccessEnabled: classroom.studentStudyAccessEnabled ?? false,
      });
      await refreshClassroomDomain(classroom.id);
      notify(classroom.active ? "Turma desativada." : "Turma reativada.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setOpenCardMenuId(null);
    }
  }

  function clearOverviewFilters() {
    setQuery("");
    setFilter("ALL");
  }

  return (
    <div className="stack-lg overview-page">
      <header className="overview-page-header">
        <div>
          <span className="eyebrow accent">TURMAS</span>
          <h1>Suas turmas</h1>
          <p>Encontre rapidamente uma turma e continue o trabalho no contexto certo.</p>
        </div>
        <button className="button primary overview-new-classroom" onClick={() => setCreateOpen(true)}>
          + Nova turma
        </button>
      </header>

      <div className="metrics-grid overview-metrics" aria-label="Resumo das turmas">
        <Metric label="Turmas ativas" value={activeCount.toString()} hint={`${data.classrooms.length} cadastradas`} />
        <Metric label="Matrículas ativas" value={activeEnrollments.length.toString()} hint="vínculos, não alunos únicos" />
        <Metric label="Atividades" value={data.activities.length.toString()} hint="conteúdo preparado" />
        <Metric label="Sessões da Arena" value={activeSessions.length.toString()} hint="em andamento agora" />
      </div>

      <div className="overview-toolbar">
        <div className="overview-toolbar-main">
          <div className="segmented-control" aria-label="Filtrar turmas">
            <button className={filter === "ALL" ? "active" : ""} aria-pressed={filter === "ALL"} onClick={() => setFilter("ALL")}>Todas <span>{data.classrooms.length}</span></button>
            <button className={filter === "ACTIVE" ? "active" : ""} aria-pressed={filter === "ACTIVE"} onClick={() => setFilter("ACTIVE")}>Ativas <span>{activeCount}</span></button>
            <button className={filter === "INACTIVE" ? "active" : ""} aria-pressed={filter === "INACTIVE"} onClick={() => setFilter("INACTIVE")}>Inativas <span>{inactiveCount}</span></button>
          </div>

          <label className="overview-search">
            <span aria-hidden="true">⌕</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nome ou código"
              aria-label="Buscar turma por nome ou código"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpar busca"
                title="Limpar busca"
              >
                ×
              </button>
            )}
          </label>

          <select
            className="select overview-sort"
            value={sortMode}
            onChange={(event) => setSortMode(event.target.value as ClassroomSortMode)}
            aria-label="Ordenar cards das turmas"
          >
            <option value="RECENT">Acesso recente</option>
            <option value="NAME_ASC">Nome A–Z</option>
            <option value="NAME_DESC">Nome Z–A</option>
            <option value="CODE_ASC">Código A–Z</option>
            <option value="CODE_DESC">Código Z–A</option>
          </select>
        </div>
      </div>

      {data.classrooms.length > 0 && (
        <div className="overview-results-meta" aria-live="polite">
          <span>{visibleClassrooms.length} {visibleClassrooms.length === 1 ? "turma" : "turmas"}</span>
          {hasActiveFilters && (
            <button type="button" onClick={clearOverviewFilters}>Limpar filtros</button>
          )}
        </div>
      )}

      {!data.classrooms.length ? (
        <EmptyState
          title="Crie sua primeira turma"
          text="Turmas é o ponto de entrada da Ramuvi. Crie a turma e, na etapa seguinte, inclua os alunos."
          actionLabel="+ Nova turma"
          onAction={() => setCreateOpen(true)}
        />
      ) : !visibleClassrooms.length ? (
        <div className="overview-empty-filter">
          <strong>{query ? `Nenhuma turma encontrada para “${query.trim()}”.` : "Nenhuma turma corresponde a este filtro."}</strong>
          <p>Altere a busca ou mostre novamente todas as turmas.</p>
          <button type="button" className="button ghost" onClick={clearOverviewFilters}>Limpar filtros</button>
        </div>
      ) : (
        <div className="classroom-card-grid">
          {visibleClassrooms.map((classroom) => {
            const counts = cardCounts.get(classroom.id);
            const studentCount = counts?.enrollments ?? 0;
            const activityCount = counts?.activities ?? 0;
            const session = liveSessionByClassroomId.get(classroom.id);
            const theme = classroomThemePresentation(classroom);
            return (
              <article
                key={classroom.id}
                className={`overview-class-card ${CLASSROOM_ACCENT_SCOPE_CLASS} ${classroom.active ? "" : "inactive"} ${data.activeClassroomId === classroom.id ? "selected" : ""}`}
                style={theme.style}
                data-testid="classroom-overview-card"
              >
                <svg className="overview-class-card-arcs" viewBox="0 0 640 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
                  <path d="M0 20C145 13 265 68 310 180H0Z" fill="#ffffff" opacity=".08" />
                  <path d="M0 43C125 31 205 94 228 180H0Z" fill="#000000" opacity=".15" />
                  <path d="M480 0H640V125C556 114 509 61 480 0Z" fill="#ffffff" opacity=".05" />
                </svg>
                <button
                  type="button"
                  className="overview-class-card-open"
                  aria-label={`Abrir turma ${classroom.name}`}
                  onClick={() => onSelectClassroom(classroom.id)}
                >
                  <span className="classroom-monogram" aria-hidden="true">{theme.glyph}</span>
                  <span className="overview-class-identity">
                    <span className="overview-class-kicker">{classroom.active ? "Turma ativa" : "Turma inativa"}</span>
                    <span className="overview-class-title">{classroom.name}</span>
                    {classroom.code ? <span className="overview-class-code">{classroom.code}</span> : null}
                    <span className="overview-class-meta">
                      <span title="Matrículas ativas nesta turma"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/></svg>{studentCount} {studentCount === 1 ? "matrícula" : "matrículas"}</span>
                      <span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 9h8m-8 5h8"/></svg>{activityCount} {activityCount === 1 ? "atividade" : "atividades"}</span>
                    </span>
                  {platformsByClassroomId[classroom.id]?.length ? (
                    <span className="classroom-integration-badges" aria-label="Plataformas vinculadas">
                      {platformsByClassroomId[classroom.id].map((platform) => (
                        <Badge key={platform} variant="success" dot>
                          {platform === "MICROSOFT_TEAMS"
                            ? "Microsoft Teams"
                            : platform === "GOOGLE_CLASSROOM"
                              ? "Google Classroom"
                              : platform}
                        </Badge>
                      ))}
                    </span>
                  ) : null}


                  </span>
                  <span className="overview-class-card-foot">
                    {session ? (
                      <span className="live-pill compact"><span /> Sessão em andamento</span>
                    ) : (
                      <span className="overview-class-session"><span aria-hidden="true" />Nenhuma sessão em andamento</span>
                    )}
                  </span>
                  <span className="overview-class-card-cta">
                    <span className="overview-class-card-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></span>
                    <span>Acessar</span>
                  </span>
                </button>

                <div
                  className="classroom-card-menu-wrap overview-card-actions"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="icon-action classroom-card-menu-trigger"
                    title="Ações da turma"
                    aria-label={`Ações de ${classroom.name}`}
                    aria-expanded={openCardMenuId === classroom.id}
                    data-card-menu-trigger={classroom.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpenCardMenuId((current) =>
                        current === classroom.id ? null : classroom.id
                      );
                    }}
                  >
                    ⋯
                  </button>

                  {openCardMenuId === classroom.id && (
                    <div className="classroom-card-menu">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          onManageClassroom(classroom.id, "general");
                        }}
                      >
                        <span aria-hidden="true">✎</span>
                        Editar turma
                      </button>

                      <button
                        type="button"
                        disabled={classroom.active && Boolean(session)}
                        title={
                          classroom.active && session
                            ? "Encerre a sessão antes de desativar."
                            : undefined
                        }
                        onClick={() => { void toggleClassroomActive(classroom); }}
                      >
                        <span aria-hidden="true">{classroom.active ? "○" : "●"}</span>
                        {classroom.active ? "Desativar turma" : "Reativar turma"}
                      </button>

                      <button
                        type="button"
                        className="danger"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          onManageClassroom(classroom.id, "delete");
                        }}
                      >
                        <span aria-hidden="true">⌫</span>
                        Excluir turma
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {createOpen && (
        <ClassroomCreateModal
          data={data}
          onClose={() => setCreateOpen(false)}
          onCreated={(classroomId) => { setCreateOpen(false); onSelectClassroom(classroomId); }}
          notify={notify}
          refreshClassroomDomain={refreshClassroomDomain}
        />
      )}
    </div>
  );
}
