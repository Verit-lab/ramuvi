"use client";

import { useEffect, useRef, useState } from "react";
import { fetchInteractiveUsage, upgradeInteractiveBindings, type InteractiveUsage, type InteractiveUsagePage } from "../lib/interactive-resource-api";
import styles from "./LibraryWorkspace.module.css";
import usageStyles from "./InteractiveUsagePanel.module.css";

const key = (row: InteractiveUsage) => row.stageId + ":" + row.slot;

export default function InteractiveUsagePanel({ resourceId }: { resourceId: string }) {
  const [page, setPage] = useState<InteractiveUsagePage | null>(null);
  const [offset, setOffset] = useState(0);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    void fetchInteractiveUsage(resourceId, offset).then(value => {
      if (active) setPage(value);
    }).catch(() => {
      if (active) setError("Não foi possível consultar os vínculos.");
    });
    return () => { active = false; };
  }, [resourceId, offset, refresh]);

  function reload(next = offset) {
    setPage(null); setChecked(new Set()); setError(""); setOffset(next); setRefresh(n => n + 1);
  }
  const eligible = (row: InteractiveUsage) => page !== null && !page.archived && row.status === "DRAFT" && row.revision < page.latestRevision;
  const selected = page?.usages.filter(row => checked.has(key(row)) && eligible(row)) ?? [];

  async function apply() {
    if (!page || !selected.length || lock.current || selected.length > 64) return;
    if (!window.confirm("Atualizar " + selected.length + " vínculo(s) para a revisão " + page.latestRevision + "? O conteúdo Markdown permanece inalterado.")) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await upgradeInteractiveBindings(resourceId, page.latestRevision, selected);
      setNotice(result.updated + " vínculo(s) atualizado(s).");
      reload();
    } catch (failure) {
      reload();
      setError(failure instanceof Error ? failure.message : "Não foi possível atualizar os vínculos.");
    } finally { lock.current = false; setBusy(false); }
  }
  return <section aria-label="Uso nas Jornadas" className={styles.editor}>
    <h3>Uso nas Jornadas</h3>
    <p>O simulador é compartilhado por referência. Atualizar na Biblioteca não altera as Jornadas automaticamente.</p>
    <button type="button" disabled={busy} onClick={() => reload()}>Verificar atualizações</button>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Consultando vínculos...</p>}
    {page && <>
      <p>Revisão atual na Biblioteca: {page.latestRevision}{page.archived ? " (arquivada)" : ""}</p>
      {page.usages.length === 0 && <p>Nenhum vínculo nesta página.</p>}
      <div className={styles.list}>
        {page.usages.map(row => <label key={key(row)} className={usageStyles.row}>
          <input type="checkbox" checked={checked.has(key(row))} disabled={busy || !eligible(row) || (!checked.has(key(row)) && checked.size >= 64)}
            onChange={event => setChecked(previous => { const next = new Set(previous); if (event.target.checked) next.add(key(row)); else next.delete(key(row)); return next; })} />
          <span><strong>{row.journeyTitle} · {row.stageTitle}</strong><br />{row.slot} · Revisão {row.revision} · {row.status === "DRAFT" ? "Rascunho" : row.status === "PUBLISHED" ? "Publicada" : "Arquivada"}</span>
          <span>{row.revision < page.latestRevision ? (eligible(row) ? "Atualização disponível" : "Revisão preservada; atualização indisponível") : "Atualizado"}</span>
        </label>)}
      </div>
      <div className={styles.headingActions}>
        <button type="button" disabled={busy || !selected.length} onClick={() => void apply()}>Atualizar selecionados ({selected.length})</button>
        <button type="button" disabled={busy || offset === 0} onClick={() => reload(Math.max(0, offset - 100))}>Anterior</button>
        <button type="button" disabled={busy || !page.hasMore} onClick={() => reload(offset + 100)}>Próxima página</button>
      </div>
    </>}
  </section>;
}
