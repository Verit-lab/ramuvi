"use client";

import { useEffect, useMemo, useState } from "react";
import LibraryMaterialView from "@/components/library/LibraryMaterialView";
import { lessonMaterialAssets } from "@/lib/content-media";
import {
  listParticipantLessonMaterials, readParticipantLessonMaterial,
  type LessonMaterialCard, type LessonMaterialContent,
} from "@/lib/live-lesson-material-api";
import styles from "./student-lesson-materials.module.css";

/** Mounted only in the visible, online, active lesson section. No persistent cache. */
export default function StudentLessonMaterials({ code, token }: { code: string; token: string }) {
  const [items, setItems] = useState<LessonMaterialCard[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await listParticipantLessonMaterials(code, token, controller.signal);
        if (controller.signal.aborted) return;
        setItems(next);
        setSelectedId((id) => next.some((item) => item.id === id) ? id : null);
        setError("");
      } catch (cause) {
        if (controller.signal.aborted) return;
        setItems([]);
        setSelectedId(null);
        setError(cause instanceof Error ? cause.message : "Não foi possível verificar os materiais.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(() => void load(), 8_000);
        }
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [code, token, refresh]);
  const selected = items.find((item) => item.id === selectedId);
  return <section className={styles.panel} aria-label="Materiais disponibilizados na aula">
    <header className={styles.heading}>
      <div><h2>Materiais da sessão</h2><p>Consulte os materiais liberados pelo professor, mesmo quando outra dinâmica estiver em andamento.</p></div>
      <button type="button" onClick={() => setRefresh((value) => value + 1)}>Atualizar materiais</button>
    </header>
    {error && <p role="alert">{error}</p>}
    {loading && <p role="status">Buscando materiais…</p>}
    {!loading && !error && items.length === 0 && <p role="status">Nenhum material liberado para consulta nesta sessão.</p>}
    {selected ? <>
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
