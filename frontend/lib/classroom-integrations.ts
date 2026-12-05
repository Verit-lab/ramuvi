import {
  fetchClassroomLinks,
  fetchIntegrationConnections,
  type IntegrationConnection,
} from "./microsoft-integration-api";

export type ClassroomIntegrationPlatform =
  | "MICROSOFT_TEAMS"
  | "GOOGLE_CLASSROOM";

export type ClassroomIntegrationState = {
  platformsByClassroomId: Record<string, ClassroomIntegrationPlatform[]>;
  connections: IntegrationConnection[];
};

export async function fetchClassroomIntegrationState(): Promise<ClassroomIntegrationState> {
  const connections = await fetchIntegrationConnections();
  const activeConnections = connections.filter(
    (connection): connection is IntegrationConnection & { provider: ClassroomIntegrationPlatform } =>
      connection.status === "ACTIVE" && connection.provider !== "NOTION",
  );

  const linkGroups = await Promise.all(
    activeConnections.map(async (connection) => ({
      connection,
      links: await fetchClassroomLinks(connection.id),
    })),
  );

  const platformsByClassroomId: Record<string, ClassroomIntegrationPlatform[]> = {};

  for (const group of linkGroups) {
    for (const link of group.links) {
      const current = platformsByClassroomId[link.classroomId] ?? [];
      if (!current.includes(group.connection.provider)) {
        platformsByClassroomId[link.classroomId] = [
          ...current,
          group.connection.provider,
        ];
      }
    }
  }

  return { platformsByClassroomId, connections };
}


export type ClassroomIntegrationSummaryItem = {
  classroomLinkId: string;
  connectionId: string;
  provider: ClassroomIntegrationPlatform | null;
  connectionName: string;
  connectionStatus: string | null;
  externalClassroomId: string;
  externalWebUrl: string | null;
  linkedStudents: number;
  mappedActivities: number;
};

export type ClassroomIntegrationSummary = {
  classroomId: string;
  integrations: ClassroomIntegrationSummaryItem[];
};

export async function fetchClassroomIntegrationSummary(
  classroomId: string,
): Promise<ClassroomIntegrationSummary> {
  const response = await fetch(`/api/integrations/classrooms/${classroomId}/summary`, {
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(`Falha ao consultar integração da turma (${response.status}).`);
  }

  return (await response.json()) as ClassroomIntegrationSummary;
}


/** Attention takes precedence when healthy and unhealthy links coexist. */
export function classroomIntegrationCompactState(loading: boolean, summary: ClassroomIntegrationSummary | null) {
  if (loading) return "loading" as const;
  if (!summary) return "unverified" as const;
  if (!summary.integrations.length) return "empty" as const;
  if (summary.integrations.some(item => item.connectionStatus !== "ACTIVE")) return "attention" as const;
  return "linked" as const;
}
