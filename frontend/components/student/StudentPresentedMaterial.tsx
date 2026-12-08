"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SafePresentationBody } from "@/components/ProjectedMaterialReader";
import { projectorAssets } from "@/lib/content-media";
import { fetchPublicPresentedMaterial, type PublicPresentedMaterial } from "@/lib/material-presentation-api";
import { flattenMaterialOutline, materialHeading } from "@/lib/material-section-sync";
import styles from "./student-presented-material.module.css";

export default function StudentPresentedMaterial({ code, publicationId, anchor, connected, reducedMotion }: {
  code: string;
  publicationId: string;
  anchor: string | null;
  connected: boolean;
  reducedMotion: boolean;
}) {
  const resolveAsset = useMemo(() => projectorAssets(code), [code]);
  const [material, setMaterial] = useState<PublicPresentedMaterial | null>(null);
  const [interactiveContext, setInteractiveContext] = useState<string | null>(null);
  const [following, setFollowing] = useState(true);
  const [localAnchor, setLocalAnchor] = useState<string | null>(null);
  const localNavigation = useRef(false);
  const lastFollowed = useRef<string | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const body = useRef<HTMLElement>(null);

  // Invalidate the interactive authorization before the next render on any
  // connection/context change. Conventional reading may continue offline.
  const requestContext = connected ? code + ":" + publicationId + ":" + retry : null;
  const [previousContext, setPreviousContext] = useState(requestContext);
  if (previousContext !== requestContext) {
    setPreviousContext(requestContext);
    setInteractiveContext(null);
    setError("");
  }

  useEffect(() => {
    if (!requestContext) return;
    const controller = new AbortController();
    void fetchPublicPresentedMaterial(code, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      if (value.publicationId !== publicationId) {
        setMaterial(null);
        setError("A apresentação mudou. Aguarde a atualização da aula.");
      } else {
        setMaterial(value);
        setInteractiveContext(requestContext);
      }
    }).catch(cause => {
      if (controller.signal.aborted) return;
      setMaterial(null);
      setError(cause instanceof Error ? cause.message : "Material indisponível.");
    });
    return () => controller.abort();
  }, [code, publicationId, requestContext]);

  const displayedAnchor = following ? anchor : localAnchor;

  useEffect(() => {
    const region = body.current;
    if (!region || !material || (!connected && following)) return;
    if (!following && !localNavigation.current) return;
    localNavigation.current = false;
    if (following) lastFollowed.current = anchor;
    const heading = displayedAnchor ? materialHeading(region, material.outline, displayedAnchor) : region;
    if (!heading) return;
    heading.scrollIntoView({ block: "start", behavior: reducedMotion ? "instant" : "auto" });
  }, [material, displayedAnchor, following, connected, reducedMotion, anchor]);

  if (!material) return <section className={styles.reader} role="status">
    <h2>{error ? "Material indisponível" : "Preparando material da aula"}</h2>
    {error && <><p>{error}</p><button type="button" disabled={!connected} onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></>}
  </section>;

  const outline = flattenMaterialOutline(material.outline);
  return <article className={styles.reader} data-testid="student-material-stage" aria-label={material.title}>
    <header className={styles.heading}>
      <span>Material da sessão</span>
      <h2>{material.title}</h2>
    </header>
    <div className={styles.controls}>
      <span role="status">{!connected ? "Sem sincronização · leitura já carregada" : following ? "Acompanhando professor" : "Leitura independente"}</span>
      <button type="button" onClick={() => {
        if (following) { setLocalAnchor(lastFollowed.current); setFollowing(false); }
        else { setFollowing(true); }
      }}>{following ? "Ler no meu ritmo" : "Acompanhar professor"}</button>
      {!following && outline.length > 0 && <label>Seção do material
        <select value={localAnchor ?? ""} onChange={event => { localNavigation.current = true; setLocalAnchor(event.target.value || null); }}>
          <option value="">Início do material</option>
          {outline.map(node => <option key={node.anchor} value={node.anchor}>{node.title}</option>)}
        </select>
      </label>}
    </div>
    <section ref={body} className={styles.content} aria-label="Conteúdo apresentado na aula"
      tabIndex={0}>
      <SafePresentationBody key={material.publicationId} body={material.body} format={material.format} outline={material.outline} resolveAsset={resolveAsset}
        interactive={requestContext && interactiveContext === requestContext ? material.interactive : material.interactive?.status !== "NONE" && material.interactive
          ? { status: "UNAVAILABLE", notice: "Reconecte-se à aula para interagir.", placements: [] } : undefined} />
    </section>
  </article>;
}
