import { useEffect, useState } from "react";
import { type Notify } from "@/components/ui";
import { EmptyState, Metric } from "./ui";
import { ClassroomCreateModal } from "./ClassroomCreateModal";
import { buildClassroomCardCounts, loadRecentClassroomIds, orderOverviewClassrooms, summarizeOverview, type ClassroomSortMode } from "@/lib/classroom-overview";
import type { ArenaData } from "@/lib/types";
import { StatusFilter } from "@/components/ui/StatusFilter";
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

  const { activeSessions, activeCount, inactiveCount, activeEnrollmentCount, activityCount } = summarizeOverview(data);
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
          <h1>Turmas</h1>
        </div>
        <button className="button primary overview-new-classroom" onClick={() => setCreateOpen(true)}>
          + Nova turma
        </button>
      </header>

      <section className="metrics-grid overview-metrics" aria-label="Resumo geral das turmas" data-live={activeSessions.length > 0}>
        <Metric label="Turmas ativas" value={activeCount.toString()} hint={`${data.classrooms.length} cadastradas`} />
        <Metric label="Matrículas ativas" value={activeEnrollmentCount.toString()} hint="vínculos, não alunos únicos; em turmas ativas" />
        <Metric label="Atividades" value={activityCount.toString()} hint="Todas as turmas" />
        <Metric label="Sessões ativas" value={activeSessions.length.toString()} hint="Em andamento agora" />
      </section>

      <div className="overview-toolbar">
        <div className="overview-toolbar-main">
          <label className="overview-search">
            <span aria-hidden="true"><InterfaceSymbol icon="search" size={18} /></span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              type="search"
              placeholder="Buscar turma"
              aria-label="Buscar turma por nome ou código"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpar busca"
                title="Limpar busca"
              >
                <InterfaceSymbol icon="close" size={16} />
              </button>
            )}
          </label>

          <StatusFilter<"ALL" | "ACTIVE" | "INACTIVE">
            label="Filtrar turmas" value={filter} defaultValue="ALL"
            options={[
              { value: "ALL", label: "Todas", count: data.classrooms.length },
              { value: "ACTIVE", label: "Ativas", count: activeCount },
              { value: "INACTIVE", label: "Inativas", count: inactiveCount },
            ]}
            onChange={setFilter}
          />

          <StatusFilter<ClassroomSortMode>
            label="Ordenar cards das turmas" icon="sort" groupLabel="Ordenação"
            value={sortMode} defaultValue="RECENT"
            options={[
              { value: "RECENT", label: "Recentes" },
              { value: "NAME_ASC", label: "Nome A–Z" },
              { value: "NAME_DESC", label: "Nome Z–A" },
              { value: "CODE_ASC", label: "Código A–Z" },
              { value: "CODE_DESC", label: "Código Z–A" },
            ]}
            onChange={setSortMode}
          />
        </div>
        {data.classrooms.length > 0 && (
          <div className="overview-results-meta" data-filtered={hasActiveFilters}>
            <span role="status">{visibleClassrooms.length} {visibleClassrooms.length === 1 ? "turma" : "turmas"}</span>
            {hasActiveFilters && visibleClassrooms.length > 0 && (
              <button type="button" onClick={clearOverviewFilters}>Limpar filtros</button>
            )}
          </div>
        )}
      </div>

      {!data.classrooms.length ? (
        <EmptyState
          title="Crie sua primeira turma"
          text="Crie uma turma para organizar jornadas, atividades e convidar alunos."
          actionLabel="+ Nova turma"
          onAction={() => setCreateOpen(true)}
        />
      ) : !visibleClassrooms.length ? (
        <div className="overview-empty-filter">
          <strong>{query.trim() ? `Nenhuma turma encontrada para “${query.trim()}”.` : "Nenhuma turma corresponde ao filtro selecionado."}</strong>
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
