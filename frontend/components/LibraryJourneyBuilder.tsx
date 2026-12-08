"use client";

import { useEffect, useId, useRef, useState } from "react";
import { fetchContentLibrary, type LearningResource } from "@/lib/learning-resource-api";
import { previewContentIngestion, type ContentDraft, type LibraryOrganization } from "@/lib/content-ingestion-api";
import { draftWasEdited, organizationHint } from "@/lib/library-journey";
import DraftReviewWorkspace from "./DraftReviewWorkspace";
import styles from "./JourneyCreationWizard.module.css";
import type { Notify } from "@/components/ui";

type ClassroomOption = { id: string; name: string };

type Props = {
  /** Classrooms the teacher may target; ignored when `classroomId` is fixed by the context. */
  classrooms: ClassroomOption[];
  /** Set when the flow starts inside a classroom (Journey wizard): never asked again. */
  classroomId?: string;
  /** Set when the flow starts on a Library material: the material step is skipped. */
  resource?: LearningResource;
  notify: Notify;
  onCancel: () => void;
  compactEntry?: boolean;
  /** Materializes the reviewed draft as a DRAFT Journey (same endpoint for both entry points). */
  onUseDraft: (classroomId: string, draft: ContentDraft) => Promise<void>;
};

/**
 * Library → new Journey (v0.13.1 I4/I5, docs/v0.13.1/LIBRARY_TO_JOURNEY_SPEC.md). One flow for
 * both entry points: material → classroom (only when unknown) → organization → editable preview
 * (DraftReviewWorkspace) → DRAFT Journey. Nothing is persisted before the explicit confirmation,
 * and the material itself stays in the Library.
 */
export default function LibraryJourneyBuilder({ classrooms, classroomId: fixedClassroomId, resource: initialResource, notify, onCancel, onUseDraft, compactEntry = false }: Props) {
  const [resource, setResource] = useState<LearningResource | null>(initialResource ?? null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LearningResource[]>([]);
  const [searching, setSearching] = useState(false);
  const [classroomId, setClassroomId] = useState(fixedClassroomId ?? (classrooms.length === 1 ? classrooms[0].id : ""));
  const [organization, setOrganization] = useState<LibraryOrganization>("STRUCTURED");
  const [draft, setDraft] = useState<ContentDraft | null>(null);
  const [previewed, setPreviewed] = useState<ContentDraft | null>(null);
  const [busy, setBusy] = useState(false);
  /** Synchronous in-flight guard: the backend materialization is not idempotent (ADR-0084 §Duplicidade). */
  const submitting = useRef(false);
  const ids = useId();

  useEffect(() => {
    if (initialResource) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void fetchContentLibrary({ query })
        .then((rows) => { if (alive) setResults(rows); })
        .catch((error) => { if (alive) notify(error instanceof Error ? error.message : "Não foi possível buscar na Biblioteca.", "error"); })
        .finally(() => { if (alive) setSearching(false); });
    }, 220);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [initialResource, notify, query]);

  async function preview(nextOrganization = organization) {
    if (!resource || !classroomId || busy) return;
    if (draft && draftWasEdited(previewed, draft) && !window.confirm("Gerar uma nova prévia descarta as alterações feitas nesta revisão. Continuar?")) return;
    setBusy(true);
    try {
      const result = await previewContentIngestion({
        classroomId, source: "LIBRARY", libraryResourceId: resource.id, organization: nextOrganization,
      });
      setOrganization(nextOrganization);
      setDraft(result);
      setPreviewed(result);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível preparar a prévia.", "error");
    } finally { setBusy(false); }
  }

  async function confirm() {
    if (!draft || !classroomId || busy || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await onUseDraft(classroomId, draft);
    } catch {
      // The caller already surfaced the API error; the reviewed draft stays on screen.
    } finally { submitting.current = false; setBusy(false); }
  }

  if (draft && resource) {
    return (
      <div className={styles.libraryFlow}>
        <div className={styles.granularity} role="group" aria-label="Organização da Jornada">
          <span>Organização</span>
          <button type="button" aria-pressed={organization === "WHOLE"} disabled={busy} onClick={() => void preview("WHOLE")}>Material integral</button>
          <button type="button" aria-pressed={organization === "STRUCTURED"} disabled={busy} onClick={() => void preview("STRUCTURED")}>Estruturar em etapas</button>
          <small>Origem: {resource.title} · revisão {draft.origin?.revision ?? resource.revision}. O material continua na Biblioteca.</small>
        </div>
        <DraftReviewWorkspace draft={draft} busy={busy} onChange={setDraft}
          onBack={() => { if (!draftWasEdited(previewed, draft) || window.confirm("Descartar esta prévia?")) { setDraft(null); setPreviewed(null); } }}
          onUse={() => void confirm()} />
      </div>
    );
  }

  const classroomName = classrooms.find((item) => item.id === classroomId)?.name;
  const organizationOptions = (
      <fieldset className={styles.organizationChoice}>
        <legend>Como organizar</legend>
        <label>
          <input type="radio" name={ids + "-organization"} checked={organization === "STRUCTURED"} onChange={() => setOrganization("STRUCTURED")} />
          <span><strong>Estruturar em etapas</strong><small>Os títulos do material sugerem módulos (H2) e etapas (H3). Ideal para apostilas, guias e páginas do Notion.</small></span>
        </label>
        <label>
          <input type="radio" name={ids + "-organization"} checked={organization === "WHOLE"} onChange={() => setOrganization("WHOLE")} />
          <span><strong>Material integral</strong><small>Uma etapa com o material completo. Ideal para atividades, enunciados e textos curtos.</small></span>
        </label>
        {resource && organizationHint(resource, organization) && <p className={styles.notice}>{organizationHint(resource, organization)}</p>}
      </fieldset>
  );
  return (
    <div className={styles.formPanel}>
      {!initialResource && (
        <fieldset className={styles.libraryPicker}>
          <legend>Material da Biblioteca</legend>
          <label><span>Buscar material</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Título, assunto ou tag..." aria-describedby={`${ids}-results`} />
          </label>
          <div id={`${ids}-results`} className={styles.notionPages} aria-live="polite" aria-busy={searching}>
            {results.map((item) => (
              <button key={item.id} type="button" className={styles.notionPage} aria-pressed={resource?.id === item.id} onClick={() => setResource(item)}>
                <strong>{item.title}</strong>
                <small>{[item.subject, `revisão ${item.revision}`, item.format === "LINK" ? "link externo" : null].filter(Boolean).join(" · ")}</small>
              </button>
            ))}
            {!searching && results.length === 0 && <small className={styles.emptyPages}>Nenhum material encontrado na Biblioteca.</small>}
          </div>
        </fieldset>
      )}
      {resource && <div className={styles.structureHint}><strong>{resource.title}</strong><span>Revisão {resource.revision} · a Jornada usa um snapshot desta revisão; mudanças futuras na Biblioteca não alteram a Jornada sem sua confirmação.</span></div>}

      {!fixedClassroomId && (
        <label><span>Turma de destino</span>
          <select value={classroomId} onChange={(event) => setClassroomId(event.target.value)}>
            <option value="">Selecionar turma...</option>
            {classrooms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      )}

      {compactEntry ? <details className={styles.advancedImport}><summary>Opções de organização</summary>{organizationOptions}</details> : organizationOptions}

      <div className={styles.footer}>
        <button type="button" className={styles.secondary} disabled={busy} onClick={onCancel}>Cancelar</button>
        <button type="button" className={styles.primary} disabled={!resource || !classroomId || busy} onClick={() => void preview()}>
          {busy ? "Preparando..." : classroomName && !fixedClassroomId ? `Revisar Jornada para ${classroomName}` : "Revisar estrutura"}
        </button>
      </div>
    </div>
  );
}
