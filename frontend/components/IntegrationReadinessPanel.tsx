"use client";

import { useEffect, useState } from "react";
import { fetchIntegrationOverview, type IntegrationOverview } from "@/lib/learning-platform-integration-api";
import styles from "./IntegrationReadinessPanel.module.css";

const LABEL = { TEAMS: "Microsoft Teams", GOOGLE_CLASSROOM: "Google Classroom" } as const;

export default function IntegrationReadinessPanel({ activityId }: { activityId: string }) {
  const [data, setData] = useState<IntegrationOverview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void fetchIntegrationOverview(activityId)
      .then(value => { if (active) setData(value); })
      .catch(caught => { if (active) setError(caught instanceof Error ? caught.message : "Falha ao carregar integrações."); });
    return () => { active = false; };
  }, [activityId]);

  return <section className="classroom-settings-card stack-sm" aria-label="Integrações externas">
    <div><span className="eyebrow accent">INTEGRAÇÕES EXTERNAS</span><h4>Integrações da atividade</h4></div>
    {error && <div className="validation-box" role="alert">{error}</div>}
    {data && <div className={styles.providers}>
      {data.providers.map(provider => <div key={provider.provider} className={styles.provider}>
        <strong>{LABEL[provider.provider]}</strong>
        <p>{provider.linked ? "Vinculada ao item externo " + provider.externalAssignmentId : "Nenhuma atividade externa vinculada."}</p>
        <small>{provider.adapterConfigured ? "Integração configurada" : "Integração não configurada"}</small>
      </div>)}
    </div>}
    {!data && !error && <p role="status">Carregando integrações...</p>}
    <small>A consulta não envia dados ao Teams ou Classroom.</small>
  </section>;
}
