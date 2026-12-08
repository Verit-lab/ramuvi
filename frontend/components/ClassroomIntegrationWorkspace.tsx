"use client";

import { useEffect, useState } from "react";
import { ArenaGlyph } from "@/components/arena/live/ArenaLiveChrome";
import { Badge, Button } from "@/components/ui";
import {
  fetchClassroomIntegrationSummary,
  classroomIntegrationCompactState,
  type ClassroomIntegrationSummary,
} from "@/lib/classroom-integrations";
import styles from "@/components/ClassroomIntegrationWorkspace.module.css";

function providerLabel(provider?: string | null) {
  if (provider === "MICROSOFT_TEAMS") return "Microsoft Teams";
  if (provider === "GOOGLE_CLASSROOM") return "Google Classroom";
  return provider || "Plataforma externa";
}

export default function ClassroomIntegrationWorkspace({
  classroomId,
  studentCount,
  activityCount,
  onManage,
  compact = false,
  hideEmptyOnDesktop = false,
}: {
  classroomId: string;
  studentCount: number;
  activityCount: number;
  onManage: () => void;
  compact?: boolean;
  hideEmptyOnDesktop?: boolean;
}) {
  const [resolvedSummary, setResolvedSummary] = useState<{
    classroomId: string;
    summary: ClassroomIntegrationSummary | null;
  } | null>(null);

  useEffect(() => {
    let active = true;

    fetchClassroomIntegrationSummary(classroomId)
      .then((result) => {
        if (active) setResolvedSummary({ classroomId, summary: result });
      })
      .catch(() => {
        if (active) setResolvedSummary({ classroomId, summary: null });
      });

    return () => {
      active = false;
    };
  }, [classroomId]);

  const loading = resolvedSummary?.classroomId !== classroomId;
  const summary = loading ? null : resolvedSummary.summary;

  if (compact) {
    const integrations = summary?.integrations ?? [];
    const active = integrations.filter(item => item.connectionStatus === "ACTIVE");
    const names = [...new Set(active.map(item => providerLabel(item.provider)))];
    const state = classroomIntegrationCompactState(loading, summary);
    const label = state === "loading" ? "Verificando integração…" : state === "unverified"
      ? "Integração não verificada" : state === "empty" ? "Sem integração"
      : state === "attention" ? "Integração requer atenção" : names.join(" · ");
    return (
      <button type="button" className={`${styles.compact} ${hideEmptyOnDesktop && state === "empty" ? styles.desktopEmpty : ""}`} data-state={state} data-testid="classroom-integration-workspace"
        aria-label={`Integrações: ${label}`} onClick={onManage}>
        <ArenaGlyph name="plug" />
        <span aria-live="polite">{label}</span>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>
    );
  }

  if (loading) {
    return (
      <section
        className={`${styles.workspace} ${styles.subtle}`}
        data-testid="classroom-integration-workspace"
      >
        <div>
          <span className="eyebrow">INTEGRAÇÕES</span>
          <strong>Verificando integração...</strong>
        </div>
      </section>
    );
  }

  if (!summary) {
    return <section className={`${styles.workspace} ${styles.subtle}`} data-testid="classroom-integration-workspace">
      <div className={styles.copy}><span className="eyebrow">INTEGRAÇÕES</span><strong>Não foi possível verificar a integração</strong></div>
      <Button size="sm" variant="ghost" onClick={onManage}>Gerenciar integração</Button>
    </section>;
  }
  const integration = summary.integrations[0];

  if (!integration) {
    return (
      <section
        className={`${styles.workspace} ${styles.empty}`}
        data-testid="classroom-integration-workspace"
      >
        <div className={styles.copy}>
          <span className="eyebrow">INTEGRAÇÕES</span>
          <strong>Nenhuma plataforma conectada</strong>
          <small>Integração opcional.</small>
        </div>
        <Button size="sm" variant="ghost" onClick={onManage}>
          Vincular plataforma
        </Button>
      </section>
    );
  }

  const studentCoverage = studentCount
    ? Math.round((integration.linkedStudents / studentCount) * 100)
    : 0;
  const activityCoverage = activityCount
    ? Math.round((integration.mappedActivities / activityCount) * 100)
    : 0;

  return (
    <section className={styles.workspace} data-testid="classroom-integration-workspace">
      <div className={styles.main}>
        <div className={styles.title}>
          <span className="eyebrow">INTEGRAÇÕES</span>
          <div>
            <Badge variant="success" dot>
              {providerLabel(integration.provider)}
            </Badge>
            <strong>Integração ativa nesta turma</strong>
          </div>
        </div>

        <div className={styles.kpis}>
          <div>
            <strong>
              {integration.linkedStudents}/{studentCount}
            </strong>
            <span>alunos vinculados</span>
            <small>{studentCoverage}% da turma</small>
          </div>
          <div>
            <strong>
              {integration.mappedActivities}/{activityCount}
            </strong>
            <span>atividades mapeadas</span>
            <small>{activityCoverage}% das atividades</small>
          </div>
        </div>
      </div>

      <div className={styles.actions}>
        <small>
          {integration.connectionName}
          {integration.connectionStatus ? ` · ${integration.connectionStatus}` : ""}
        </small>
        <Button size="sm" variant="ghost" onClick={onManage}>
          Gerenciar integração
        </Button>
      </div>
    </section>
  );
}
