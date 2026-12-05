import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/http/client";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";

type Readiness = { status: string; database: string; version: string; buildSha: string; timestamp: string };

export function SystemReadiness({ apiError, refreshClassroomDomain }: {
  apiError: string; refreshClassroomDomain: () => Promise<void>;
}) {
  const [result, setResult] = useState<Readiness | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [checked, setChecked] = useState("");
  const request = useRef<AbortController | null>(null);
  const [refreshingData, setRefreshingData] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  async function refreshData() {
    if (refreshingData) return;
    setRefreshingData(true);
    setRefreshFailed(false);
    try { await refreshClassroomDomain(); }
    catch { setRefreshFailed(true); }
    finally { setRefreshingData(false); }
  }
  const verify = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await apiRequest<Readiness>("/api/health/ready", { cache: "no-store", signal: controller.signal });
      if (request.current !== controller) return;
      if (!response || !["UP", "DOWN"].includes(response.status)
        || !["UP", "DOWN"].includes(response.database)
        || typeof response.buildSha !== "string" || typeof response.version !== "string") throw new Error("Estado inválido");
      setResult(response);
      setState("ready");
    } catch {
      if (request.current === controller) setState("error");
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) setChecked(new Date().toLocaleString("pt-BR"));
    }
  }, []);
  useEffect(() => {
    void verify();
    return () => { const current = request.current; request.current = null; current?.abort(); };
  }, [verify]);
  return <div className="panel settings-content-panel">
    <div className="settings-health-heading">
      <div role="status"><strong>{state === "loading" ? "Verificando disponibilidade…" : state === "error" ? "Não foi possível verificar os serviços" : result?.status === "UP" && result.database === "UP" ? "Serviços disponíveis" : "Serviços com indisponibilidade"}</strong>
        {state !== "loading" && checked && <small>Última verificação: {checked}</small>}</div>
      <button type="button" className="button ghost" disabled={state === "loading"} onClick={() => { setState("loading"); setResult(null); void verify(); }}><InterfaceSymbol icon="refresh" size={18}/> {state === "loading" ? "Verificando…" : "Verificar novamente"}</button>
    </div>
    <dl className="settings-health-grid">
      <div><dt>Backend</dt><dd>{result ? result.status === "UP" ? "Disponível" : "Indisponível" : "Não verificado"}</dd></div>
      <div><dt>Banco de dados</dt><dd>{result ? result.database === "UP" ? "Disponível" : result.database === "DOWN" ? "Indisponível" : "Não verificado" : "Não verificado"}</dd></div>
      <div><dt>Build da interface</dt><dd data-testid="frontend-build-identity">{process.env.RAMUVI_BUILD_IDENTITY ?? "unknown+unknown"}</dd></div>
      <div><dt>Versão da API</dt><dd>{result?.version && result.version !== "unknown" ? result.version : "Não informada"}</dd></div>
      <div><dt>Revisão da API</dt><dd>{result?.buildSha && result.buildSha !== "unknown" ? result.buildSha.slice(0, 12) : "Não informada"}</dd></div>
    </dl>
    {apiError && <div className="settings-recovery"><p className="api-alert" role="alert">{refreshFailed ? "Não foi possível carregar os dados. Tente novamente." : "Falha ao carregar os dados da aplicação."}</p><button type="button" className="button ghost" disabled={refreshingData} onClick={() => void refreshData()}>{refreshingData ? "Carregando dados…" : "Tentar carregar dados novamente"}</button></div>}
    <small>Verificação pontual de disponibilidade. Não representa monitoramento contínuo nem o estado da conexão em tempo real.</small>
  </div>;
}
