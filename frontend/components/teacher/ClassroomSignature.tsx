import { useId } from "react";
import { Badge } from "@/components/ui";
import { ClassroomSymbol } from "@/components/ui/ClassroomSymbol";
import { CLASSROOM_ACCENT_SCOPE_CLASS, classroomThemePresentation } from "@/lib/classroom-theme";
import type { Classroom } from "@/lib/types";

export function ClassroomSignature({ classroom, studentCount = 0, activityCount = 0, sessionActive = false, selected = false, platforms = [], onOpen }: {
  classroom: Classroom; studentCount?: number; activityCount?: number; sessionActive?: boolean;
  selected?: boolean; platforms?: string[]; onOpen?: () => void;
}) {
  const theme = classroomThemePresentation(classroom);
  const statusId = useId();
  const body = <>
                  <span className="classroom-monogram" aria-hidden="true"><ClassroomSymbol icon={theme.icon} size="1.4em" /></span>
                  <span className="overview-class-identity">
                    <span className="overview-class-title">{classroom.name}</span>
                    {classroom.code ? <span className="overview-class-code">{classroom.code}</span> : null}
                    <span className="overview-class-meta">
                      <span title="Matrículas ativas nesta turma"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/></svg>{studentCount} {studentCount === 1 ? "matrícula" : "matrículas"}</span>
                      <span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 9h8m-8 5h8"/></svg>{activityCount} {activityCount === 1 ? "atividade" : "atividades"}</span>
                    </span>
                  {platforms?.length ? (
                    <span className="classroom-integration-badges" aria-label="Plataformas vinculadas">
                      {platforms.map((platform) => (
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
                  <span className="overview-class-card-foot" id={statusId}>
                    {!classroom.active && <span className="overview-class-inactive">Turma inativa</span>}
                    {sessionActive ? (
                      <span className="overview-class-session overview-class-session-live"><span aria-hidden="true" />Sessão em andamento</span>
                    ) : classroom.active ? (
                      <span className="overview-class-session"><span aria-hidden="true" />Nenhuma sessão em andamento</span>
                    ) : null}
                  </span>
                  <span className="overview-class-card-cta" aria-hidden="true">
                    <span className="overview-class-card-arrow">
                      <svg className="overview-class-card-corner" viewBox="0 0 88 36" preserveAspectRatio="none" focusable="false">
                        <path d="M0 36C29 36 24 1 50 1H88V17Q88 36 69 36Z" fill="currentColor" fillOpacity=".12"/>
                        <path d="M0 35.5C29 35.5 24 1 50 1H88" fill="none" stroke="currentColor" strokeWidth="1.2" strokeOpacity=".8"/>
                      </svg>
                      <svg className="overview-class-card-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                    </span>
                  </span>

  </>;
  return (
    <article className={`overview-class-card ${CLASSROOM_ACCENT_SCOPE_CLASS} ${classroom.active ? "" : "inactive"} ${selected ? "selected" : ""}`}
      style={theme.style} data-testid={onOpen ? "classroom-overview-card" : "classroom-signature-preview"}>
                <svg className="overview-class-card-arcs" viewBox="0 0 640 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
                  <path d="M0 20C145 13 265 68 310 180H0Z" fill="var(--signature-accent)" opacity=".035" />
                  <path d="M0 43C125 31 205 94 228 180H0Z" fill="var(--signature-accent)" opacity=".025" />
                  <path d="M480 0H640V125C556 114 509 61 480 0Z" fill="var(--signature-accent)" opacity=".045" />
                </svg>

      {onOpen ? <button type="button" className="overview-class-card-open" aria-label={`Abrir turma ${classroom.name}`} aria-describedby={statusId} onClick={onOpen}>{body}</button> : <div className="overview-class-card-open">{body}</div>}
    </article>
  );
}
