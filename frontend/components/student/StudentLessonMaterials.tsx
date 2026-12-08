"use client";

import { useEffect, useMemo, useState } from "react";
import LibraryMaterialView from "@/components/library/LibraryMaterialView";
import { lessonMaterialAssets } from "@/lib/content-media";
import {
  listParticipantLessonMaterials, readParticipantLessonMaterial,
  type LessonMaterialCard, type LessonMaterialContent,
} from "@/lib/live-lesson-material-api";
import styles from "./student-lesson-materials.module.css";

type Catalog = { scope: string; items: LessonMaterialCard[]; error: string; notice: string };

/** One online metadata poll per participant. Content is fetched only by the visible reader. */
export function useLessonMaterialCatalog(code: string, token: string, enabled: boolean) {
  const scope = code + ":" + token;
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [refresh, setRefresh] = useState(0);
  // Clear a previous authorized list before rendering a disconnected session.
  if (!enabled && catalog !== null) setCatalog(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await listParticipantLessonMaterials(code, token, controller.signal);
        if (controller.signal.aborted) return;
        setCatalog(previous => {
          const known = previous?.scope === scope && !previous.error ? previous.items : null;
          const added = known === null ? 0 : next.filter(item => !known.some(old => old.id === item.id)).length;
          return { scope, items: next, error: "", notice: added > 0
            ? (added === 1 ? "Novo material disponível na sessão." : added + " novos materiais disponíveis na sessão.")
            : previous?.scope === scope && known?.every(item => next.some(current => current.id === item.id)) && next.length > 0 ? previous.notice : "" };
        });
      } catch (cause) {
        if (!controller.signal.aborted) setCatalog({ scope, items: [], notice: "", error: cause instanceof Error ? cause.message : "Não foi possível verificar os materiais." });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void load(), 8_000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [code, token, enabled, scope, refresh]);
  // Do not show metadata from another credential or while offline/ended.
  const current = enabled && catalog?.scope === scope ? catalog : null;
  return { items: current?.items ?? [], error: current?.error ?? "", notice: current?.notice ?? "",
    loading: enabled && !current, refresh: () => setRefresh(value => value + 1) };
}

export default function StudentLessonMaterials({ code, token, catalog }: { code: string; token: string; catalog: ReturnType<typeof useLessonMaterialCatalog> }) {
  const { items, error, loading, refresh } = catalog;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Invalidated grants must close their reader even if its previous content was loaded.
  const selected = items.find((item) => item.id === selectedId);
  return <section className={styles.panel} aria-label="Materiais disponibilizados na aula">
    <header className={styles.heading}>
      <div><h2>Materiais da sessão</h2><p>Materiais liberados especificamente para esta sessão. Para estudar conteúdos da turma fora da Arena, acesse o Ramuvi Learn.</p></div>
      <button type="button" onClick={refresh}>Atualizar materiais</button>
    </header>
    {error && <p role="alert">{error}</p>}
    {loading && <p role="status">Buscando materiais…</p>}
    {!loading && !error && items.length === 0 && <p role="status">Nenhum material liberado para consulta nesta sessão.</p>}
    {selected && !error ? <>
      <button type="button" className={styles.back} onClick={() => setSelectedId(null)}>← Voltar aos materiais</button>
      <LessonReader key={selected.id} code={code} token={token} id={selected.id} />
    </> : <ul className={styles.list}>
      {items.map((item) => <li key={item.id}><button type="button" onClick={() => setSelectedId(item.id)}>
        <strong>{item.title}</strong><span>Versão {item.revision} · {item.format === "LINK" ? "Link" : "Leitura"}</span>
      </button></li>)}
    </ul>}
  </section>;
}

function LessonReader({ code, token, id }: { code: string; token: string; id: string }) {
  const [material, setMaterial] = useState<LessonMaterialContent | null>(null);
  const [error, setError] = useState("");
  const resolver = useMemo(() => lessonMaterialAssets(code, id, token), [code, id, token]);
  useEffect(() => {
    const controller = new AbortController();
    void readParticipantLessonMaterial(code, token, id, controller.signal).then((value) => {
      if (!controller.signal.aborted) setMaterial(value);
    }).catch((cause) => {
      if (!controller.signal.aborted) {
        setMaterial(null);
        setError(cause instanceof Error ? cause.message : "Material indisponível.");
      }
    });
    return () => controller.abort();
  }, [code, token, id]);
  return material ? <LibraryMaterialView material={material} resolveAsset={resolver} />
    : <p role={error ? "alert" : "status"}>{error || "Carregando material…"}</p>;
}
