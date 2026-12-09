"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  archiveLibraryResource,
  createLibraryResource,
  fetchContentLibrary,
  fetchLibraryFacets,
  fetchLibraryResourceUsage,
  fetchLibraryResource,
  restoreLibraryResource,
  updateLibraryResource,
  type LibraryFacets,
  type LibraryJourneyUsage,
  type LibraryResourceUsage,
  type LibrarySort,
  type LearningResource,
  type LearningResourceFormat,
  type LearningResourceSourceType,
} from "@/lib/learning-resource-api";
import {
  fetchJourneys,
  refreshJourneyStageResource,
  updateJourney,
  type Journey,
} from "@/lib/journey-api";
import type { Classroom } from "@/lib/types";
import { AnchoredMarkdown, ContentOutlineView } from "./LibraryContentViews";
import { ContentExplorer } from "./ContentExplorer";
import { safeExternalUrl } from "@/lib/content-links";
import { externalImageReferences, teacherAssets } from "@/lib/content-media";
import { parseMarkdown } from "@/lib/content-anchors";
import { MERMAID_TEMPLATE } from "@/lib/mermaid-source";
import { ImageInsertDialog, selectedImage, type ImageDraft } from "./ImageInsertDialog";
import LibraryImportPanel from "./LibraryImportPanel";
import InteractiveLibraryPanel from "./InteractiveLibraryPanel";
import JourneyCompositionDialog from "./JourneyCompositionDialog";
import { fetchMaterialInteractiveComposition, readInteractiveRevision } from "@/lib/interactive-resource-api";
import LibraryJourneyBuilder from "./LibraryJourneyBuilder";
import { materializeContentDraft, type ContentDraft } from "@/lib/content-ingestion-api";
import styles from "./LibraryWorkspace.module.css";
import LibrarySharePanel from "./LibrarySharePanel";
import { IconButton, Menu, MenuItem, MenuSeparator } from "@/components/ui";
import LibraryDialog from "./LibraryDialog";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { StatusFilter } from "@/components/ui/StatusFilter";
import { AddToIcon, ArchiveIcon, DownloadIcon, EditIcon, InfoIcon, JourneyIcon, MoreIcon, RestoreIcon, ShareIcon, UsageIcon } from "./ContentExplorerIcons";
import type { Notify } from "@/components/ui";

type Props = { classrooms: Classroom[]; notify: Notify; sharingEnabled?: boolean; interactiveEnabled?: boolean };
type ViewMode = "reading" | "structure" | "map";
type UsageState = { key: string; status: "loading" | "error" } | { key: string; status: "ready"; value: LibraryResourceUsage };
function resourceKey(resource: LearningResource) { return resource.id + ":" + resource.revision; }
type Editor = {
  id?: string;
  title: string;
  summary: string;
  subject: string;
  tags: string;
  language: string;
  body: string;
  format: LearningResourceFormat;
  sourceType: LearningResourceSourceType;
  sourceUrl: string;
  sourceLabel: string;
  copyProtected: boolean;
};

const EMPTY_EDITOR: Editor = {
  title: "",
  summary: "",
  subject: "",
  tags: "",
  language: "pt-BR",
  body: "",
  format: "MARKDOWN",
  sourceType: "MANUAL",
  sourceUrl: "",
  sourceLabel: "",
  copyProtected: false,
};
const VIEW_STORAGE_KEY = "ramuvi.library.view";
function readStoredViewMode(): ViewMode {
  try {
    const stored = typeof window === "undefined" ? null : window.localStorage.getItem(VIEW_STORAGE_KEY);
    return stored === "structure" || stored === "map" ? stored : "reading";
  } catch {
    return "reading";
  }
}
const EMPTY_FACETS: LibraryFacets = { subjects: [], tags: [], languages: [] };

function tagsFromText(value: string) {
  const seen = new Set<string>();
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLocaleLowerCase("pt-BR");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);
}

function sourceName(resource: LearningResource) {
  return {
    MANUAL: "Manual",
    AI: "IA",
    TEMPLATE: "Template",
    TEXT: "Texto",
    MARKDOWN: "Markdown",
    FILE: "Arquivo",
    URL: "Link",
    NOTION: "Notion",
  }[resource.sourceType];
}

export default function LibraryWorkspace({ classrooms, notify, sharingEnabled = false, interactiveEnabled = false }: Props) {
  const [interactiveOpen, setInteractiveOpen] = useState(false);
  const [compositionOpen, setCompositionOpen] = useState(false);
  const [materialPreview, setMaterialPreview] = useState<{ key: string; documents: ReadonlyMap<string,string> } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [facets, setFacets] = useState<LibraryFacets>(EMPTY_FACETS);
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(false);
  const [subject, setSubject] = useState("");
  const [tag, setTag] = useState("");
  const [language, setLanguage] = useState("");
  const [sort, setSort] = useState<LibrarySort>("RECENT");
  const [filterDraft, setFilterDraft] = useState<{ archived: boolean; subject: string; tag: string; language: string } | null>(null);
  const [listError, setListError] = useState(false);
  const [loadedListKey, setLoadedListKey] = useState("");
  const listKey = JSON.stringify([query.trim(), archived, subject, tag, language, sort]);
  const [facetsError, setFacetsError] = useState(false);
  const libraryRequestId = useRef(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<LearningResource | null>(null);
  const [usageState, setUsageState] = useState<UsageState | null>(null);
  const usageRequest = useRef(0);
  const usageSelection = useRef("");
  const selectedKey = selected ? resourceKey(selected) : "";
  const usage = usageState?.key === selectedKey && usageState.status === "ready" ? usageState.value : null;
  const usageStatus = usageState?.key === selectedKey ? usageState.status : "loading";
  const [editor, setEditor] = useState<Editor | null>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  const [imageDraft, setImageDraft] = useState<ImageDraft | null>(null);
  const [selectionIsImage, setSelectionIsImage] = useState(false);

  /** Current textarea selection (managed image references can be replaced in place). */
  function currentSelection() {
    const field = bodyField.current;
    return field && editor ? editor.body.slice(field.selectionStart, field.selectionEnd) : "";
  }
  function openImageDialog(file: File | null) {
    const existing = selectedImage(currentSelection());
    setImageDraft({ file, alt: existing?.alt ?? "", caption: existing?.caption ?? "", replacing: existing !== null });
  }
  /** Inserts a block at the cursor (or over the selection), keeping blank lines around it. */
  function insertAtSelection(markdown: string) {
    const field = bodyField.current;
    setEditor((current) => {
      if (!current) return current;
      const start = field?.selectionStart ?? current.body.length;
      const end = field?.selectionEnd ?? start;
      const before = current.body.slice(0, start);
      const after = current.body.slice(end);
      const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      const trail = after === "" || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
      return { ...current, body: before + lead + markdown + trail + after };
    });
  }
  /** v0.13.1: external images are never loaded; the editor lists them for replacement by upload. */
  const externalImages = useMemo(
    () => (editor && editor.format !== "LINK" && editor.body.includes("![") ? externalImageReferences(editor.body, parseMarkdown) : []),
    [editor],
  );
  function replaceExternalImage(reference: { alt: string; start: number; end: number }) {
    const field = bodyField.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(reference.start, reference.end);
    setImageDraft({ file: null, alt: reference.alt, caption: "", replacing: true });
  }
  const [importOpen, setImportOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>(readStoredViewMode);
  /** The last view is a per-device preference (v0.13.2); invalid stored values fall back to reading. */
  function chooseView(mode: ViewMode) {
    setViewMode(mode);
    try { window.localStorage.setItem(VIEW_STORAGE_KEY, mode); } catch { /* preference only */ }
  }
  const [reuseOpen, setReuseOpen] = useState(false);
  const [reuseStatus, setReuseStatus] = useState<"loading" | "ready" | "error">("loading");
  const reuseRequest = useRef(0);
  const [usageOpen, setUsageOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [journeyBuilderOpen, setJourneyBuilderOpen] = useState(false);
  const [journeys, setJourneys] = useState<Array<Journey & { classroomName: string }>>([]);
  const [targetJourneyId, setTargetJourneyId] = useState("");
  const [targetModule, setTargetModule] = useState("");

  const loadLibrary = useCallback(async (isActive: () => boolean = () => true) => {
    const requestId = ++libraryRequestId.current;
    const isCurrent = () => requestId === libraryRequestId.current && isActive();
    setLoading(true);
    setListError(false);
    try {
      const rows = await fetchContentLibrary({ query, archived, subject, tag, language, sort });
      if (isCurrent()) setResources(rows);
    } catch (error) {
      if (!isCurrent()) return;
      setListError(true);
      notify(error instanceof Error ? error.message : "Não foi possível carregar a Biblioteca.", "error");
    } finally {
      if (isCurrent()) { setLoadedListKey(listKey); setLoading(false); }
    }
  }, [archived, language, listKey, notify, query, sort, subject, tag]);

  useEffect(() => {
    // New filters supersede any list request still in flight, including explicit reloads.
    libraryRequestId.current += 1;
    let active = true;
    const timer = window.setTimeout(() => { void loadLibrary(() => active); }, 220);
    // Unmount or a newer filter set: the pending timer is cleared and a late answer is ignored.
    return () => { active = false; window.clearTimeout(timer); };
  }, [loadLibrary]);

  const refreshFacets = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      const value = await fetchLibraryFacets();
      if (isActive()) { setFacets(value); setFacetsError(false); }
    } catch {
      if (isActive()) setFacetsError(true);
    }
  }, []);
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => { if (alive) void refreshFacets(() => alive); });
    return () => { alive = false; };
  }, [refreshFacets]);

  const loadUsage = useCallback(async (resource: LearningResource) => {
    const key = resourceKey(resource);
    if (usageSelection.current !== key) return;
    const request = ++usageRequest.current;
    const isCurrent = () => usageRequest.current === request && usageSelection.current === key;
    setUsageState({ key, status: "loading" });
    try {
      const value = await fetchLibraryResourceUsage(resource.id);
      if (isCurrent()) setUsageState({ key, status: "ready", value });
    } catch {
      if (isCurrent()) setUsageState({ key, status: "error" });
    }
  }, []);
  useEffect(() => {
    usageSelection.current = selected ? resourceKey(selected) : "";
    let alive = true;
    queueMicrotask(() => { if (alive && selected) void loadUsage(selected); });
    return () => { alive = false; usageSelection.current = ""; usageRequest.current += 1; };
  }, [selected, loadUsage]);

  const hybrid = selected?.format === "MARKDOWN" && Boolean(selected.body?.includes("ramuvi-interactive"));
  const previewKey = selected ? selected.id + ":" + selected.revision : "";
  useEffect(() => {
    if (!selected || !hybrid || !interactiveEnabled) return;
    let active = true;
    void fetchMaterialInteractiveComposition(selected.id).then(async view => {
      if (view.revision !== selected.revision) throw new Error("O material mudou. Reabra-o para visualizar a nova composição.");
      const rows = await Promise.all(view.bindings.map(async pin => {
        const revision = await readInteractiveRevision(pin.resourceId,pin.revision);
        return [pin.slot,revision.documentJson] as const;
      }));
      if (active) { setMaterialPreview({key:previewKey,documents:new Map(rows)}); setPreviewError(null); }
    }).catch(() => { if (active) { setMaterialPreview(null); setPreviewError(previewKey); } });
    return () => { active=false; };
  }, [selected,hybrid,interactiveEnabled,previewKey]);

  const targetJourney = useMemo(
    () => journeys.find((item) => item.id === targetJourneyId),
    [journeys, targetJourneyId],
  );
  const modules = useMemo(
    () => targetJourney
      ? [...new Set(targetJourney.stages.map((stage) => stage.sectionTitle).filter((value): value is string => Boolean(value)))]
      : [],
    [targetJourney],
  );
  const filtersActive = Boolean(query.trim() || subject || tag || language);
  const catalogPending = loading || loadedListKey !== listKey;
  const visibleViewMode = selected?.format === "MARKDOWN" ? viewMode : "reading";
  const filterCount = Number(archived) + Number(Boolean(subject)) + Number(Boolean(tag)) + Number(Boolean(language));
  function clearFilters() { setQuery(""); setArchived(false); setSubject(""); setTag(""); setLanguage(""); }
  function applyFilters() {
    if (!filterDraft) return;
    setArchived(filterDraft.archived); setSubject(filterDraft.subject);
    setTag(filterDraft.tag); setLanguage(filterDraft.language); setFilterDraft(null);
  }

  function openEditor(resource?: LearningResource) {
    setEditor(resource ? {
      id: resource.id,
      title: resource.title,
      summary: resource.summary ?? "",
      subject: resource.subject ?? "",
      tags: resource.tags.join(", "),
      language: resource.language ?? "pt-BR",
      body: resource.body ?? "",
      format: resource.format,
      sourceType: resource.sourceType,
      sourceUrl: resource.sourceUrl ?? "",
      sourceLabel: resource.sourceLabel ?? "",
      copyProtected: resource.copyProtected,
    } : { ...EMPTY_EDITOR });
  }

  async function saveEditor() {
    if (!editor || busy) return;
    const hasContent = editor.format === "LINK" ? Boolean(editor.sourceUrl.trim()) : Boolean(editor.body.trim());
    if (!editor.title.trim() || !hasContent) {
      notify(editor.format === "LINK" ? "Informe título e URL." : "Informe título e conteúdo.");
      return;
    }
    setBusy(true);
    try {
      const previousRevision = selected?.revision;
      const input = {
        title: editor.title.trim(),
        summary: editor.summary.trim() || undefined,
        subject: editor.subject.trim() || undefined,
        tags: tagsFromText(editor.tags),
        language: editor.language.trim() || undefined,
        body: editor.format === "LINK" ? undefined : editor.body,
        format: editor.format,
        sourceType: editor.sourceType,
        sourceUrl: editor.sourceUrl.trim() || undefined,
        sourceLabel: editor.sourceLabel.trim() || undefined,
        copyProtected: editor.copyProtected,
      };
      const saved = editor.id
        ? await updateLibraryResource(editor.id, input)
        : await createLibraryResource(input);
      setSelected(saved);
      setEditor(null);
      setViewMode("reading");
      await Promise.all([loadLibrary(), refreshFacets()]);
      notify(
        editor.id && previousRevision === saved.revision
          ? "Metadados atualizados sem criar nova revisão de conteúdo."
          : editor.id
            ? "Material atualizado. Jornadas existentes preservam seus snapshots."
            : "Material criado na Biblioteca.",
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível salvar o material.", "error");
    } finally { setBusy(false); }
  }

  async function archive(resource: LearningResource) {
    if (busy) return;
    setBusy(true);
    try {
      await archiveLibraryResource(resource.id);
      setSelected(null);
      await Promise.all([loadLibrary(), refreshFacets()]);
      notify("Material arquivado. Snapshots existentes foram preservados.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível arquivar.", "error");
    } finally { setBusy(false); }
  }

  async function restore(resource: LearningResource) {
    if (busy) return;
    setBusy(true);
    try {
      await restoreLibraryResource(resource.id);
      setSelected(null);
      await Promise.all([loadLibrary(), refreshFacets()]);
      notify("Material restaurado.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível restaurar.", "error");
    } finally { setBusy(false); }
  }

  async function openReuse() {
    if (!selected) return;
    const request = ++reuseRequest.current;
    setReuseOpen(true);
    setReuseStatus("loading");
    setJourneys([]);
    setTargetJourneyId("");
    setTargetModule("");
    try {
      const groups = await Promise.all(classrooms.map(async (classroom) => {
        const rows = await fetchJourneys(classroom.id);
        // Published Journeys are listed too, disabled, so a classroom never shows
        // up as an empty, unclickable group.
        return rows.filter((row) => row.status !== "ARCHIVED")
          .map((row) => ({ ...row, classroomName: classroom.name }));
      }));
      if (request === reuseRequest.current) { setJourneys(groups.flat()); setReuseStatus("ready"); }
    } catch {
      if (request === reuseRequest.current) setReuseStatus("error");
    }
  }

  function closeReuse() { reuseRequest.current += 1; setReuseOpen(false); }

  async function addToJourney() {
    if (!selected || !targetJourney || reuseStatus !== "ready" || busy) return;
    setBusy(true);
    try {
      const sectionTitle = targetModule || targetJourney.stages.at(-1)?.sectionTitle || "Módulo 1";
      const saved = await updateJourney(targetJourney.id, {
        classroomId: targetJourney.classroomId,
        title: targetJourney.title,
        description: targetJourney.description ?? undefined,
        stages: [
          ...targetJourney.stages.map((stage) => ({
            id: stage.id,
            title: stage.title,
            description: stage.description ?? undefined,
            unlockRule: stage.unlockRule,
            completionRule: stage.completionRule,
            sectionId: stage.sectionId ?? undefined,
            sectionTitle: stage.sectionTitle ?? undefined,
            itemType: stage.itemType,
            learningResourceId: stage.learningResourceId ?? undefined,
          })),
          {
            title: selected.title,
            description: selected.summary ?? undefined,
            unlockRule: targetJourney.stages.length ? "PREVIOUS_STAGE_COMPLETED" as const : "IMMEDIATE" as const,
            completionRule: "MANUAL" as const,
            sectionTitle,
            itemType: "CONTENT" as const,
            learningResourceId: selected.id,
          },
        ],
      });
      setJourneys((current) => current.map((row) =>
        row.id === saved.id ? { ...saved, classroomName: row.classroomName } : row,
      ));
      closeReuse();
      await loadUsage(selected);
      notify(`Material adicionado como snapshot da revisão ${selected.revision}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível adicionar à Jornada.", "error");
    } finally { setBusy(false); }
  }

  async function refreshSnapshot(row: LibraryJourneyUsage) {
    if (!selected || busy || !row.refreshAllowed) return;
    if (!window.confirm("Substituir o conteúdo desta etapa pela revisão atual da Biblioteca? Alterações locais serão substituídas.")) return;
    setBusy(true);
    try {
      await refreshJourneyStageResource(row.journeyId, row.stageId, row.currentRevision);
      await loadUsage(selected);
      notify(`Snapshot atualizado para a revisão ${selected.revision}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível atualizar o snapshot.", "error");
    } finally { setBusy(false); }
  }

  function navigateToContent(anchor: string) {
    chooseView("reading");
    window.setTimeout(() => {
      const target = document.getElementById(anchor);
      if (!target) return;
      target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      if (target instanceof HTMLElement) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }, 0);
  }

  /** v0.13.1: the reviewed draft becomes a DRAFT Journey; the material stays in the Library. */
  async function createJourneyFromLibrary(classroomId: string, draft: ContentDraft) {
    try {
      const saved = await materializeContentDraft(classroomId, draft);
      const classroomName = classrooms.find((item) => item.id === classroomId)?.name ?? "turma";
      setJourneyBuilderOpen(false);
      if (selected) await loadUsage(selected);
      notify(`Jornada “${saved.title}” criada como rascunho em ${classroomName}. Revise e publique pela turma.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível criar a Jornada.", "error");
      throw error;
    }
  }

  function exportMarkdown(resource: LearningResource) {
    if (!resource.body) return;
    const safeName = resource.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9-_]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "material";
    const url = URL.createObjectURL(new Blob([resource.body], { type: "text/markdown;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${safeName}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (importOpen) {
    return <LibraryImportPanel
      notify={notify}
      onCancel={() => setImportOpen(false)}
      onImported={(resource) => {
        setImportOpen(false);
        setSelected(resource);
        setViewMode("reading");
        void Promise.all([loadLibrary(), refreshFacets()]);
      }}
    />;
  }

  if (journeyBuilderOpen && selected) {
    return (
      <section className={styles.workspace} aria-labelledby="library-journey-title">
        <button className={styles.back} type="button" onClick={() => setJourneyBuilderOpen(false)}><InterfaceSymbol icon="back" /> {selected.title}</button>
        <header className={styles.heading}>
          <div><span>NOVA JORNADA</span><h2 id="library-journey-title">Criar Jornada com este material</h2>
            <p>Escolha a turma e como organizar. A Jornada é criada como rascunho; nada é publicado antes da sua revisão.</p></div>
        </header>
        <LibraryJourneyBuilder classrooms={classrooms} resource={selected} notify={notify}
          onCancel={() => setJourneyBuilderOpen(false)} onUseDraft={createJourneyFromLibrary} />
      </section>
    );
  }

  if (editor) {
    return (
      <section className={styles.workspace}>
        <button className={styles.back} type="button" onClick={() => setEditor(null)}><InterfaceSymbol icon="back" /> Biblioteca</button>
        <header className={styles.heading}>
          <div><span>MATERIAL</span><h2>{editor.id ? "Editar material" : "Novo material"}</h2>
            <p>Metadados organizam o acervo; a revisão avança somente quando o conteúdo muda.</p></div>
        </header>
        <div className={styles.editor}>
          <div className={styles.editorMeta}>
            <label><span>Título</span><input value={editor.title} onChange={(e) => setEditor({ ...editor, title: e.target.value })} /></label>
            <label><span>Assunto</span><input value={editor.subject} placeholder="Ex.: Banco de Dados" onChange={(e) => setEditor({ ...editor, subject: e.target.value })} /></label>
            <label><span>Tags</span><input value={editor.tags} placeholder="SQL, SELECT, consultas" onChange={(e) => setEditor({ ...editor, tags: e.target.value })} /></label>
            <label><span>Idioma</span><input value={editor.language} placeholder="pt-BR" onChange={(e) => setEditor({ ...editor, language: e.target.value })} /></label>
          </div>
          <label className={styles.fullField}><span>Descrição</span><input value={editor.summary} onChange={(e) => setEditor({ ...editor, summary: e.target.value })} /></label>
          <label className={`${styles.fullField} ${styles.copyToggle}`}>
            <input type="checkbox" checked={editor.copyProtected} onChange={(e) => setEditor({ ...editor, copyProtected: e.target.checked })} />
            <span>Impedir cópia do conteúdo
              <small>Vale em qualquer Jornada que use este material. Os alunos não conseguem selecionar, copiar nem usar o botão direito no leitor.</small>
            </span>
          </label>
          {editor.format === "LINK" ? (
            <div className={styles.editorMeta}>
              <label><span>URL</span><input value={editor.sourceUrl} onChange={(e) => setEditor({ ...editor, sourceUrl: e.target.value })} placeholder="https://..." /></label>
              <label><span>Rótulo da fonte</span><input value={editor.sourceLabel} onChange={(e) => setEditor({ ...editor, sourceLabel: e.target.value })} placeholder="Opcional" /></label>
            </div>
          ) : (<>
            {externalImages.length > 0 && (
                    <div className={styles.externalImages} role="status">
                      <strong>{externalImages.length === 1 ? "1 imagem externa não será exibida" : `${externalImages.length} imagens externas não serão exibidas`}</strong>
                      <span>Imagens de outros sites não são carregadas pela Ramuvi. Envie cada imagem pelo editor para que ela apareça com segurança.</span>
                      <ul>{externalImages.map((reference) => (
                        <li key={reference.start}><span>{reference.alt || "Imagem sem descrição"}</span>
                          <button type="button" onClick={() => replaceExternalImage(reference)}>Substituir por upload</button></li>
                      ))}</ul>
                    </div>
                  )}
            <div className={styles.editorSplit}>
              <div className={styles.contentField}>
                <div className={styles.contentFieldHeader}>
                  <label htmlFor="library-markdown-body">Markdown</label>
                  <span className={styles.contentFieldActions}>
                    <button type="button" className={styles.insertImage} onClick={() => openImageDialog(null)}>
                      {selectionIsImage ? "Substituir imagem" : "Imagem"}
                    </button>
                    <button type="button" className={styles.insertImage} onClick={() => insertAtSelection(MERMAID_TEMPLATE)}>
                      Diagrama
                    </button>
                  </span>
                </div>
                <textarea id="library-markdown-body" ref={bodyField} value={editor.body}
                  onChange={(e) => setEditor({ ...editor, body: e.target.value })}
                  onSelect={() => setSelectionIsImage(selectedImage(currentSelection()) !== null)}
                  onPaste={(event) => {
                    const pasted = Array.from(event.clipboardData.files).find((item) => /^image\/(png|jpeg|webp|svg\+xml)$/.test(item.type));
                    if (!pasted) return;
                    event.preventDefault();
                    openImageDialog(pasted);
                  }}
                  spellCheck={false} />
              </div>
              <section className={styles.previewPane} aria-label="Preview do material">
                <span className={styles.previewLabel}>Preview</span>
                <div className={styles.previewScroll}>
                  {editor.body.trim() ? <AnchoredMarkdown resolveAsset={teacherAssets}>{editor.body}</AnchoredMarkdown> : <p className={styles.previewEmpty}>O conteúdo formatado aparecerá aqui.</p>}
                </div>
              </section>
            </div>
          </>)}
          {imageDraft && <ImageInsertDialog draft={imageDraft} onClose={() => setImageDraft(null)}
            onInsert={(markdown) => { insertAtSelection(markdown); setImageDraft(null); }} />}
          <div className={styles.editorActions}>
            <button type="button" onClick={() => setEditor(null)}>Cancelar</button>
            <button className={styles.primary} type="button" disabled={busy} onClick={() => void saveEditor()}>{busy ? "Salvando..." : "Salvar alterações"}</button>
          </div>
        </div>
      </section>
    );
  }

  if (selected) {
    const updateCount = usage?.journeys.filter((row) => row.updateAvailable).length ?? 0;
    return (
      <section className={`${styles.workspace} ${styles.materialPage}`}>
        <header className={styles.materialBar} data-structured={selected.format === "MARKDOWN"}>
          <IconButton label="Voltar à Biblioteca" className={styles.barIcon} onClick={() => setSelected(null)}><InterfaceSymbol icon="back" /></IconButton>
          <h2 className={styles.materialTitle} title={selected.title}>{selected.title}</h2>
          {selected.format === "MARKDOWN" && <nav className={styles.viewSwitch} aria-label="Visualizações do material">
            {([["reading", "Leitura"], ["structure", "Estrutura"], ["map", "Mapa"]] as const).map(([value, label]) =>
              <button key={value} type="button" className={viewMode === value ? styles.viewSwitchActive : ""} aria-current={viewMode === value ? "page" : undefined} onClick={() => chooseView(value)}>{label}</button>
            )}
          </nav>}
          <Menu trigger={(props) => (
            <IconButton {...props} label={updateCount > 0 ? `Ações do material (${updateCount} ${updateCount === 1 ? "atualização disponível" : "atualizações disponíveis"})` : "Ações do material"} className={styles.barIcon}>
              <MoreIcon />{updateCount > 0 && <span className={styles.barDot} aria-hidden="true" />}
            </IconButton>
          )}>
            {!selected.archivedAt ? <>
              <MenuItem icon={<EditIcon />} onSelect={() => openEditor(selected)}>Editar material</MenuItem>
              {interactiveEnabled && selected.format === "MARKDOWN" && <MenuItem icon={<EditIcon />} onSelect={() => setCompositionOpen(true)}>Compor simuladores</MenuItem>}
              <MenuSeparator />
              <MenuItem icon={<JourneyIcon />} disabled={classrooms.length === 0} onSelect={() => setJourneyBuilderOpen(true)}
                description={classrooms.length === 0 ? "Crie uma turma primeiro" : "Estudo no Learn"}>Criar Jornada</MenuItem>
              <MenuItem icon={<AddToIcon />} onSelect={() => void openReuse()} description="Estudo no Learn">Adicionar a uma Jornada</MenuItem>
              <MenuItem icon={<UsageIcon />} testId="library-usage-open" onSelect={() => setUsageOpen(true)}
                description={updateCount > 0 ? `${updateCount} ${updateCount === 1 ? "atualização disponível" : "atualizações disponíveis"}` : undefined}>Uso em Jornadas</MenuItem>
              {sharingEnabled && <MenuItem icon={<ShareIcon />} testId="library-share-open" onSelect={() => setShareOpen(true)} description="Link independente da turma e da Arena">Compartilhar</MenuItem>}
              <MenuSeparator />
              <MenuItem icon={<InfoIcon />} onSelect={() => setDetailsOpen(true)}>Detalhes e revisão</MenuItem>
              {selected.body && <MenuItem icon={<DownloadIcon />} disabled={hybrid} description={hybrid ? "O Markdown isolado perderia as revisões" : undefined} onSelect={() => exportMarkdown(selected)}>Exportar Markdown</MenuItem>}
              <MenuSeparator />
              <MenuItem icon={<ArchiveIcon />} danger onSelect={() => void archive(selected)}
                description="Jornadas existentes preservam seus snapshots">Arquivar</MenuItem>
            </> : <>
              <MenuItem icon={<RestoreIcon />} onSelect={() => void restore(selected)}>Restaurar</MenuItem>
              <MenuItem icon={<InfoIcon />} onSelect={() => setDetailsOpen(true)}>Detalhes e revisão</MenuItem>
            </>}
          </Menu>
        </header>

        {visibleViewMode === "reading" && <article className={styles.reader} data-testid="library-reading">
          {hybrid && (!interactiveEnabled || previewError === previewKey) && <p role="status">Simuladores indisponíveis nesta visualização.</p>}
          {selected.format === "LINK" && selected.sourceUrl
            ? <div className={styles.externalResource}><strong>Recurso externo</strong><p>O conteúdo permanece na fonte original.</p>{safeExternalUrl(selected.sourceUrl)
              ? <a href={safeExternalUrl(selected.sourceUrl)!} target="_blank" rel="noopener noreferrer">Abrir fonte ↗</a>
              : <span>Endereço da fonte inválido.</span>}</div>
            : selected.body
              ? selected.format === "PLAIN_TEXT" ? <div className={styles.plainText}>{selected.body}</div> : <AnchoredMarkdown expandTables outline={selected.outline} resolveAsset={teacherAssets} interactive={materialPreview?.key === previewKey && interactiveEnabled ? materialPreview.documents : undefined}>{selected.body}</AnchoredMarkdown>
              : <p>Este material ainda não possui conteúdo.</p>}
        </article>}
        {visibleViewMode === "structure" && <ContentOutlineView outline={selected.outline} onNavigate={navigateToContent} />}
        {selected.format === "MARKDOWN" && <div hidden={viewMode !== "map"} className={styles.explorerHost}><ContentExplorer key={`${selected.id}:${selected.revision}`} active={viewMode === "map"} outline={selected.format === "MARKDOWN" ? selected.outline : []} title={selected.title} body={selected.body ?? ""} resolveAsset={teacherAssets} /></div>}

        {compositionOpen && <JourneyCompositionDialog key={selected.id} materialId={selected.id} title={selected.title} onClose={() => setCompositionOpen(false)} onSaved={async () => { const updated = await fetchLibraryResource(selected.id); setSelected(updated); await loadLibrary(); }}/>}
        {usageOpen && <LibraryDialog eyebrow="REUTILIZAÇÃO" title="Uso em Jornadas" wide closeLabel="Fechar uso em Jornadas" onClose={() => setUsageOpen(false)}
          description="Snapshots só mudam quando o professor solicita explicitamente.">
          {updateCount > 0 && <strong className={styles.updateBadge}>{updateCount} {updateCount === 1 ? "atualização disponível" : "atualizações disponíveis"}</strong>}
          {usageStatus === "loading" ? <p role="status">Consultando uso em Jornadas...</p>
            : usageStatus === "error" ? <div role="alert" className={styles.usageEmpty}><p>Não foi possível consultar o uso deste material.</p><button className={styles.clearFilters} type="button" onClick={(event) => { event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus(); void loadUsage(selected); }}>Tentar novamente</button></div>
            : !usage || usage.journeys.length === 0
            ? <div className={styles.usageEmpty}>Este material ainda não foi usado em nenhuma Jornada.</div>
            : <div className={styles.usageList}>{usage.journeys.map((row) =>
              <article key={`${row.journeyId}:${row.stageId}`} className={styles.usageRow}>
                <div><strong>{row.journeyTitle}</strong><span>{row.classroomName} · {row.stageTitle}{row.kind === "STRUCTURED" ? " · estruturada a partir deste material" : row.differsFromCurrentSource ? " · texto diferente do original atual" : ""}</span></div>
                <div className={styles.usageRevision}><small>Snapshot</small><b>r{row.snapshotRevision ?? "—"}{row.updateAvailable ? ` → r${row.currentRevision}` : ""}</b></div>
                {row.refreshAllowed
                  ? <button type="button" disabled={busy} onClick={() => void refreshSnapshot(row)}>Atualizar snapshot</button>
                  : row.updateAvailable || row.differsFromCurrentSource
                    ? <span className={styles.snapshotLocked} title={row.kind === "STRUCTURED" ? "Etapas estruturadas não são atualizadas no lugar: crie uma nova Jornada a partir da revisão atual." : undefined}>{row.kind === "STRUCTURED" ? "Nova revisão disponível" : "Snapshot preservado"}</span>
                    : <span className={styles.snapshotCurrent}>Atual</span>}
              </article>
            )}</div>}
        </LibraryDialog>}

        {detailsOpen && <LibraryDialog eyebrow="MATERIAL" title="Detalhes e revisão" closeLabel="Fechar detalhes do material" onClose={() => setDetailsOpen(false)}>
          <dl className={styles.detailsList}>
            <div><dt>Título</dt><dd>{selected.title}</dd></div>
            <div><dt>Descrição</dt><dd>{selected.summary || "Sem descrição."}</dd></div>
            <div><dt>Revisão</dt><dd>Revisão {selected.revision} · atualizado em {new Date(selected.updatedAt).toLocaleDateString("pt-BR")}</dd></div>
            <div><dt>Origem</dt><dd>{sourceName(selected)}{selected.sourceReference ? ` · ${selected.sourceLabel || selected.sourceReference}` : ""}{selected.sourceSnapshotAt ? ` · snapshot de ${new Date(selected.sourceSnapshotAt).toLocaleDateString("pt-BR")}` : ""}</dd></div>
            {selected.subject && <div><dt>Assunto</dt><dd>{selected.subject}</dd></div>}
            {selected.tags.length > 0 && <div><dt>Tags</dt><dd className={styles.tagList}>{selected.tags.map((value) => <span key={value}>{value}</span>)}</dd></div>}
            {selected.language && <div><dt>Idioma</dt><dd>{selected.language}</dd></div>}
            <div><dt>Cópia</dt><dd>{selected.copyProtected ? "Protegida: alunos não copiam o conteúdo" : "Permitida"}</dd></div>
            {selected.archivedAt && <div><dt>Situação</dt><dd>Arquivado</dd></div>}
          </dl>
        </LibraryDialog>}

        {shareOpen && sharingEnabled && <LibrarySharePanel resourceId={selected.id} resourceTitle={selected.title} notify={notify} onClose={() => setShareOpen(false)} />}

        {reuseOpen && <LibraryDialog eyebrow="REUTILIZAR MATERIAL" title="Adicionar a uma Jornada" closeLabel="Fechar reutilização de material" onClose={closeReuse}
          description="Somente Jornadas em rascunho podem receber novos conteúdos.">
            {reuseStatus === "loading" ? <p role="status">Carregando Jornadas...</p>
              : reuseStatus === "error" ? <div role="alert"><p>Não foi possível carregar as Jornadas.</p><button className={styles.clearFilters} type="button" onClick={(event) => { event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus(); void openReuse(); }}>Tentar novamente</button></div>
              : journeys.some((journey) => journey.status === "DRAFT") ? (
              <label><span>Jornada</span><select value={targetJourneyId} onChange={(e) => { setTargetJourneyId(e.target.value); setTargetModule(""); }}>
                <option value="">Selecionar Jornada...</option>
                {classrooms.filter((classroom) => journeys.some((journey) => journey.classroomId === classroom.id)).map((classroom) =>
                  <optgroup key={classroom.id} label={`Turma: ${classroom.name}`}>{journeys.filter((journey) => journey.classroomId === classroom.id).map((journey) =>
                    <option key={journey.id} value={journey.id} disabled={journey.status !== "DRAFT"}>
                      {journey.status === "DRAFT" ? journey.title : `${journey.title} (publicada, não recebe conteúdo)`}
                    </option>)}</optgroup>)}
              </select></label>
            ) : (
              <p className={styles.reuseEmpty} role="status">Nenhuma Jornada em rascunho. Crie uma Jornada na turma (ela começa como rascunho) e volte para adicionar este material.</p>
            )}
            {targetJourney && <label><span>Módulo</span><select value={targetModule} onChange={(e) => setTargetModule(e.target.value)}><option value="">Adicionar ao módulo final</option>{modules.map((module) => <option key={module} value={module}>{module}</option>)}</select></label>}
            <div className={styles.editorActions}><button type="button" onClick={closeReuse}>Cancelar</button><button className={styles.primary} type="button" disabled={reuseStatus !== "ready" || !targetJourneyId || busy} onClick={() => void addToJourney()}>Adicionar snapshot</button></div>
        </LibraryDialog>}
      </section>
    );
  }

  if (interactiveEnabled && interactiveOpen) return <InteractiveLibraryPanel onBack={() => setInteractiveOpen(false)} />;

  return (
    <section className={`${styles.workspace} ${styles.catalogPage}`}>
      <header className={styles.catalogHeading}>
        <h1>Biblioteca</h1>
        <div className={styles.catalogActions}>
          <button className={styles.primary} type="button" onClick={() => openEditor()}><InterfaceSymbol icon="add" size={18} /> Novo material</button>
          <button type="button" aria-label="Importar material" onClick={() => setImportOpen(true)}><InterfaceSymbol icon="upload" size={18} /> Importar</button>
          {interactiveEnabled && <button type="button" onClick={() => setInteractiveOpen(true)}>Recursos interativos</button>}
        </div>
      </header>
      <div className={styles.catalogToolbar} role="search" aria-label="Buscar e filtrar materiais">
        <label className="teach-catalog-search"><span className="sr-only">Buscar materiais</span><InterfaceSymbol icon="search" size={18}/><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar materiais..." /></label>
        <IconButton label={filterCount ? `Filtrar materiais (${filterCount} ativos)` : "Filtrar materiais"} className={styles.filterTrigger} aria-haspopup="dialog" aria-expanded={Boolean(filterDraft)} data-filter-active={filterCount > 0} onClick={() => setFilterDraft({ archived, subject, tag, language })}><InterfaceSymbol icon="filter" />{filterCount > 0 && <span className={styles.filterDot} aria-hidden="true"/>}</IconButton>
        <StatusFilter icon="sort" label="Ordenar materiais" groupLabel="Ordenar por" value={sort} defaultValue="RECENT" options={[{value:"RECENT",label:"Recentes"},{value:"TITLE_ASC",label:"Título A–Z"},{value:"TITLE_DESC",label:"Título Z–A"}]} onChange={setSort}/>
      </div>
      {!catalogPending && !listError && <div className={styles.catalogSummary}><span role="status">{resources.length} {resources.length === 1 ? "material" : "materiais"}{archived ? resources.length === 1 ? " arquivado" : " arquivados" : ""}</span>{(filtersActive || archived) && <button className={styles.clearFilters} type="button" onClick={clearFilters}>Limpar filtros</button>}</div>}
      {filterDraft && <LibraryDialog eyebrow="" title="Filtrar materiais" closeLabel="Fechar filtros de materiais" onClose={() => setFilterDraft(null)}>
        {facetsError && <div role="alert"><p>Não foi possível carregar as opções de assunto, tag e idioma.</p><button type="button" className={styles.clearFilters} onClick={(event) => { event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus(); void refreshFacets(); }}>Tentar novamente</button></div>}
        <div className={styles.compoundFilters}>
          <label><span>Situação</span><select value={filterDraft.archived ? "archived" : "active"} onChange={e => setFilterDraft({...filterDraft, archived:e.target.value === "archived"})}><option value="active">Ativos</option><option value="archived">Arquivados</option></select></label>
          {([{key:"subject",label:"Assunto",values:facets.subjects},{key:"tag",label:"Tag",values:facets.tags},{key:"language",label:"Idioma",values:facets.languages}] as const).map(({key,label,values}) => <label key={key}><span>{label}</span><select value={filterDraft[key]} onChange={e => setFilterDraft({...filterDraft,[key]:e.target.value})}><option value="">{key === "tag" ? "Todas" : "Todos"}</option>{[...new Set([...values,...(filterDraft[key] ? [filterDraft[key]] : [])])].map(value => <option key={value} value={value}>{value}</option>)}</select></label>)}
        </div>
        <div className={styles.editorActions}><button type="button" onClick={() => setFilterDraft({archived:false,subject:"",tag:"",language:""})}>Limpar</button><button className={styles.primary} type="button" onClick={applyFilters}>Aplicar filtros</button></div>
      </LibraryDialog>}
      {catalogPending ? <div className={styles.catalogEmpty} role="status">Carregando Biblioteca...</div> : listError ? <div className={styles.catalogEmpty} role="alert"><strong>Não foi possível carregar a Biblioteca.</strong><button className={styles.clearFilters} type="button" onClick={() => void loadLibrary()}>Tentar novamente</button></div> : resources.length === 0
        ? <div className={styles.catalogEmpty}><span className={styles.emptyIcon}><InterfaceSymbol icon={filtersActive ? "search" : "study"} size={30}/></span><strong>{filtersActive ? "Nenhum material corresponde aos filtros." : archived ? "Nenhum material arquivado." : "Sua Biblioteca ainda está vazia"}</strong><p>{filtersActive ? "Ajuste a busca ou os filtros." : archived ? "Os materiais arquivados aparecerão aqui." : "Crie ou importe materiais para reutilizar nas suas jornadas."}</p></div>
        : <div className={styles.list}>{resources.map((resource) =>
          <button className={styles.row} type="button" key={resource.id} onClick={() => { setUsageState(null); setSelected(resource); }}>
            <span className={styles.rowMain}><strong>{resource.title}</strong>{resource.summary && <small>{resource.summary}</small>}<span className={styles.rowTags}>{resource.subject && <b>{resource.subject}</b>}{resource.tags.slice(0, 3).map((value) => <i key={value}>{value}</i>)}{resource.tags.length > 3 && <i>+{resource.tags.length - 3}</i>}</span></span>
            <span className={styles.meta}><span>{sourceName(resource)}</span><span aria-hidden="true">·</span><b title={`Revisão ${resource.revision} do material`}>Revisão {resource.revision}</b><span aria-hidden="true">·</span><small>{new Date(resource.updatedAt).toLocaleDateString("pt-BR")}</small></span><InterfaceSymbol icon="forward" size={20} />
          </button>
        )}</div>}
    </section>
  );
}
