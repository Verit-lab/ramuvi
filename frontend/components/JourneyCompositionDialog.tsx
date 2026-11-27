"use client";

import { useEffect, useRef, useState } from "react";
import { DialogCloseButton } from "@/components/ui";
import { useModalKeyboard } from "@/lib/use-modal-keyboard";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { fetchInteractiveComposition, fetchMaterialInteractiveComposition, saveMaterialInteractiveComposition, type MaterialInteractiveComposition, listInteractiveResources, readInteractiveRevision, saveInteractiveComposition, type InteractiveBinding, type InteractiveComposition, type InteractiveSummary } from "@/lib/interactive-resource-api";
import DeclarativeInteractiveRenderer from "./DeclarativeInteractiveRenderer";
import { SegmentedMarkdown } from "./SegmentedMarkdown";
import { teacherAssets } from "@/lib/content-media";
import styles from "./JourneyManager.module.css";
import local from "./JourneyCompositionDialog.module.css";

const marker = (slot: string) => "\n\n```ramuvi-interactive\n" + slot + "\n```\n";
const unusedSlot = (bindings: InteractiveBinding[], markdown: string) => {
  for (let i = 1; i <= 128; i++) {
    const slot = "sim_" + i;
    if (!bindings.some(b => b.slot === slot) && !markdown.includes(slot)) return slot;
  }
  return null;
};

export default function JourneyCompositionDialog({ journeyId, stageId, materialId, title, onClose, onSaved }: {
  journeyId?: string; stageId?: string; materialId?: string; title: string; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const [view, setView] = useState<InteractiveComposition | MaterialInteractiveComposition | null>(null);
  const [library, setLibrary] = useState<InteractiveSummary[]>([]);
  const [bindings, setBindings] = useState<InteractiveBinding[]>([]);
  const [markdown, setMarkdown] = useState("");
  const [choice, setChoice] = useState("");
  const [preview, setPreview] = useState<ReadonlyMap<string, string> | null>(null);
  const [candidate, setCandidate] = useState<{ id: string; revision: number; json: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);
  const dialog = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const dirty = !!view && (markdown !== (view.markdown ?? "") || JSON.stringify(bindings) !== JSON.stringify(view.bindings));
  const closeDialog = () => { if (!guard.current && (!dirty || window.confirm("Descartar a composição não salva?"))) onClose(); };
  useBodyScrollLock(true);
  useModalKeyboard(true, closeDialog, dialog, close);
  useEffect(() => {
    let live = true;
    void Promise.all([materialId ? fetchMaterialInteractiveComposition(materialId) : fetchInteractiveComposition(journeyId!, stageId!), listInteractiveResources(false)]).then(([loaded, rows]) => {
      if (live) { setView(loaded); setBindings(loaded.bindings); setMarkdown(loaded.markdown ?? ""); setLibrary(rows); }
    }).catch(failure => { if (live) setError(failure instanceof Error ? failure.message : "Não foi possível abrir a composição."); });
    return () => { live = false; };
  }, [journeyId, stageId, materialId]);

  async function run(action: () => Promise<void>) {
    if (guard.current) return;
    guard.current = true; setBusy(true); setError(""); setNotice("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível concluir a operação."); }
    finally { guard.current = false; setBusy(false); }
  }
  function add() {
    const resource = library.find(row => row.id === choice);
    if (!resource || !view?.editable || bindings.length >= 8) return;
    // Existing imported slots are filled in document order. New slots append at end.
    const missing = view.documentSlots.find(slot => !bindings.some(b => b.slot === slot) && markdown.includes(slot));
    const slot = missing ?? unusedSlot(bindings, markdown);
    if (!slot) { setError("Não foi possível gerar uma posição livre."); return; }
    const next = [...bindings, { slot, resourceId: resource.id, revision: resource.revision }];
    if (missing) next.sort((a,b) => {
      const ai = view.documentSlots.indexOf(a.slot), bi = view.documentSlots.indexOf(b.slot);
      return (ai < 0 ? 100 : ai) - (bi < 0 ? 100 : bi);
    });
    setBindings(next);
    if (view.mode === "MARKDOWN" && !missing) setMarkdown(current => current.trimEnd() + marker(slot));
    setPreview(null);
  }
  function remove(slot: string) {
    setBindings(rows => rows.filter(row => row.slot !== slot));
    if (view?.mode === "MARKDOWN") {
      // Only remove an exact editor-generated marker. Other forms are left for manual editing
      // and checked against the authoritative server parser before saving.
      setMarkdown(current => {
        const block = marker(slot).trim();
        return current.indexOf(block) === current.lastIndexOf(block) ? current.replace(block, "") : current;
      });
    }
    setPreview(null);
  }
  async function save() {
    if (!view?.editable) return;
    const saved = "materialId" in view ? await saveMaterialInteractiveComposition(view, bindings, markdown) : await saveInteractiveComposition(view, bindings, view.mode === "MARKDOWN" ? markdown : null);
    setView(saved); setBindings(saved.bindings); setMarkdown(saved.markdown ?? ""); setPreview(null);
    setNotice(materialId ? "Material salvo. Jornadas existentes preservam as revisões fixadas." : "Composição salva. O material original permanece inalterado.");
    await onSaved();
  }
  async function previewSaved() {
    if (!view || dirty) return;
    const pairs = await Promise.all(view.bindings.map(async binding => {
      const revision = await readInteractiveRevision(binding.resourceId, binding.revision);
      if (revision.resourceId !== binding.resourceId || revision.revision !== binding.revision) throw new Error("Revisão incompatível.");
      return [binding.slot, revision.documentJson] as const;
    }));
    setPreview(new Map(pairs));
  }
  return <div className={styles.libraryBackdrop}>
    <section ref={dialog} tabIndex={-1} className={styles.libraryPicker + " " + styles.textEditor} role="dialog" aria-modal="true" aria-labelledby="composition-title">
      <header><div><span>COMPOSIÇÃO INTERATIVA</span><h3 id="composition-title">{title}</h3><p>Selecione recursos da Biblioteca. As revisões são fixadas, sem copiar os simuladores.</p></div>
        <DialogCloseButton ref={close} label="Fechar composição" onClick={closeDialog}/></header>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!view && !error && <p role="status">Carregando composição...</p>}
      {view && !view.editable && <p role="note">{materialId ? "Somente materiais Markdown ativos podem receber simuladores." : "Somente etapas de conteúdo manual em rascunhos, independentes ou Markdown, podem receber simuladores."}</p>}
      {view?.editable && <>
        <div className={local.picker}>
          <label>Simulador da Biblioteca<select aria-label="Simulador da Biblioteca" value={choice} disabled={busy} onChange={event => { setChoice(event.target.value); setCandidate(null); }}>
            <option value="">Selecionar recurso</option>
            {library.map(row => <option key={row.id} value={row.id}>{row.title} · revisão {row.revision}</option>)}
          </select></label>
          <button type="button" className={styles.secondary} disabled={busy || !choice} onClick={() => void run(async () => {
            const row = library.find(item => item.id === choice);
            if (!row) return;
            const revision = await readInteractiveRevision(row.id,row.revision);
            setCandidate({id: row.id,revision: row.revision,json: revision.documentJson});
          })}>Ver simulador</button>
          <button type="button" className={styles.primary} disabled={busy || !choice || bindings.length >= 8} onClick={add}>Inserir simulador</button>
        </div>
        {candidate && <DeclarativeInteractiveRenderer documentJson={candidate.json} instanceKey={"candidate:" + candidate.id + ":" + candidate.revision}/>}
        {view.mode === "MARKDOWN" && <label className={local.field}>{materialId ? "Markdown do material" : "Markdown da etapa (cópia local)"}
          <textarea className={styles.textEditorBody} aria-label={materialId ? "Markdown do material" : "Markdown da etapa"} value={markdown} disabled={busy} onChange={event => { setMarkdown(event.target.value); setPreview(null); }}/>
        </label>}
        <p>{bindings.length}/8 posições. {view.mode === "MARKDOWN" ? "Novos simuladores entram no final do Markdown. Mova os blocos no texto e ajuste a ordem da lista quando necessário. Se remover um bloco não gerado pelo editor, retire também a marcação do texto." : "Os simuladores serão exibidos na ordem da lista."}</p>
        <div className={local.list}>{bindings.map((binding,index) => <div key={binding.slot} className={local.row}>
          <span><strong>{library.find(item => item.id === binding.resourceId)?.title ?? binding.slot}</strong><small>{binding.slot} · revisão {binding.revision}</small></span>
          <button type="button" disabled={busy || index === 0} aria-label={"Mover " + binding.slot + " para cima"} onClick={() => { setBindings(rows => { const next = [...rows]; [next[index-1],next[index]]=[next[index],next[index-1]]; return next; }); setPreview(null); }}>↑</button>
          <button type="button" disabled={busy} onClick={() => remove(binding.slot)}>Remover</button>
        </div>)}</div>
        <div className={styles.textEditorActions}>
          <button type="button" className={styles.secondary} disabled={busy || dirty} onClick={() => void run(previewSaved)}>Prévia da composição salva</button>
          <button type="button" className={styles.primary} disabled={busy || !dirty} onClick={() => void run(save)}>Salvar composição</button>
        </div>
      </>}
      {preview && view && <section className={local.preview} aria-label="Prévia da composição">
        {view.mode === "MARKDOWN" ? <SegmentedMarkdown interactive={preview} resolveAsset={teacherAssets}>{view.markdown ?? ""}</SegmentedMarkdown> : view.bindings.map(binding => <DeclarativeInteractiveRenderer key={binding.slot} documentJson={preview.get(binding.slot) ?? ""} instanceKey={binding.slot}/>)}
      </section>}
      <p>{materialId ? "Reutilize o material integralmente em uma Jornada em rascunho. O compartilhamento depende da publicação habilitada. Projeção híbrida ainda indisponível." : "A publicação depende das capacidades habilitadas no servidor e da validação da composição."}</p>
    </section>
  </div>;
}
