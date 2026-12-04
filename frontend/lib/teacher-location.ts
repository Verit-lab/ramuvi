// The teacher area is one page ("/teach"); the open screen lives in React state.
// Mirroring it in the query string gives the browser (and the installed PWA)
// history entries, so "back" returns to the previous screen instead of leaving
// the app, and a reload keeps the teacher where they were.

export type TeacherView =
  | "dashboard"
  | "library"
  | "classroom"
  | "classroom-settings"
  | "arena"
  | "integrations"
  | "settings";

export type ManagementTab = "students" | "history" | "integrations" | "identification" | "appearance" | "entry" | "study" | "administration";
export type ClassroomTab = "home" | "activities" | "journeys" | "ranking" | ManagementTab;

const MANAGEMENT_TABS: readonly ManagementTab[] = ["students", "history", "integrations", "identification", "appearance", "entry", "study", "administration"];
export function isManagementTab(tab: ClassroomTab): tab is ManagementTab {
  return (MANAGEMENT_TABS as readonly ClassroomTab[]).includes(tab);
}

export type TeacherLocation = {
  view: TeacherView;
  tab: ClassroomTab;
  classroomId?: string;
  /** The Journey creation screen, opened from the classroom's Journeys tab. */
  journeyCreation?: boolean;
};

const VIEW_SLUG: Record<TeacherView, string> = {
  dashboard: "turmas",
  library: "biblioteca",
  classroom: "turma",
  "classroom-settings": "gerenciar-turma",
  arena: "arena",
  integrations: "integracoes",
  settings: "configuracoes",
};

const TAB_SLUG: Record<ClassroomTab, string> = {
  home: "inicio",
  students: "alunos",
  activities: "atividades",
  journeys: "jornadas",
  ranking: "ranking",
  history: "historico",
  integrations: "integracoes",
  identification: "identificacao",
  appearance: "aparencia",
  entry: "ingresso",
  study: "estudo",
  administration: "administracao",
};

const CLASSROOM_VIEWS = new Set<TeacherView>(["classroom", "classroom-settings", "arena"]);

function bySlug<T extends string>(slugs: Record<T, string>, slug: string | null): T | undefined {
  if (!slug) return undefined;
  return (Object.keys(slugs) as T[]).find((key) => slugs[key] === slug);
}

/** Only the parameters this module owns; anything else in the query is preserved. */
const OWNED_PARAMS = ["tela", "turma", "aba", "jornada"] as const;

function isJourneysTab(view: TeacherView, tab: ClassroomTab) {
  return view === "classroom" && tab === "journeys";
}

export function parseTeacherLocation(search: string): TeacherLocation {
  const params = new URLSearchParams(search);
  let view = bySlug(VIEW_SLUG, params.get("tela")) ?? "dashboard";
  let tab = bySlug(TAB_SLUG, params.get("aba")) ?? "home";
  if (view === "classroom" && isManagementTab(tab)) view = "classroom-settings";
  if (view === "classroom-settings" && !isManagementTab(tab)) tab = "home";
  const classroomId = CLASSROOM_VIEWS.has(view) ? params.get("turma") || undefined : undefined;
  const journeyCreation = isJourneysTab(view, tab) && params.get("jornada") === "nova";
  return journeyCreation ? { view, tab, classroomId, journeyCreation } : { view, tab, classroomId };
}

export function teacherLocationSearch(location: TeacherLocation, currentSearch = ""): string {
  const params = new URLSearchParams(currentSearch);
  const managementTab = isManagementTab(location.tab);
  const view = location.view === "classroom" && managementTab ? "classroom-settings" : location.view;
  OWNED_PARAMS.forEach((name) => params.delete(name));
  if (view !== "dashboard") params.set("tela", VIEW_SLUG[view]);
  if (CLASSROOM_VIEWS.has(view) && location.classroomId) params.set("turma", location.classroomId);
  if ((view === "classroom" && location.tab !== "home") || (view === "classroom-settings" && managementTab)) params.set("aba", TAB_SLUG[location.tab]);
  if (location.journeyCreation && isJourneysTab(location.view, location.tab)) params.set("jornada", "nova");
  const query = params.toString();
  return query ? `?${query}` : "";
}
