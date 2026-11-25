"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { ACCEPTED_IMAGE_TYPES, assetMarkdown, uploadContentAsset } from "@/lib/content-media";
import styles from "./ImageInsertDialog.module.css";

export type ImageDraft = { file: File | null; alt: string; caption: string; replacing: boolean };

/** Parses a selected managed image so "Substituir imagem" keeps its alt text and caption. */
export function selectedImage(selection: string): { alt: string; caption: string } | null {
  const match = /^\s*!\[([^\]]*)\]\(ramuvi-asset:[0-9a-f-]{36}(?:\s+"([^"]*)")?\)\s*$/i.exec(selection);
  return match ? { alt: match[1], caption: match[2] ?? "" } : null;
}

/**
 * Teacher image insertion for the Markdown editor (v0.13.0 I3). The teacher never sees asset
 * ids: the dialog uploads, then hands back ready Markdown for the cursor/selection.
 */
export function ImageInsertDialog({ draft, onInsert, onClose }: {
  draft: ImageDraft;
  onInsert: (markdown: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const upload = useRef<AbortController | null>(null);
  const id = useId();
  const [file, setFile] = useState<File | null>(draft.file);
  // Local preview only (object URL of the chosen file); revoked on change and on close.
  const [preview, setPreview] = useState<string | null>(() => draft.file ? URL.createObjectURL(draft.file) : null);
  const previewUrl = useRef(preview);
  const [alt, setAlt] = useState(draft.alt);
  const [decorative, setDecorative] = useState(false);
  const [caption, setCaption] = useState(draft.caption);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => upload.current?.abort();
  }, []);

  useEffect(() => () => { if (previewUrl.current) URL.revokeObjectURL(previewUrl.current); }, []);

  function choose(next: File | null) {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = next ? URL.createObjectURL(next) : null;
    setPreview(previewUrl.current);
    setFile(next);
    setError("");
  }

  async function submit() {
    if (!file) { setError("Escolha ou cole uma imagem."); return; }
    if (!decorative && !alt.trim()) { setError("Descreva a imagem ou marque-a como decorativa."); return; }
    setBusy(true);
    setError("");
    upload.current = new AbortController();
    try {
      const asset = await uploadContentAsset(file, upload.current.signal);
      onInsert(assetMarkdown(asset.id, decorative ? "" : alt, caption));
    } catch (cause) {
      if (upload.current.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar a imagem.");
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    upload.current?.abort();
    onClose();
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={`${id}-title`} onClose={cancel}>
      <form method="dialog" className={styles.form} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <h2 id={`${id}-title`}>{draft.replacing ? "Substituir imagem" : "Inserir imagem"}</h2>
        <label className={styles.field}>
          <span>Arquivo (PNG, JPEG, WebP ou SVG)</span>
          <input type="file" accept={ACCEPTED_IMAGE_TYPES} disabled={busy}
            onChange={(event) => choose(event.target.files?.[0] ?? null)} />
        </label>
        {preview && <Image className={styles.preview} src={preview} alt="" width={0} height={0} unoptimized />}
        <label className={styles.field}>
          <span>Texto alternativo</span>
          <input value={alt} disabled={busy || decorative} onChange={(event) => setAlt(event.target.value)}
            placeholder="O que a imagem mostra para quem não pode vê-la" maxLength={300} />
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={decorative} disabled={busy} onChange={(event) => setDecorative(event.target.checked)} />
          <span>Imagem decorativa (sem texto alternativo)</span>
        </label>
        <label className={styles.field}>
          <span>Legenda (opcional)</span>
          <input value={caption} disabled={busy} onChange={(event) => setCaption(event.target.value)} maxLength={300} />
        </label>
        {busy && <p role="status" className={styles.status}>Enviando imagem…</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" onClick={cancel}>{busy ? "Cancelar envio" : "Cancelar"}</button>
          <button type="submit" className={styles.primary} disabled={busy}>{draft.replacing ? "Substituir" : "Inserir"}</button>
        </div>
      </form>
    </dialog>
  );
}
