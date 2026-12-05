"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { Badge, Button } from "@/components/ui";
import {
  fetchMicrosoftReadiness,
  fetchIntegrationConnections,
  fetchNotionReadiness,
  startMicrosoftOAuth,
  startNotionOAuth,
  disableIntegrationConnection,
  type IntegrationConnection,
  type MicrosoftReadiness,
  type NotionReadiness,
} from "@/lib/microsoft-integration-api";

export default function IntegrationSettingsSummary({
  onManage,
}: {
  onManage: () => void;
}) {
  const [readiness, setReadiness] = useState<MicrosoftReadiness | null>(null);
  const [connections, setConnections] = useState<IntegrationConnection[]>([]);
  const [notionReadiness, setNotionReadiness] = useState<NotionReadiness | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [action, setAction] = useState<"microsoft" | "notion" | null>(null);
  const actionLock = useRef(false);
  const [connectionUncertain, setConnectionUncertain] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchMicrosoftReadiness(),
      fetchIntegrationConnections(),
      fetchNotionReadiness(),
    ])
      .then(([ready, state, notionReady]) => {
        if (!active) return;
        setReadiness(ready);
        setConnections(state);
        setConnectionUncertain(false);
        setNotionReadiness(notionReady);
        setLoading(false);
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Falha ao consultar integrações.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [retry]);

  const teams = useMemo(
    () => connections.filter((item) => item.provider === "MICROSOFT_TEAMS"),
    [connections],
  );
  const activeTeams = teams.find((item) => item.status === "ACTIVE");
  const activeNotion = connections.find((item) => item.provider === "NOTION" && item.status === "ACTIVE");
  function refresh() {
    setError("");
    setReadiness(null);
    setNotionReadiness(null);
    setConnections([]);
    setLoading(true);
    setRetry(value => value + 1);
  }

  async function runAction(provider: "microsoft" | "notion", operation: () => Promise<void>, changesConnection = false) {
    if (actionLock.current || loading || connectionUncertain) return;
    actionLock.current = true;
    setAction(provider);
    setError("");
    try {
      await operation();
    } catch (cause) {
      setError(changesConnection
        ? "Não foi possível confirmar a desconexão. Consulte as integrações novamente antes de continuar."
        : cause instanceof Error ? cause.message : "Não foi possível iniciar a conexão.");
      if (changesConnection) setConnectionUncertain(true);
    } finally {
      actionLock.current = false;
      setAction(null);
    }
  }
  const actionsDisabled = loading || action !== null || connectionUncertain;

  return (
    <div className="integration-settings-grid" aria-busy={loading}>
      <article className="integration-provider-card">
        <div className="integration-provider-head">
          <div className="integration-provider-icon"><InterfaceSymbol icon="integrations"/></div>
          <div>
            <strong>Microsoft Teams</strong>
            <small>Turmas, alunos, atividades e entregas.</small>
          </div>
          <Badge
            variant={connectionUncertain ? "neutral" : activeTeams ? "success" : readiness?.delegatedOAuthConfigured ? "warning" : "neutral"}
            dot={!connectionUncertain && Boolean(activeTeams)}
          >
            {connectionUncertain ? "Não verificado" : activeTeams
              ? "Conectado"
              : readiness?.delegatedOAuthConfigured
                ? "Pronto para conectar"
                : loading ? "Consultando…" : !readiness ? "Não verificado" : readiness.applicationCredentialsConfigured ? "Configuração incompleta" : "Não configurado"}
          </Badge>
        </div>

        {!connectionUncertain && activeTeams && (
          <div className="integration-provider-meta">
            <span>{activeTeams.displayName}</span>
            <small>{activeTeams.externalTenantId ?? "Tenant não informado"}</small>
          </div>
        )}


        {!connectionUncertain && (activeTeams || readiness?.delegatedOAuthConfigured) && <Button
          size="sm"
          disabled={actionsDisabled}
          loading={action === "microsoft"}
          loadingLabel="Conectando…"
          onClick={() => {
            if (activeTeams) { onManage(); return; }
            void runAction("microsoft", async () => {
              const { authorizationUrl } = await startMicrosoftOAuth();
              window.location.assign(authorizationUrl);
            });
          }}
        >
          {activeTeams ? "Gerenciar integração" : "Entrar com Microsoft 365"}
        </Button>}
      </article>

      <article className="integration-provider-card">
        <div className="integration-provider-head">
          <div className="integration-provider-icon"><InterfaceSymbol icon="validate"/></div>
          <div><strong>Notion</strong><small>Importe páginas e transforme sua hierarquia em jornadas.</small></div>
          <Badge variant={connectionUncertain ? "neutral" : activeNotion ? "success" : notionReadiness?.delegatedOAuthConfigured ? "warning" : "neutral"} dot={!connectionUncertain && Boolean(activeNotion)}>
            {connectionUncertain ? "Não verificado" : activeNotion ? "Conectado" : notionReadiness?.delegatedOAuthConfigured ? "Pronto para conectar" : loading ? "Consultando…" : !notionReadiness ? "Não verificado" : "Não configurado"}
          </Badge>
        </div>
        {!connectionUncertain && activeNotion && <div className="integration-provider-meta"><span>{activeNotion.displayName}</span><small>Workspace autorizado</small></div>}
        {!connectionUncertain && (activeNotion || notionReadiness?.delegatedOAuthConfigured) && <div className="integration-provider-actions">
          <Button size="sm" disabled={actionsDisabled} loading={action === "notion"} loadingLabel={activeNotion ? "Desconectando…" : "Conectando…"} onClick={() => {
            if (activeNotion) {
              void runAction("notion", async () => {
                await disableIntegrationConnection(activeNotion.id);
                setConnections(items => items.map(item => item.id === activeNotion.id ? {...item,status:"DISABLED"} : item));
              }, true);
              return;
            }
            void runAction("notion", async () => {
              const { authorizationUrl } = await startNotionOAuth();
              window.location.assign(authorizationUrl);
            });
          }}>{activeNotion ? "Desconectar" : "Conectar Notion"}</Button>
        </div>}
      </article>

      <article className="integration-provider-card integration-provider-card-muted">
        <div className="integration-provider-head">
          <div className="integration-provider-icon"><InterfaceSymbol icon="device"/></div>
          <div>
            <strong>Google Classroom</strong>
            <small>Integração prevista para uma etapa futura.</small>
          </div>
          <Badge>Planejado</Badge>
        </div>

      </article>
      {loading && <p role="status" className="settings-theme-note">Consultando integrações…</p>}
      {error && <div className="integration-provider-error"><p role="alert">{error}</p><Button disabled={loading || action !== null} onClick={refresh}>Consultar integrações novamente</Button></div>}
    </div>
  );
}
