"use client";

import { useEffect, useRef, useState } from "react";
import DeclarativeInteractiveRenderer from "./DeclarativeInteractiveRenderer";
import InteractiveUsagePanel from "./InteractiveUsagePanel";
import { archiveInteractiveResource, createInteractiveResource, listInteractiveResources, readInteractiveResource, reviseInteractiveResource, type InteractiveRevision, type InteractiveSummary } from "../lib/interactive-resource-api";
import styles from "./LibraryWorkspace.module.css";

const EXAMPLE = JSON.stringify({
  version: 1, title: "Controle de capacidade",
  states: [{ id: "capacity", kind: "integer", min: 0, max: 100, initial: 50 }],
  components: [{ id: "slider", kind: "range", label: "Capacidade", state: "capacity" },
    { id: "current", kind: "value", label: "Valor atual", state: "capacity" },
    { id: "reset", kind: "button", label: "Restaurar", action: { kind: "reset", state: "capacity" } }],
}, null, 2);

/** Teacher-only panel. Preview renders exclusively the revision returned by the server. */
export default function InteractiveLibraryPanel({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<InteractiveSummary[]>([]);
  const [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<InteractiveRevision | null>(null);
  const [raw, setRaw] = useState(EXAMPLE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [preview, setPreview] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    let live = true;
    void listInteractiveResources(archived).then(rows => {
      if (live) { setItems(rows); setLoading(false); }
    }).catch(() => {
      if (live) { setError("Não foi possível carregar os recursos interativos."); setLoading(false); }
    });
    return () => { live = false; };
  }, [archived, refresh]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível concluir a operação."); }
    finally { lock.current = false; setBusy(false); }
  }
  function edit(revision: InteractiveRevision | null) {
    setSelected(revision); setRaw(revision?.documentJson ?? EXAMPLE); setPreview(false);
  }
  function reload() { setLoading(true); setRefresh(value => value + 1); }
  function switchArchived(value: boolean) {
    if (value === archived || !mayDiscard()) return;
    setArchived(value); setLoading(true); setError(""); edit(null);
  }
  const changed = raw !== selected?.documentJson;
  const dirty = raw !== (selected?.documentJson ?? EXAMPLE);
  function mayDiscard() { return !dirty || window.confirm("Descartar alterações não salvas do JSON?"); }
  return <section className={styles.workspace}>
    <header className={styles.heading}><div><button type="button" onClick={() => { if (mayDiscard()) onBack(); }}>Voltar à Biblioteca</button><h2>Recursos interativos</h2><p>Importe JSON declarativo. HTML e JavaScript não são executados.</p></div>
      <div className={styles.headingActions}><button type="button" disabled={busy} onClick={() => { if (mayDiscard()) edit(null); }}>+ Novo recurso</button></div></header>
    {error && <p role="alert">{error}</p>}
    <div className={styles.tabs}><button type="button" disabled={busy} aria-pressed={!archived} onClick={() => switchArchived(false)}>Ativos</button><button type="button" disabled={busy} aria-pressed={archived} onClick={() => switchArchived(true)}>Arquivados</button></div>
    {loading ? <p role="status">Carregando recursos...</p> : <div className={styles.list}>{items.length === 0 ? <p>Nenhum recurso.</p> : items.map(item => <button type="button" key={item.id} className={styles.row} disabled={busy} onClick={() => { if (mayDiscard()) void run(async () => edit(await readInteractiveResource(item.id))); }}><strong>{item.title}</strong><span>Revisão {item.revision}</span></button>)}</div>}
    <div className={styles.editor}>
      <h3>{selected ? "Revisão " + selected.revision : "Novo recurso"}</h3>
      <label className={styles.fullField}><span>Documento JSON</span>
        <textarea value={raw} maxLength={65536} rows={12} disabled={busy || selected?.archived === true} onChange={event => { setRaw(event.target.value); setPreview(false); }} spellCheck={false} />
      </label>
      <p>O servidor valida o documento antes de salvar. Importações iguais a um recurso ativo reutilizam o original. A prévia usa apenas uma revisão validada.</p>
      <div className={styles.headingActions}>
        <button type="button" disabled={busy || selected?.archived === true || !changed || !raw.trim()} onClick={() => void run(async () => {
          edit(selected ? await reviseInteractiveResource(selected.resourceId, selected.revision, raw) : await createInteractiveResource(raw)); reload();
        })}>{selected ? "Salvar nova revisão" : "Validar e importar"}</button>
        {selected && <><button type="button" disabled={busy || changed} onClick={() => setPreview(value => !value)}>{preview ? "Fechar prévia" : "Abrir prévia"}</button>
          <button type="button" disabled={busy} onClick={() => { if (mayDiscard()) void run(async () => { await archiveInteractiveResource(selected.resourceId, !selected.archived); edit(null); reload(); }); }}>{selected.archived ? "Restaurar" : "Arquivar"}</button></>}
      </div>
    </div>
    {selected && <InteractiveUsagePanel key={selected.resourceId + ":" + selected.revision + ":" + selected.archived} resourceId={selected.resourceId} />}
    {preview && selected && !changed && <DeclarativeInteractiveRenderer instanceKey={selected.resourceId + ":" + selected.revision} documentJson={selected.documentJson} />}
  </section>;
}
