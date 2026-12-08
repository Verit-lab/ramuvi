"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import TeacherLogin from "@/components/TeacherLogin";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import RamuviLockup from "@/components/brand/RamuviLockup";
import { ArenaGlyph } from "@/components/arena/live/ArenaLiveChrome";
import JourneyManager from "@/components/JourneyManager";
import LibraryWorkspace from "@/components/LibraryWorkspace";
import ClassroomContextSwitcher from "@/components/ClassroomContextSwitcher";
import ClassroomIntegrationWorkspace from "@/components/ClassroomIntegrationWorkspace";
import MicrosoftIntegrationConsole from "@/components/MicrosoftIntegrationConsole";
import { Breadcrumb, Menu, MenuItem, Toast, type BreadcrumbItem, type ToastMessage, type ToastTone } from "@/components/ui";
import { xpForStudent } from "@/lib/game";
import { reverseScoreEvent as reverseScoreEventApi } from "@/lib/score-api";
import { EMPTY_DATA, loadData, saveData } from "@/lib/store";
import { errorMessage } from "@/components/teacher/format";
import { EmptyState } from "@/components/teacher/ui";
import { RankingView } from "@/components/teacher/RankingView";
import { HistoryView } from "@/components/teacher/HistoryView";
import { ClassroomWorkspaceTabs, ClassroomHome, ClassroomContextLink } from "@/components/teacher/ClassroomHome";
import { ClassroomStudyAccessNotice } from "@/components/teacher/ClassroomStudyAccessNotice";
import { ArenaView } from "@/components/teacher/ArenaView";
import { ActivitiesView } from "@/components/teacher/ActivitiesView";
import { GeneralSettingsPage } from "@/components/teacher/GeneralSettingsPage";
import { ClassroomManagementPage } from "@/components/teacher/ClassroomManagementPage";
import { StudentsView } from "@/components/teacher/StudentsView";
import { OverviewView } from "@/components/teacher/OverviewView";
import { fetchJourney } from "@/lib/journey-api";
import { fetchDashboardBootstrap } from "@/lib/dashboard-bootstrap-api";
import { fetchTeacherSession, logoutTeacher, type TeacherSession } from "@/lib/auth-api";
import { fetchTeacherCapabilities, type TeacherCapabilities } from "@/lib/classroom-hub-api";
import { activeSessionId, selectPreferredClassroomId } from "@/lib/app-state";
import { rememberClassroomAccess } from "@/lib/classroom-overview";
import type { ArenaData } from "@/lib/types";
import { applyThemePreference, DARK_SCHEME_QUERY, loadThemePreference, saveThemePreference, type ThemePreference } from "@/lib/theme-preference";
import { isManagementTab, parseTeacherLocation, teacherLocationSearch, type ClassroomTab, type TeacherLocation, type TeacherView } from "@/lib/teacher-location";
import { TeacherGestureHistory } from "@/lib/teacher-gesture-history";
import { useTeacherGestureNavigation } from "@/lib/use-teacher-gesture-navigation";
import { secureId } from "@/lib/secure-id";

type View = TeacherView;

const subscribeThemeStorage = (listener: () => void) => {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
};
const serverThemePreference = (): ThemePreference => "system";

export default function ArenaApp() {
  const [data, setData] = useState<ArenaData>(EMPTY_DATA);
  const [teacherSession, setTeacherSession] = useState<TeacherSession | null | undefined>(undefined);
  const [sessionExpired, setSessionExpired] = useState(false);
  const teacherSessionRef = useRef(teacherSession);
  useEffect(() => {
    teacherSessionRef.current = teacherSession;
  }, [teacherSession]);
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<View>("dashboard");
  const [classroomTab, setClassroomTab] = useState<ClassroomTab>("home");
  // Temporary sharing state: cleared on reload/logout, never stored in the browser.
  const [recentJoinShare, setRecentJoinShare] = useState<{
    classroomId: string; url: string; expiresAt: string;
  } | null>(null);
  // "Editar jornada" in the study preview links to /?journey=<id>.
  const [editJourneyId, setEditJourneyId] = useState<string | undefined>();
  const [classroomSettingsIntent, setClassroomSettingsIntent] = useState<"general" | "delete">("general");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastSeq = useRef(0);
  const dismissToast = useCallback(() => setToast(null), []);
  // Stable identity: consumers may depend on notify in their data-loading effects.
  const notify = useCallback((message: string, tone: ToastTone = "info") => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text: message, tone });
  }, []);
  const [apiError, setApiError] = useState("");
  const [arenaActivityId, setArenaActivityId] = useState<string | undefined>();
  const storedTheme = useSyncExternalStore(subscribeThemeStorage, loadThemePreference, serverThemePreference);
  const [themeChoice, setThemePreferenceState] = useState<ThemePreference | null>(null);
  const themePreference = themeChoice ?? storedTheme;
  const [capabilities, setCapabilities] = useState<TeacherCapabilities>({ classroomHub: false, librarySharing: false, interactive: false, asyncActivities: false, sessionTeams: false });

  useEffect(() => {
    if (!teacherSession) return;
    let cancelled = false;
    void fetchTeacherCapabilities().then((loaded) => { if (!cancelled) setCapabilities(loaded); });
    return () => { cancelled = true; };
  }, [teacherSession]);

  useEffect(() => {
    let cancelled = false;
    void fetchTeacherSession()
      .then((session) => { if (!cancelled) setTeacherSession(session); })
      .catch(() => { if (!cancelled) setTeacherSession(null); });
    // A 401 after the teacher was already in (session expired mid-class)
    // re-authenticates in place instead of dropping the open screen.
    const requireAuth = () => {
      if (teacherSessionRef.current) setSessionExpired(true);
      else { setTeacherSession(null); setRecentJoinShare(null); }
    };
    window.addEventListener("arena-auth-required", requireAuth);
    return () => { cancelled = true; window.removeEventListener("arena-auth-required", requireAuth); };
  }, []);

  useEffect(() => {
    if (!teacherSession) return;
    let cancelled = false;
    async function bootstrap() {
      const localData = loadData();
      try {
        const domain = await fetchDashboardBootstrap();
        if (cancelled) return;
        const selectedClassroomId = selectPreferredClassroomId(domain.classrooms, localData.activeClassroomId);
        setData({
          ...localData,
          ...domain,
          sessionRuntime: [],
          groupHistory: [],
          activeClassroomId: selectedClassroomId,
          currentSessionId: activeSessionId(domain.sessions, selectedClassroomId),
        });
        setApiError("");
      } catch (error) {
        if (cancelled) return;
        setData(localData);
        setApiError(`Backend indisponível: ${errorMessage(error)}`);
      } finally {
        if (!cancelled) setHydrated(true);
      }
    }
    void bootstrap();
    return () => { cancelled = true; };
  }, [teacherSession]);

  useEffect(() => {
    if (hydrated) saveData(data);
  }, [data, hydrated]);

  useEffect(() => {
    applyThemePreference(themePreference);
    if (themePreference !== "system") return;
    const media = window.matchMedia(DARK_SCHEME_QUERY);
    const sync = () => applyThemePreference("system");
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [themePreference]);

  function setThemePreference(preference: ThemePreference) {
    setThemePreferenceState(preference);
    try { saveThemePreference(preference); }
    catch { applyThemePreference(preference); }
  }

  const activeClassroom = data.classrooms.find((item) => item.id === data.activeClassroomId) ?? data.classrooms[0];
  const activeClassroomId = activeClassroom?.id;

  const classroomIdsRef = useRef<string[]>([]);
  // Until the URL has been read once, the default screen must not overwrite it.
  const [locationRestored, setLocationRestored] = useState(false);
  // Browser Back/Forward restores state without creating a new history entry.
  const [locationRestoreRevision, setLocationRestoreRevision] = useState(0);
  const handledRestoreRevisionRef = useRef(0);
  const [journeyCreation, setJourneyCreation] = useState(false);
  // True when this tab pushed the creation entry, so leaving it can go "back".
  const creationPushedRef = useRef(false);
  const gestureHistory = useRef<TeacherGestureHistory | null>(null);
  const gesturePendingUntil = useRef(0);
  const canGestureTravel = useCallback((direction: -1 | 1) =>
    performance.now() >= gesturePendingUntil.current &&
    Boolean(gestureHistory.current?.canTravel(direction, window.history.state, window.location.search)), []);
  const gestureTravel = useCallback((direction: -1 | 1) => {
    if (!canGestureTravel(direction)) return;
    gesturePendingUntil.current = performance.now() + 800;
    window.history.go(direction);
  }, [canGestureTravel]);
  useTeacherGestureNavigation(canGestureTravel, gestureTravel);
  const creatingJourney = journeyCreation && view === "classroom" && classroomTab === "journeys";
  // Leaving the Journeys tab ends creation; coming back starts from the list.
  if (journeyCreation && !creatingJourney) setJourneyCreation(false);
  useEffect(() => {
    classroomIdsRef.current = data.classrooms.map((item) => item.id);
  }, [data.classrooms]);

  // Screen ↔ URL. Opening a screen pushes a history entry; "back" (browser or
  // installed PWA) restores the previous one instead of leaving the app.
  useEffect(() => {
    if (!hydrated) return;
    gestureHistory.current = null;
    function restore() {
      gesturePendingUntil.current = 0;
      const requested = parseTeacherLocation(window.location.search);
      const known = requested.classroomId && classroomIdsRef.current.includes(requested.classroomId);
      // A classroom screen whose classroom no longer exists falls back to the list.
      const location: TeacherLocation = requested.classroomId && !known
        ? { view: "dashboard", tab: "home" }
        : requested;
      const search = teacherLocationSearch(location, window.location.search);
      const existing = gestureHistory.current;
      if (!existing?.restore(window.history.state, search)) {
        // Unknown/reloaded entries are not eligible for custom gestures until a new
        // same-document transition is observed. Native Back/Forward stays available.
        gestureHistory.current = new TeacherGestureHistory(secureId(), search);
        // Only write a URL when canonicalization changes it. Re-stamping a
        // traversed entry must not dispatch a competing Next router restore.
        if (search === window.location.search) {
          window.history.replaceState(gestureHistory.current.state(), "");
        } else {
          window.history.replaceState(gestureHistory.current.state(), "", `${window.location.pathname}${search}`);
        }
      } else if (search !== window.location.search) {
        window.history.replaceState(existing.state(), "", `${window.location.pathname}${search}`);
      }
      if (location.classroomId) setActiveClassroom(location.classroomId);
      setClassroomSettingsIntent("general");
      setClassroomTab(location.tab);
      setView(location.view);
      setJourneyCreation(Boolean(location.journeyCreation));
      if (!location.journeyCreation) creationPushedRef.current = false;
      setLocationRestoreRevision((previous) => previous + 1);
      setLocationRestored(true);
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
    // setActiveClassroom only touches state setters; classrooms are read through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  useEffect(() => {
    if (!locationRestored) return;
    // Initial URL hydration and popstate read history; only user actions push.
    // Skip the state-sync effect produced by a browser restoration to prevent
    // a duplicate history entry that would make the next Back ineffective.
    if (locationRestoreRevision !== handledRestoreRevisionRef.current) {
      handledRestoreRevisionRef.current = locationRestoreRevision;
      return;
    }
    const search = teacherLocationSearch(
      { view, tab: classroomTab, classroomId: activeClassroomId, journeyCreation: creatingJourney },
      window.location.search,
    );
    if (search !== window.location.search) {
      const ledger = gestureHistory.current;
      const state = ledger?.push(search) ?? null;
      window.history.pushState(state, "", `${window.location.pathname}${search}`);
    }
  }, [locationRestored, locationRestoreRevision, view, classroomTab, activeClassroomId, creatingJourney]);

  function openJourneyCreation() {
    creationPushedRef.current = true;
    setJourneyCreation(true);
  }

  function closeJourneyCreation() {
    // Leaving the screen we pushed is the same as "back", so history keeps one entry for it.
    if (creationPushedRef.current) {
      creationPushedRef.current = false;
      window.history.back();
      return;
    }
    setJourneyCreation(false);
  }

  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams(window.location.search);
    const journeyId = params.get("journey");
    if (!journeyId) return;
    params.delete("journey");
    const query = params.toString();
    const cleanedSearch = query ? `?${query}` : "";
    window.history.replaceState(gestureHistory.current?.replace(cleanedSearch) ?? null, "", `${window.location.pathname}${cleanedSearch}`);
    let active = true;
    void fetchJourney(journeyId)
      .then((journey) => {
        if (!active) return;
        setActiveClassroom(journey.classroomId);
        setEditJourneyId(journey.id);
        openClassroom("journeys");
      })
      .catch((error) => { if (active) notify(errorMessage(error), "error"); });
    return () => { active = false; };
    // Runs once after the dashboard loads; the helpers only touch state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  if (hydrated && !data.activeClassroomId && data.classrooms[0]) {
    setData(current => ({ ...current, activeClassroomId: current.classrooms[0]?.id }));
  }

  const classEnrollments = useMemo(
    () => data.enrollments.filter((item) => item.classroomId === activeClassroomId),
    [data.enrollments, activeClassroomId],
  );

  const classStudents = useMemo(() => {
    const ids = new Set(classEnrollments.filter((item) => item.active).map((item) => item.studentId));
    return data.students.filter((student) => ids.has(student.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [classEnrollments, data.students]);

  const currentSession = data.sessions.find((item) => item.id === data.currentSessionId && item.status !== "FINISHED" && !item.endedAt);

  const arenaStudents = useMemo(() => {
    if (!currentSession) return classStudents;
    const participantIds = new Set(
      data.sessionParticipants
        .filter((item) => item.sessionId === currentSession.id)
        .map((item) => item.studentId),
    );
    return data.students.filter((student) => participantIds.has(student.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [classStudents, currentSession, data.sessionParticipants, data.students]);

  const leaderboard = useMemo(
    () =>
      classStudents
        .map((student) => ({
          student,
          xp: activeClassroomId ? xpForStudent(data.scoreEvents, activeClassroomId, student.id) : 0,
        }))
        .sort((a, b) => b.xp - a.xp || a.student.name.localeCompare(b.student.name)),
    [classStudents, data.scoreEvents, activeClassroomId],
  );

  function patch(updater: (current: ArenaData) => ArenaData) {
    setData((current) => updater(current));
  }

  async function refreshClassroomDomain(preferredClassroomId?: string) {
    const domain = await fetchDashboardBootstrap();
    setData((current) => {
      const candidate = preferredClassroomId ?? current.activeClassroomId;
      const activeClassroomId = selectPreferredClassroomId(domain.classrooms, candidate);
      return { ...current, ...domain, sessionRuntime: [], groupHistory: [], activeClassroomId, currentSessionId: activeSessionId(domain.sessions, activeClassroomId) };
    });
    setApiError("");
  }

  function setActiveClassroom(id: string) {
    setArenaActivityId(undefined);
    rememberClassroomAccess(id);
    patch((current) => {
      return { ...current, activeClassroomId: id, currentSessionId: activeSessionId(current.sessions, id) };
    });
  }

  function openClassroom(tab: ClassroomTab = "home") {
    setClassroomTab(tab);
    setView(isManagementTab(tab) ? "classroom-settings" : "classroom");
    setClassroomSettingsIntent("general");
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }

  function openClassroomSettings(classroomId?: string, intent: "general" | "delete" = "general") {
    if (classroomId) setActiveClassroom(classroomId);
    setClassroomSettingsIntent(intent);
    setClassroomTab(intent === "delete" ? "administration" : "home");
    setView("classroom-settings");
  }

  if (teacherSession === undefined) {
    return <div className="loading-screen">Validando acesso...</div>;
  }

  if (!teacherSession) {
    return <TeacherLogin onAuthenticated={(session) => { setTeacherSession(session); setHydrated(false); }} />;
  }

  if (!hydrated) {
    return <div className="loading-screen">Carregando Ramuvi Teach...</div>;
  }

  return (
    <div className={`app-shell app-shell-no-sidebar ${view === "arena" && currentSession ? "arena-fullscreen-shell" : ""}`}>
      <a className="skip-link" href="#main-content">
        Pular para o conteúdo principal
      </a>
      {sessionExpired && (
        <TeacherLogin
          mode="dialog"
          onAuthenticated={(session) => { setTeacherSession(session); setSessionExpired(false); }}
        />
      )}
      <main id="main-content" className="main-area" tabIndex={-1}>
        <header className={`topbar app-topbar contextual-topbar ${view === "arena" && currentSession ? "arena-root-topbar-hidden" : ""}`}>
          <button
            type="button"
            className="topbar-brand"
            onClick={() => {
              setView("dashboard");
            }}
            title="Voltar para Turmas"
            aria-label="Ramuvi Teach, voltar para Turmas"
          >
            <RamuviLockup environment="teach" className="topbar-brand-lockup" />
          </button>

          <nav className="topbar-global-nav" aria-label="Navegação global">
            <button
              type="button"
              className={view === "dashboard" ? "topbar-global-nav-item active" : "topbar-global-nav-item"}
              aria-label="Turmas" title="Turmas"
              aria-current={view === "dashboard" ? "page" : undefined}
              onClick={() => setView("dashboard")}
            >
              <span aria-hidden="true"><ArenaGlyph name="classrooms" /></span>
              <strong>Turmas</strong>
            </button>
            <button
              type="button"
              className={view === "library" ? "topbar-global-nav-item active" : "topbar-global-nav-item"}
              aria-label="Biblioteca" title="Biblioteca"
              aria-current={view === "library" ? "page" : undefined}
              onClick={() => setView("library")}
            >
              <span aria-hidden="true"><ArenaGlyph name="material" /></span>
              <strong>Biblioteca</strong>
            </button>
          </nav>

          {view !== "dashboard" && view !== "library" ? (
            <Breadcrumb
              className="context-trail"
              items={[
                ...((view === "classroom" || view === "classroom-settings" || view === "arena") && activeClassroom
                ? [{
                    id: "classroom",
                    label: (
                      <ClassroomContextSwitcher
                        classrooms={data.classrooms}
                        activeClassroomId={activeClassroom.id}
                        liveClassroomIds={data.sessions
                          .filter((session) =>
                            session.status === "ACTIVE" && !session.endedAt
                          )
                          .map((session) => session.classroomId)}
                        onSelect={(classroomId) => {
                          const changed = classroomId !== activeClassroom.id;
                          setActiveClassroom(classroomId);
                          if (view === "arena" && changed) {
                            setClassroomTab("home");
                            setView("classroom");
                          }
                        }}
                      />
                    ),
                    current: view === "classroom",
                  } satisfies BreadcrumbItem]
                : []),
                ...(view === "arena"
                ? [{
                    id: "arena",
                    label: "Arena",
                    current: true,
                  } satisfies BreadcrumbItem]
                : []),
              ...(view === "classroom-settings"
                ? [{
                    id: "classroom-settings",
                    label: "Gerenciar turma",
                    current: true,
                  } satisfies BreadcrumbItem]
                : []),
              ...(view === "integrations"
                ? [{
                    id: "integrations",
                    label: "Integrações",
                    current: true,
                  } satisfies BreadcrumbItem]
                : []),
              ...(view === "settings"
                ? [{
                    id: "settings",
                    label: "Configurações",
                    current: true,
                  } satisfies BreadcrumbItem]
                : []),
              ]}
            />
          ) : (
            <span className="context-trail-spacer" aria-hidden="true" />
          )}

          <div className="topbar-actions app-topbar-actions">
            <Menu
              trigger={(triggerProps) => (
                <button
                  {...triggerProps}
                  type="button"
                  className="topbar-profile topbar-profile-compact"
                  aria-label="Abrir menu do professor"
                >
                  <span className="topbar-profile-avatar" aria-hidden="true">
                    {teacherSession.username.trim().charAt(0).toUpperCase() || "P"}
                  </span>
                </button>
              )}
            >
              <div className="topbar-profile-menu-header" role="presentation">
                <span className="topbar-profile-avatar" aria-hidden="true">{teacherSession.username.trim().charAt(0).toUpperCase() || "P"}</span>
                <div><strong>{teacherSession.username}</strong><small>Professor</small></div>
              </div>
              <MenuItem
                icon={<InterfaceSymbol icon="settings" size={20} />}
                onSelect={() => {
                  setView("settings");
                }}
              >
                Configurações
              </MenuItem>
              <MenuItem
                icon={<InterfaceSymbol icon="logout" size={20} />}
                danger
                onSelect={() => {
                  void logoutTeacher().finally(() => {
                    setTeacherSession(null);
                    setRecentJoinShare(null);
                    setData(EMPTY_DATA);
                    setHydrated(false);
                  });
                }}
              >
                Sair
              </MenuItem>
            </Menu>
          </div>
        </header>

        <section className={view === "arena" ? "content arena-content-full" : "content"}>
          {apiError && <div className="api-alert" role="alert" aria-live="assertive"><strong>API indisponível.</strong><span>{apiError}</span><button className="text-button" onClick={() => { void refreshClassroomDomain(); }}>Tentar novamente</button></div>}

          {view === "library" && (
            <LibraryWorkspace classrooms={data.classrooms} notify={notify}  sharingEnabled={capabilities.librarySharing} interactiveEnabled={capabilities.interactive} />
          )}

          {view === "dashboard" && (
            <OverviewView
              data={data}
              onSelectClassroom={(classroomId) => { setActiveClassroom(classroomId); openClassroom("home"); }}
              notify={notify}
              refreshClassroomDomain={refreshClassroomDomain}
            />
          )}

          {view === "classroom" && (
            activeClassroom ? (
              <div className={`classroom-workspace stack-lg ${classroomTab === "home" ? "classroom-workspace-home" : ""}`}>
                <ClassroomWorkspaceTabs
                  tab={classroomTab}
                  onTabChange={setClassroomTab}
                  activityCount={data.activities.filter((activity) => activity.classroomId === activeClassroom.id).length}
                  onOpenArena={() => setView("arena")}
                  onManageClassroom={() => openClassroomSettings(activeClassroom.id)}
                  arenaDisabled={activeClassroom.active === false}
                  arenaLive={Boolean(currentSession)}
                />
                <div role="tabpanel" tabIndex={0}
                  id={`classroom-panel-${classroomTab === "ranking" ? "home" : classroomTab}`}
                  aria-labelledby={`classroom-tab-${classroomTab === "ranking" ? "home" : classroomTab}`}
                  className={classroomTab === "home" ? "classroom-home-content" : "classroom-tab-content"}>
                {classroomTab === "home" && (
                    <ClassroomHome
                      classroom={activeClassroom}
                      gestureEnabled={Boolean(currentSession && activeClassroom.active && !sessionExpired)}
                      data={data}
                      students={classStudents}
                      currentSession={currentSession}
                      onOpenArena={() => setView("arena")}
                      onManageClassroom={() => openClassroomSettings(activeClassroom.id)}
                      onManageStudents={() => openClassroom("students")}
                      onManageIntegration={() => openClassroom("integrations")}
                      shareLink={recentJoinShare?.classroomId === activeClassroom.id ? recentJoinShare : null}
                      onShareLinkUnavailable={() => setRecentJoinShare(null)}
                      notify={notify}
                      onStudyAccessUpdated={() => refreshClassroomDomain(activeClassroom.id)}
                      onTabChange={setClassroomTab}
                      leaderboard={leaderboard}
                      hub={capabilities.classroomHub ? { refreshClassroomDomain, notify } : undefined}
                    />
                )}
                {classroomTab === "activities" && (
                  <ActivitiesView
                    asyncActivities={capabilities.asyncActivities}
                    data={data}
                    classroomId={activeClassroom.id}
                    classroomName={activeClassroom.name}
                    students={classStudents}
                    onUseInArena={(activityId) => { setArenaActivityId(activityId); setView("arena"); }}
                    patch={patch}
                    notify={notify}
                  />
                )}
                {classroomTab === "journeys" && (
                  <div className="stack-lg">
                    <ClassroomStudyAccessNotice
                      classroom={activeClassroom}
                      notify={notify}
                      onUpdated={() => refreshClassroomDomain(activeClassroom.id)}
                    />
                    <JourneyManager
                    key={activeClassroom.id}
                    classroomId={activeClassroom.id}
                    classroomName={activeClassroom.name}
                    interactiveEnabled={capabilities.interactive}
                    notify={notify}
                    initialJourneyId={editJourneyId}
                    creating={creatingJourney}
                    onCreate={openJourneyCreation}
                    onCloseCreation={closeJourneyCreation}
                    />
                  </div>
                )}
                {classroomTab === "ranking" && (
                  <div className="stack-lg">
                    <ClassroomContextLink back label="Voltar para Início" onClick={() => setClassroomTab("home")} />
                    <RankingView leaderboard={leaderboard} events={data.scoreEvents} classroomId={activeClassroom.id} />
                  </div>
                )}
                </div>
                {(["home", "journeys", "activities"] as const)
                  .filter(item => item !== (classroomTab === "ranking" ? "home" : classroomTab))
                  .map(item => <div key={item} hidden role="tabpanel" id={`classroom-panel-${item}`} aria-labelledby={`classroom-tab-${item}`} />)}
              </div>
            ) : (
              <EmptyState
                title="Nenhuma turma selecionada"
                text="Selecione uma turma em Turmas ou crie uma nova turma para abrir o workspace pedagógico."
                actionLabel="Ir para Turmas"
                onAction={() => setView("dashboard")}
              />
            )
          )}

          {view === "classroom-settings" && (
            activeClassroom ? (
              <ClassroomManagementPage
                key={activeClassroom.id}
                classroom={activeClassroom}
                data={data}
                currentSession={currentSession}
                initialAction={classroomSettingsIntent}
                section={isManagementTab(classroomTab) ? classroomTab : "home"}
                onSectionChange={setClassroomTab}
                integrationsContent={<ClassroomIntegrationWorkspace classroomId={activeClassroom.id} studentCount={classStudents.length} activityCount={data.activities.filter(activity => activity.classroomId === activeClassroom.id).length} onManage={() => setView("integrations")} />}
                studentsContent={<StudentsView data={data} classroomId={activeClassroom.id} notify={notify} refreshClassroomDomain={refreshClassroomDomain} />}
                historyContent={<HistoryView
                      classroomId={activeClassroom.id}
                      events={data.scoreEvents.filter((event) => event.classroomId === activeClassroom.id)}
                      students={data.students}
                      onReverse={(eventId) => {
                        void (async () => {
                          try {
                            const reversal = await reverseScoreEventApi(eventId);
                            patch((current) => ({
                              ...current,
                              scoreEvents: [
                                ...current.scoreEvents.map((event) => event.id === eventId ? { ...event, reversed: true } : event),
                                reversal,
                              ],
                            }));
                            notify("Lançamento revertido com auditoria preservada.");
                          } catch (error) {
                            notify(errorMessage(error), "error");
                          }
                        })();
                      }}
                    />}
                onBack={() => openClassroom("home")}
                onDeleted={() => setView("dashboard")}
                notify={notify}
                shareUrl={recentJoinShare?.classroomId === activeClassroom.id ? recentJoinShare.url : null}
                onShareLinkIssued={(url, expiresAt) => setRecentJoinShare({
                  classroomId: activeClassroom.id, url, expiresAt,
                })}
                onShareLinkRevoked={() => setRecentJoinShare(null)}
                refreshClassroomDomain={refreshClassroomDomain}
              />
            ) : (
              <EmptyState
                title="Nenhuma turma selecionada"
                text="Selecione uma turma para abrir suas configurações."
                actionLabel="Ir para Turmas"
                onAction={() => setView("dashboard")}
              />
            )
          )}

          {view === "arena" && (
            activeClassroom ? (
              <ArenaView
                teamsEnabled={capabilities.sessionTeams}
                data={data}
                classroomId={activeClassroom.id}
                students={arenaStudents}
                currentSession={currentSession}
                gestureEnabled={!sessionExpired}
                sessionParticipants={data.sessionParticipants.filter((item) => item.sessionId === currentSession?.id)}
                preferredActivityId={arenaActivityId}
                onPreferredActivityChange={setArenaActivityId}
                onBack={() => {
                  if (canGestureTravel(-1)) gestureTravel(-1);
                  else openClassroom("home");
                }}
                onManageStudents={() => openClassroom("students")}
                onGoDashboard={() => setView("dashboard")}
                teacherUsername={teacherSession.username}
                onOpenSettings={() => setView("settings")}
                onLogout={() => {
                  void logoutTeacher().finally(() => {
                    setTeacherSession(null);
                    setRecentJoinShare(null);
                    setData(EMPTY_DATA);
                    setHydrated(false);
                  });
                }}
                onSessionEnded={() => {
                  openClassroom("home");
                }}
                patch={patch}
                notify={notify}
              />
            ) : (
              <EmptyState
                title="Selecione uma turma"
                text="A Arena funciona dentro de uma turma. Escolha a turma antes de iniciar a sessão."
                actionLabel="Ir para Turmas"
                onAction={() => setView("dashboard")}
              />
            )
          )}

          {view === "integrations" && (
            <MicrosoftIntegrationConsole
              classrooms={data.classrooms}
              students={data.students}
              onBack={() => setView("dashboard")}
            />
          )}

          {view === "settings" && (
            <GeneralSettingsPage teacherSession={teacherSession} apiError={apiError}
              themePreference={themePreference} setThemePreference={setThemePreference}
              data={data} setData={setData} notify={notify} refreshClassroomDomain={refreshClassroomDomain}
              onBack={() => setView("dashboard")} onManageIntegrations={() => setView("integrations")} />
          )}
        </section>
      </main>

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
