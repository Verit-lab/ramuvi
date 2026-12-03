import { useEffect, useState } from "react";
import { type Notify } from "@/components/ui";
import { EmptyState, Metric } from "./ui";
import { ClassroomCreateModal } from "./ClassroomCreateModal";
import { buildClassroomCardCounts, loadRecentClassroomIds, orderOverviewClassrooms, type ClassroomSortMode } from "@/lib/classroom-overview";
import type { ArenaData } from "@/lib/types";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { ClassroomSignature } from "./ClassroomSignature";

export function OverviewView({ data, onSelectClassroom, notify, refreshClassroomDomain }: {
  data: ArenaData;
  onSelectClassroom: (classroomId: string) => void;
  notify: Notify;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
}) {
  const [filter, setFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<ClassroomSortMode>("RECENT");
  const [recentClassroomIds] = useState<string[]>(() => loadRecentClassroomIds());
  const [createOpen, setCreateOpen] = useState(false);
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

          <div className="overview-sort-control">
          <span className="overview-sort-symbol" aria-hidden="true"><InterfaceSymbol icon="sort" /></span>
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
          text="Turmas é o ponto de entrada da Ramuvi. Crie uma turma e adicione alunos quando estiver pronto."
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
            return <ClassroomSignature key={classroom.id} classroom={classroom} studentCount={studentCount} activityCount={activityCount}
              sessionActive={Boolean(session)} selected={data.activeClassroomId === classroom.id} platforms={platformsByClassroomId[classroom.id]}
              onOpen={() => onSelectClassroom(classroom.id)} />;
          })}
        </div>
      )}

      {createOpen && (
        <ClassroomCreateModal
          onClose={() => setCreateOpen(false)}
          onCreated={(classroomId) => { setCreateOpen(false); onSelectClassroom(classroomId); }}
          notify={notify}
          refreshClassroomDomain={refreshClassroomDomain}
        />
      )}
    </div>
  );
}
