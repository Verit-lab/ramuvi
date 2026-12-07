"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { fetchContentIngestionCapabilities, materializeContentDraft, type ContentDraft } from "@/lib/content-ingestion-api";
import { fetchContentLibrary, type LearningResource } from "@/lib/learning-resource-api";
import JourneyCompositionDialog from "./JourneyCompositionDialog";
import JourneyCreationWizard from "@/components/JourneyCreationWizard";
import {
  archiveJourney,
  changeJourneyRelease,
  createJourney,
  fetchJourneys,
  fetchJourney,
  publishJourney,
  saveJourneyToLibrary, updateJourney,
  fetchJourneyRedemption,
  enableJourneyRedemption,
  regenerateJourneyRedemption,
  disableJourneyRedemption,
  fetchJourneyStageContent,
  updateJourneyStageContent,
  fetchJourneyMarkdown,
  previewJourneyOverwrite,
  overwriteJourneyMarkdown,
  type JourneyOverwritePreview,
  type JourneyRedemptionCode,
  type JourneyStageContent,
  type Journey,
  type JourneyInput,
  type JourneyStageInput,
} from "@/lib/journey-api";
import styles from "./JourneyManager.module.css";
import { DialogCloseButton } from "@/components/ui";
import { StatusFilter } from "@/components/ui/StatusFilter";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { useModalKeyboard } from "@/lib/use-modal-keyboard";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import type { Notify } from "@/components/ui";

type Props = {
  classroomId: string;
  classroomName: string;
  interactiveEnabled?: boolean;
  notify: Notify;
  /** Opened for editing once the list loads (deep link from the study preview). */
  initialJourneyId?: string;
  /** Journey creation is its own screen with a history entry, owned by the teacher app. */
  creating: boolean;
  onCreate: () => void;
  onCloseCreation: () => void;
};

type DraftStage = JourneyStageInput & {
  itemType?: Journey["stages"][number]["itemType"];
};

type Draft = {
  id?: string;
  title: string;
  description: string;
  status: Journey["status"];
  copyProtected: boolean;
  offlineAllowed: boolean;
  releasedChapterCount: number | null;
  stages: DraftStage[];
};

function toDraft(journey: Journey): Draft {
  return {
    id: journey.id,
    title: journey.title,
    description: journey.description ?? "",
    status: journey.status,
    copyProtected: journey.copyProtected ?? false,
    offlineAllowed: journey.offlineAllowed ?? false,
    releasedChapterCount: journey.releasedChapterCount ?? null,
    stages: journey.stages.map((stage) => ({
      id: stage.id,
      title: stage.title,
      description: stage.description ?? "",
      activityId: stage.activityId ?? undefined,
      unlockRule: stage.unlockRule,
      completionRule: stage.completionRule,
      sectionId: stage.sectionId ?? undefined,
      sectionTitle: stage.sectionTitle ?? undefined,
      itemType: stage.itemType,
      learningResourceId: stage.learningResourceId ?? undefined,
    })),
  };
}

function emptyDraft(): Draft {
  return { title: "", description: "", status: "DRAFT", copyProtected: false, offlineAllowed: true, releasedChapterCount: null, stages: [] };
}

function statusLabel(status: Journey["status"]) {
  if (status === "PUBLISHED") return "PUBLICADA";
  if (status === "ARCHIVED") return "ARQUIVADA";
  return "RASCUNHO";
}

export default function JourneyManager({ classroomId, classroomName, notify, initialJourneyId, creating, onCreate, onCloseCreation, interactiveEnabled = false }: Props) {
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [creationMode, setCreationMode] = useState<"choose" | "template" | "ai">("choose");
  const [aiAvailable, setAiAvailable] = useState(false);
  const isNewDraft = Boolean(draft && !draft.id);
  useEffect(() => {
    if (!isNewDraft) return;
    let active = true;
    void fetchContentIngestionCapabilities().then(value => { if (active) setAiAvailable(value.aiConfigured); }).catch(() => { if (active) setAiAvailable(false); });
    return () => { active = false; };
  }, [isNewDraft]);
  const catalogRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLElement>(null);
  const catalogScroll = useRef(0);
  const restoreCatalogFocus = useRef(false);
  const lastCard = useRef<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [releaseInput, setReleaseInput] = useState("auto");
  const [redemptionState, setRedemptionState] = useState<{ journeyId: string; value: JourneyRedemptionCode | null; failed?: boolean } | null>(null);
  const [redemptionReload, setRedemptionReload] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const libraryDialogRef = useRef<HTMLElement>(null);
  const libraryCloseRef = useRef<HTMLButtonElement>(null);
  useBodyScrollLock(libraryOpen);
  useModalKeyboard(libraryOpen, closeLibrary, libraryDialogRef, libraryCloseRef);
  const [libraryResources, setLibraryResources] = useState<LearningResource[]>([]);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryTargetModule, setLibraryTargetModule] = useState<string | undefined>();
  const [libraryStatus, setLibraryStatus] = useState<"loading" | "ready" | "error">("loading");
  const libraryRequest = useRef(0);
  const [markdownEditor, setMarkdownEditor] = useState<{ body: string; original: string; updatedAt: string } | null>(null);
  const [rebuildPreview, setRebuildPreview] = useState<{ source: string; preview: JourneyOverwritePreview } | null>(null);
  const [overwriteConfirmation, setOverwriteConfirmation] = useState("");
  const markdownDialogRef = useRef<HTMLElement>(null);
  const markdownCloseRef = useRef<HTMLButtonElement>(null);
  useBodyScrollLock(Boolean(markdownEditor));
  useModalKeyboard(Boolean(markdownEditor), closeMarkdown, markdownDialogRef, markdownCloseRef);
  const [compositionStage, setCompositionStage] = useState<{ id: string; title: string } | null>(null);
  const [textEditor, setTextEditor] = useState<{ content: JourneyStageContent; body: string } | null>(null);
  const textDialogRef = useRef<HTMLElement>(null);
  const textCloseRef = useRef<HTMLButtonElement>(null);
  useBodyScrollLock(Boolean(textEditor));
  useModalKeyboard(Boolean(textEditor), closeText, textDialogRef, textCloseRef);

  // The redemption code belongs to one published Journey; it is never shown for another draft.
  const redemptionJourneyId = draft?.status === "PUBLISHED" ? draft.id : undefined;
  const redemption = redemptionState && redemptionJourneyId && redemptionState.journeyId === redemptionJourneyId ? redemptionState.value : null;
  const redemptionStatus = redemptionState?.journeyId === redemptionJourneyId && redemptionState
    ? redemptionState.failed ? "error" : "ready" : "loading";
  function setRedemption(journeyId: string, value: JourneyRedemptionCode | null) {
    setRedemptionState({ journeyId, value });
  }
  useEffect(() => {
    if (!redemptionJourneyId) return;
    let active = true;
    void fetchJourneyRedemption(redemptionJourneyId).then(
      (value) => { if (active) setRedemptionState({ journeyId: redemptionJourneyId, value }); },
      () => { if (active) setRedemptionState({ journeyId: redemptionJourneyId, value: null, failed: true }); },
    );
    return () => { active = false; };
  }, [redemptionJourneyId, redemptionReload]);

  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogStatus, setCatalogStatus] = useState<"ALL" | Journey["status"]>("ALL");
  const [listError, setListError] = useState<string | null>(null);
  const [listReload, setListReload] = useState(0);

  // Never keep another classroom's (or a failed load's) catalogue on screen: a new classroom or
  // retry resets the list in the same render that observes it, before the request starts.
  const listRequestKey = `${classroomId}\n${listReload}`;
  const [listRequestedFor, setListRequestedFor] = useState(listRequestKey);
  if (listRequestedFor !== listRequestKey) {
    setListRequestedFor(listRequestKey);
    setLoading(true);
    setListError(null);
    setJourneys([]);
  }

  // Reads the current notifier without reloading the catalogue when its identity changes.
  const reportListFailure = useEffectEvent((message: string) => notify(message, "error"));

  useEffect(() => {
    let active = true;
    void fetchJourneys(classroomId)
      .then((rows) => { if (active) setJourneys(rows); })
      .catch((error) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Não foi possível carregar as jornadas.";
        setListError(message);
        reportListFailure(message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [classroomId, listReload]);

  const visibleJourneys = useMemo(() => {
    const query = catalogQuery.trim().toLocaleLowerCase("pt-BR");
    return journeys.filter((journey) =>
      (catalogStatus === "ALL" || journey.status === catalogStatus)
      && (!query || `${journey.title} ${journey.description ?? ""}`.toLocaleLowerCase("pt-BR").includes(query)));
  }, [journeys, catalogQuery, catalogStatus]);
  const filtersActive = catalogQuery.trim() !== "" || catalogStatus !== "ALL";
  const visibleLibraryResources = libraryResources.filter(resource => [resource.title,resource.summary??""].join(" ").toLocaleLowerCase("pt-BR").includes(libraryQuery.trim().toLocaleLowerCase("pt-BR")));
  function clearCatalogFilters() { setCatalogQuery(""); setCatalogStatus("ALL"); }

  const draftId = draft?.id;
  const selected = useMemo(() => draftId ? journeys.find((journey) => journey.id === draftId) : undefined, [draftId, journeys]);
  // Drafts and published Journeys are editable; the server refuses removing a
  // stage students already started. Only an archived Journey is read-only.
  const structuralLocked = draft?.status === "ARCHIVED";
  const published = draft?.status === "PUBLISHED";
  const chapterCount = new Set((draft?.stages ?? []).map(stage => stage.sectionId || stage.sectionTitle || "__default")).size;
  // The release field follows the draft's saved value whenever the draft or that value changes.
  const releaseSource = `${draft?.id}\n${draft?.releasedChapterCount}`;
  const [releaseInputFor, setReleaseInputFor] = useState(releaseSource);
  if (releaseInputFor !== releaseSource) {
    setReleaseInputFor(releaseSource);
    setReleaseInput(draft?.releasedChapterCount == null ? "auto" : String(draft.releasedChapterCount));
  }
  const stageGroups = useMemo(() => {
    if (!draft) return [];
    const groups = new Map<string, { key: string; title: string; entries: Array<{ stage: DraftStage; index: number }> }>();
    draft.stages.forEach((stage, index) => {
      const key = stage.sectionId || stage.sectionTitle || "default";
      const title = stage.sectionTitle ?? "Jornada principal";
      const group = groups.get(key) ?? { key, title, entries: [] };
      group.entries.push({ stage, index });
      groups.set(key, group);
    });
    return [...groups.values()];
  }, [draft]);

  const structureDirty = Boolean(draft && JSON.stringify(draft) !== JSON.stringify(selected ? toDraft(selected) : emptyDraft()));
  const releaseDirty = Boolean(published && releaseInput !== (draft?.releasedChapterCount == null ? "auto" : String(draft.releasedChapterCount)));
  const draftDirty = structureDirty || releaseDirty;
  function requireSavedStructure() {
    if (!structureDirty) return true;
    notify("Salve as alterações da estrutura antes de aplicar esta ação.", "error");
    return false;
  }
  function closeMarkdown() {
    if (!busy && (!markdownEditor || markdownEditor.body === markdownEditor.original || window.confirm("Descartar alterações não salvas no Markdown?"))) setMarkdownEditor(null);
  }
  function closeText() {
    if (!busy && (!textEditor || textEditor.body === (textEditor.content.body ?? "") || window.confirm("Descartar alterações não salvas no texto?"))) setTextEditor(null);
  }
  function canLeaveDraft() {
    if (busy) return false;
    return !draftDirty || window.confirm("Existem alterações não salvas nesta jornada. Deseja descartá-las?");
  }
  function selectJourney(journey: Journey) {
    if (draft?.id === journey.id) return;
    if (!canLeaveDraft()) return;
    catalogScroll.current = window.scrollY;
    lastCard.current = journey.id;
    setRedemptionState(null); setDraft(toDraft(journey)); setMoreOpen(false);
  }
  function closeDraft() {
    if (!canLeaveDraft()) return;
    restoreCatalogFocus.current = true;
    setRedemptionState(null); setDraft(null); setMoreOpen(false);
  }
  const hasDraft = Boolean(draft);
  const activeDraftId = draft?.id;
  useEffect(() => {
    if (creating) return;
    if (hasDraft && window.matchMedia("(max-width:70rem)").matches) {
      editorRef.current?.focus({preventScroll:true});
      editorRef.current?.scrollIntoView({block:"start"});
    } else if (!hasDraft && restoreCatalogFocus.current) {
      restoreCatalogFocus.current = false;
      const card = Array.from(catalogRef.current?.querySelectorAll<HTMLButtonElement>("[data-journey-id]") ?? []).find(el => el.dataset.journeyId === lastCard.current);
      (card ?? catalogRef.current?.querySelector<HTMLInputElement>("input[type=search]"))?.focus({preventScroll:true});
      window.scrollTo({top:catalogScroll.current});
    }
  }, [activeDraftId, hasDraft, creating]);

  // Deep link: opened once per requested Journey, as soon as it is present in the loaded list.
  const [openedInitialJourneyId, setOpenedInitialJourneyId] = useState<string | undefined>(undefined);
  if (initialJourneyId && openedInitialJourneyId !== initialJourneyId) {
    const target = journeys.find((journey) => journey.id === initialJourneyId);
    if (target) {
      setOpenedInitialJourneyId(initialJourneyId);
      setDraft(toDraft(target));
    }
  }
  function newJourney() { if (canLeaveDraft()) { setCreationMode("choose"); onCreate(); } }
  function openCreationTool(mode: "template" | "ai") {
    if (busy || !draft || draft.id) return;
    if (draftDirty && !window.confirm("Usar uma nova estrutura poderá substituir seu rascunho atual quando você confirmar a revisão. Continuar?")) return;
    setCreationMode(mode);
    onCreate();
  }

  function startBlankJourney() {
    setDraft(emptyDraft());
  }

  async function useContentDraft(contentDraft: ContentDraft) {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await materializeContentDraft(classroomId, contentDraft);
      setJourneys((current) => [saved, ...current.filter((journey) => journey.id !== saved.id)]);
      setDraft(toDraft(saved));
        notify("Estrutura criada como rascunho. Revise antes de publicar.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível criar a jornada a partir do rascunho.", "error");
      throw error;
    } finally {
      setBusy(false);
    }
  }

  function insertContent(groupKey?: string, resource?: LearningResource, newTitle?: string) {
    if (!draft || structuralLocked || busy) return;
    const group = groupKey ? stageGroups.find(item => item.key === groupKey) : undefined;
    if (groupKey && !group) return;
    const target = group ?? (!newTitle ? stageGroups.at(-1) : undefined);
    const sectionId = target ? target.entries[0].stage.sectionId : crypto.randomUUID();
    const sectionTitle = target ? target.entries[0].stage.sectionTitle : newTitle ?? "Módulo 1";
    const position = target ? target.entries.at(-1)!.index + 1 : draft.stages.length;
    const stages = [...draft.stages];
    stages.splice(position, 0, {
      title: resource?.title ?? "Novo conteúdo",
      description: resource?.summary ?? "",
      unlockRule: position === 0 ? "IMMEDIATE" : "PREVIOUS_STAGE_COMPLETED",
      completionRule: "MANUAL",
      itemType: "CONTENT",
      sectionId,
      sectionTitle,
      ...(resource ? { learningResourceId: resource.id } : {}),
    });
    setDraft({ ...draft, stages });
  }

  function closeLibrary() {
    libraryRequest.current += 1;
    setLibraryOpen(false);
  }

  async function openLibrary(groupKey?: string) {
    if (!draft || structuralLocked || busy) return;
    const request = ++libraryRequest.current;
    setLibraryTargetModule(groupKey);
    setLibraryQuery("");
    setLibraryResources([]);
    setLibraryStatus("loading");
    setLibraryOpen(true);
    try {
      const resources = await fetchContentLibrary();
      if (request === libraryRequest.current) { setLibraryResources(resources); setLibraryStatus("ready"); }
    } catch {
      if (request === libraryRequest.current) setLibraryStatus("error");
    }
  }

  function addFromLibrary(resource: LearningResource) {
    if (!draft || structuralLocked || busy || libraryStatus !== "ready") return;
    insertContent(libraryTargetModule, resource);
    closeLibrary();
    notify(`${resource.title} foi adicionado ao rascunho. O snapshot será criado ao salvar a Jornada.`);
  }

  function addModule() {
    if (!draft || structuralLocked || busy) return;
    const titles = new Set(stageGroups.map(group => group.title.trim().toLocaleLowerCase("pt-BR")));
    let number = stageGroups.length + 1;
    while (titles.has(`módulo ${number}`)) number += 1;
    insertContent(undefined, undefined, `Módulo ${number}`);
  }

  function patchStage(index: number, patch: Partial<DraftStage>) {
    if (!draft || structuralLocked || busy) return;
    const stages = draft.stages.map((stage, current) => current === index ? { ...stage, ...patch } : stage);
    if (stages[0]) stages[0] = { ...stages[0], unlockRule: "IMMEDIATE" };
    setDraft({ ...draft, stages });
  }

  function moveStageTo(index: number, targetIndex: number) {
    if (!draft || structuralLocked || busy || index === targetIndex || targetIndex < 0 || targetIndex >= draft.stages.length) return;
    const stages = [...draft.stages];
    const [moved] = stages.splice(index, 1);
    stages.splice(targetIndex, 0, moved);
    stages[0] = { ...stages[0], unlockRule: "IMMEDIATE" };
    setDraft({ ...draft, stages });
  }

  function moveModule(groupIndex: number, delta: number) {
    if (!draft || structuralLocked || busy) return;
    const next = groupIndex + delta;
    if (next < 0 || next >= stageGroups.length) return;
    const groups = stageGroups.map((group) => group.entries.map(({ stage }) => stage));
    [groups[groupIndex], groups[next]] = [groups[next], groups[groupIndex]];
    const stages = groups.flat();
    if (stages[0]) stages[0] = { ...stages[0], unlockRule: "IMMEDIATE" };
    setDraft({ ...draft, stages });
  }

  function removeStage(index: number) {
    if (!draft || structuralLocked || busy) return;
    const stages = draft.stages.filter((_, current) => current !== index);
    if (stages[0]) stages[0] = { ...stages[0], unlockRule: "IMMEDIATE" };
    setDraft({ ...draft, stages });
  }

  function renameModule(groupKey: string, title: string) {
    if (!draft || structuralLocked || busy) return;
    const stages = draft.stages.map((stage) => {
      const key = stage.sectionId || stage.sectionTitle || "default";
      return key === groupKey ? { ...stage, sectionTitle: title } : stage;
    });
    setDraft({ ...draft, stages });
  }

  function input(): JourneyInput | null {
    if (!draft || !draft.title.trim()) {
      notify("Defina um título para a jornada.");
      return null;
    }
    if (draft.stages.some((stage) => !stage.title.trim())) {
      notify("Todos os conteúdos precisam de título.");
      return null;
    }
    if (draft.stages.some(stage => stage.sectionTitle !== undefined && !stage.sectionTitle.trim())) {
      notify("Todos os módulos precisam de título.", "error");
      return null;
    }
    return {
      classroomId,
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      copyProtected: draft.copyProtected,
      offlineAllowed: draft.offlineAllowed,
      stages: draft.stages.map((stage, index) => ({
        id: stage.id,
        title: stage.title.trim(),
        description: stage.description?.trim() || undefined,
        activityId: stage.activityId,
        unlockRule: index === 0 ? "IMMEDIATE" : stage.unlockRule,
        completionRule: stage.completionRule,
        sectionId: stage.sectionId ?? undefined,
        sectionTitle: stage.sectionTitle ?? undefined,
        itemType: stage.itemType ?? "CONTENT",
        learningResourceId: stage.learningResourceId ?? undefined,
      })),
    };
  }

  async function save() {
    const payload = input();
    if (!payload || !draft || busy) return;
    setBusy(true);
    try {
      const saved = draft.id ? await updateJourney(draft.id, payload) : await createJourney(payload);
      setJourneys((current) => [saved, ...current.filter((journey) => journey.id !== saved.id)]);
      setDraft(toDraft(saved));
      notify(draft.id ? "Jornada atualizada." : "Jornada criada como rascunho.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível salvar a jornada.", "error");
    } finally { setBusy(false); }
  }

  async function saveToLibrary() {
    if (!draft?.id || busy || !requireSavedStructure()) return;
    setBusy(true);
    try {
      const result = await saveJourneyToLibrary(draft.id);
      const skipped = result.withoutContent ? ` ${result.withoutContent === 1 ? "1 etapa sem conteúdo ficou" : `${result.withoutContent} etapas sem conteúdo ficaram`} de fora.` : "";
      notify(result.created
        ? `Jornada salva na Biblioteca como um material.${skipped} A Jornada não foi alterada.`
        : result.alreadyInLibrary
          ? "Esta versão da jornada já está na Biblioteca."
          : "A jornada ainda não tem conteúdo para salvar na Biblioteca.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível salvar a jornada na Biblioteca.", "error");
    } finally { setBusy(false); }
  }

  // A setting, not structure: it also changes after publishing, saved at once.
  async function changeCopyProtection(copyProtected: boolean) {
    if (!draft?.id || busy || !requireSavedStructure()) return;
    setBusy(true);
    try {
      const saved = await updateJourney(draft.id, {
        classroomId, title: draft.title, description: draft.description || undefined, copyProtected,
      });
      setJourneys((current) => current.map((journey) => journey.id === saved.id ? saved : journey));
      setDraft(toDraft(saved));
      notify(copyProtected ? "Cópia do conteúdo desativada para os alunos." : "Cópia do conteúdo liberada para os alunos.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível alterar a proteção contra cópia.", "error");
    } finally { setBusy(false); }
  }

  async function changeOfflineAccess(offlineAllowed: boolean) {
    if (!draft?.id || busy || draft.status !== "PUBLISHED" || !requireSavedStructure()) return;
    if (!offlineAllowed && !window.confirm(
      "Novos downloads serão bloqueados. Cópias já baixadas serão removidas quando o dispositivo se reconectar; não é possível apagá-las imediatamente sem rede. Continuar?"
    )) return;
    setBusy(true);
    try {
      const saved = await updateJourney(draft.id, {
        classroomId, title: draft.title, description: draft.description || undefined, offlineAllowed,
      });
      setJourneys((current) => current.map((journey) => journey.id === saved.id ? saved : journey));
      setDraft(toDraft(saved));
      notify(offlineAllowed ? "Acesso offline permitido para esta Jornada." : "Novos downloads offline desativados.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível atualizar o acesso offline.", "error");
    } finally { setBusy(false); }
  }

  async function saveRelease() {
    if (!draft?.id || !published || busy || !requireSavedStructure()) return;
    const requested = releaseInput === "auto" ? null : releaseInput.trim() === "" ? NaN : Number(releaseInput);
    if (requested !== null && (!Number.isInteger(requested) || requested < 0 || requested > chapterCount)) {
      notify("Informe uma quantidade entre 0 e " + chapterCount + " capítulos.", "error");
      return;
    }
    if (requested === draft.releasedChapterCount) return;
    // Never unexpectedly hide content from students who may already have viewed it.
    if (requested !== null && (draft.releasedChapterCount === null || requested < draft.releasedChapterCount)
        && !window.confirm("A nova liberação poderá bloquear capítulos que alunos já acessaram. O progresso salvo será preservado. Continuar?")) return;
    setBusy(true);
    try {
      const saved = await changeJourneyRelease(draft.id, requested);
      setJourneys(current => current.map(journey => journey.id === saved.id ? saved : journey));
      setDraft(toDraft(saved));
      notify(requested === null
        ? "Progressão original restaurada."
        : requested === 0
          ? "Todos os capítulos foram bloqueados para os alunos."
          : requested === 1 ? "Primeiro capítulo liberado para a turma."
          : "Primeiros " + requested + " capítulos liberados para a turma.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível atualizar a liberação.", "error");
    } finally { setBusy(false); }
  }

  async function openMarkdownEditor() {
    if (!draft?.id || busy || !requireSavedStructure()) return;
    setBusy(true);
    try {
      const document = await fetchJourneyMarkdown(draft.id);
      setMarkdownEditor({ body: document.markdown, original: document.markdown, updatedAt: document.updatedAt });
      setRebuildPreview(null);
      setOverwriteConfirmation("");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível carregar o Markdown da jornada.", "error");
    } finally { setBusy(false); }
  }

  async function previewReconstruction() {
    if (!draft?.id || !markdownEditor?.body.trim() || busy) return;
    setBusy(true);
    setRebuildPreview(null);
    setOverwriteConfirmation("");
    try {
      const preview = await previewJourneyOverwrite(
        draft.id, markdownEditor.body, markdownEditor.updatedAt,
      );
      setRebuildPreview({ source: markdownEditor.body, preview });
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível analisar a substituição.", "error");
    } finally { setBusy(false); }
  }

  async function overwriteExistingJourney() {
    if (!draft?.id || !markdownEditor || !rebuildPreview ||
        rebuildPreview.source !== markdownEditor.body || busy ||
        overwriteConfirmation !== rebuildPreview.preview.confirmationTitle) return;
    setBusy(true);
    try {
      const result = await overwriteJourneyMarkdown(
        draft.id, markdownEditor.body, markdownEditor.updatedAt, overwriteConfirmation,
      );
      const saved = result.journey;
      setJourneys((current) => current.map((journey) => journey.id === saved.id ? saved : journey));
      setDraft(toDraft(saved));
      setMarkdownEditor(null);
      setRebuildPreview(null);
      setOverwriteConfirmation("");
      notify("Jornada original sobrescrita. O progresso da nova trilha foi reiniciado e uma cópia de segurança foi registrada.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível substituir a jornada.", "error");
    } finally { setBusy(false); }
  }

  async function openTextEditor(stageId: string) {
    if (!draft?.id || busy) return;
    setBusy(true);
    try {
      const content = await fetchJourneyStageContent(draft.id, stageId);
      setTextEditor({ content, body: content.body ?? "" });
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível abrir o texto do conteúdo.", "error");
    } finally { setBusy(false); }
  }

  async function saveText() {
    if (!draft?.id || !textEditor || busy) return;
    setBusy(true);
    try {
      const saved = await updateJourneyStageContent(draft.id, textEditor.content.stageId, textEditor.body, textEditor.content.updatedAt);
      // Only the text changed; unsaved edits to titles and order stay in the draft.
      setJourneys((current) => current.map((journey) => journey.id === saved.id ? saved : journey));
      setTextEditor(null);
      notify(saved.status === "PUBLISHED" ? "Texto atualizado. Os alunos já veem a versão corrigida e mantêm o progresso." : "Texto atualizado.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível salvar o texto.", "error");
    } finally { setBusy(false); }
  }

  async function publish() {
    if (!draft?.id || draft.status !== "DRAFT" || busy) return;
    if (selected && JSON.stringify(toDraft(selected)) !== JSON.stringify(draft)) {
      notify("Salve as alterações antes de publicar.");
      return;
    }
    setBusy(true);
    try {
      const published = await publishJourney(draft.id);
      setJourneys((current) => current.map((journey) => journey.id === published.id ? published : journey));
      setDraft(toDraft(published));
      notify("Jornada publicada. As revisões vinculadas e o progresso dos alunos serão preservados.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível publicar a jornada.", "error");
    } finally { setBusy(false); }
  }

  async function archive() {
    if (!draft?.id || draft.status === "ARCHIVED" || busy || !requireSavedStructure() || releaseDirty) return;
    if (!window.confirm("Arquivar esta jornada? Ela deixará de aparecer entre as jornadas publicadas para alunos. Os registros de progresso permanecem armazenados, mas esta versão ficará somente leitura.")) return;
    setBusy(true);
    try {
      const archived = await archiveJourney(draft.id);
      setJourneys((current) => current.map((journey) => journey.id === archived.id ? archived : journey));
      setDraft(toDraft(archived));
      notify("Jornada arquivada.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível arquivar a jornada.", "error");
    } finally { setBusy(false); }
  }

  if (creating) {
    return (
      <div className={styles.workspace}>
        <JourneyCreationWizard
          classroomId={classroomId}
          classroomName={classroomName}
          initialMode={creationMode}
          initialTitle={creationMode === "choose" ? "" : draft?.title ?? ""}
          onClose={() => { setCreationMode("choose"); onCloseCreation(); }}
          onBlank={startBlankJourney}
          onUseDraft={useContentDraft}
          notify={notify}
        />
      </div>
    );
  }

  return (
    <div className={`${styles.workspace} ${draft ? styles.editingWorkspace : ""}`}>
      <header className="teach-catalog-header">
        <h1 className="sr-only">Jornadas</h1>
        <p className="teach-class-context"><InterfaceSymbol icon="people" size={18} /> <span>{classroomName}</span></p>
        <button className="button primary teach-primary-action" type="button" onClick={newJourney}>+ Nova jornada</button>
      </header>

      <div className={`${styles.grid} ${draft ? styles.editing : styles.browsing}`}>
        <aside ref={catalogRef} className={styles.catalog} aria-label="Jornadas da turma">
          <div className={styles.catalogFilters} role="search" aria-label="Filtrar jornadas">
            <label className="teach-catalog-search">
              <span className="sr-only">Buscar jornadas</span>
              <InterfaceSymbol icon="search" size={18} />
              <input type="search" value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} placeholder="Buscar jornadas..." disabled={loading || Boolean(listError)} />
            </label>
            <StatusFilter key={loading || listError ? "unavailable" : "ready"} label="Situação da jornada" value={catalogStatus} defaultValue="ALL"
              disabled={loading || Boolean(listError)}
              options={[{ value: "ALL", label: "Todos" }, { value: "DRAFT", label: "Rascunhos" }, { value: "PUBLISHED", label: "Publicadas" }, { value: "ARCHIVED", label: "Arquivadas" }]}
              onChange={setCatalogStatus} />
            {!loading && !listError && journeys.length > 0 ? (
              <div className={styles.catalogSummary}>
                <span role="status">{filtersActive ? `${visibleJourneys.length} de ${journeys.length} jornadas` : `${journeys.length} ${journeys.length === 1 ? "jornada" : "jornadas"}`}</span>
                {filtersActive ? <button type="button" className={styles.catalogClear} onClick={clearCatalogFilters}>Limpar filtros</button> : null}
              </div>
            ) : null}
          </div>
          {loading ? (
            <div className={styles.emptyCatalog} role="status">Carregando jornadas...</div>
          ) : listError ? (
            <div className={styles.emptyCatalog} role="alert">
              <span>Não foi possível carregar as jornadas de {classroomName}.</span>
              <button type="button" className={styles.catalogClear} onClick={() => setListReload((value) => value + 1)}>Tentar novamente</button>
            </div>
          ) : journeys.length === 0 ? (
            <div className={styles.emptyCatalog}>Nenhuma jornada criada para {classroomName}.</div>
          ) : visibleJourneys.length === 0 ? (
            <div className={styles.emptyCatalog}>
              <span>Nenhuma jornada corresponde aos filtros.</span>
            </div>
          ) : visibleJourneys.map((journey) => (
            <button key={journey.id} data-journey-id={journey.id} type="button" aria-pressed={draft?.id === journey.id} className={`${styles.card} ${draft?.id === journey.id ? styles.active : ""}`} onClick={() => selectJourney(journey)}>
              <div className={styles.cardTop}>
                <span className={styles.cardIcon}><InterfaceSymbol icon="journey" size={20} /></span>
                <div className={styles.cardIdentity}><h3>{journey.title}</h3><span className={`${styles.cardStatus} ${styles[journey.status.toLowerCase()]}`}>{statusLabel(journey.status)}</span></div>
                <InterfaceSymbol icon="chevron" size={18} />
              </div>
              {journey.description && <p>{journey.description}</p>}
              <div className={styles.cardMeta}><span>{journey.stages.length} {journey.stages.length === 1 ? "conteúdo" : "conteúdos"}</span><span>Atualizada {new Date(journey.updatedAt).toLocaleDateString("pt-BR")}</span></div>
            </button>
          ))}
        </aside>

        <section ref={editorRef} tabIndex={-1} aria-label="Editor de jornada" className={styles.editor}>
          {!draft ? (
            <div className={styles.editorEmpty}><strong>Selecione ou crie uma jornada</strong><span>Organize os conteúdos da Jornada e defina como seus alunos avançam.</span></div>
          ) : (
            <>
              <button type="button" className={styles.mobileBack} disabled={busy} onClick={closeDraft}><InterfaceSymbol icon="back" size={18}/> Voltar às jornadas</button>
              <div className={styles.editorHead}>
                <div>
                  <h3>{draft.id ? draft.title || "Jornada sem título" : "Nova jornada"}</h3>
                  <p>{structuralLocked
                    ? "Jornada arquivada: somente leitura."
                    : published
                      ? "Publicada e editável. Os alunos mantêm o progresso; um conteúdo que algum aluno já começou não pode ser removido."
                      : "Rascunho editável. Organize módulos e conteúdos; as regras de progressão são aplicadas automaticamente."}</p>
                </div>
                <div className={styles.actions}>
                  {draft.id && <a className={styles.secondary} href={`/learn/journeys/${draft.id}?preview=teacher`}>Ver jornada</a>}
                  {draft.status !== "ARCHIVED" && <button className={styles.primary} type="button" disabled={busy} onClick={() => void save()}>{busy ? "Salvando..." : published ? "Salvar alterações" : "Salvar"}</button>}
                  {draft.id && draft.status === "DRAFT" && <button className={styles.ghost} type="button" disabled={busy || structureDirty || draft.stages.length === 0} onClick={() => void publish()}>Publicar</button>}
                  <div className={styles.moreActions}><button className={styles.secondary} type="button" aria-label="Mais ações" aria-expanded={moreOpen} onClick={() => setMoreOpen((value) => !value)}>•••</button>{moreOpen && <div className={styles.moreMenu}>{draft.id && draft.status !== "ARCHIVED" && <button type="button" disabled={busy || draftDirty} onClick={() => { setMoreOpen(false); void openMarkdownEditor(); }}>Sobrescrever jornada (Markdown)</button>}<button type="button" disabled={busy} onClick={closeDraft}>Fechar painel</button>{draft.id && draft.stages.length > 0 && <button type="button" disabled={busy || structureDirty} onClick={() => { setMoreOpen(false); void saveToLibrary(); }}>Salvar jornada na Biblioteca</button>}{draft.id && draft.status !== "ARCHIVED" && <button className={styles.moreDanger} type="button" disabled={busy || draftDirty} onClick={() => { setMoreOpen(false); void archive(); }}>Arquivar jornada</button>}</div>}</div>
                </div>
              </div>

              {!draft.id && <div className={styles.creationTools} aria-label="Ferramentas de criação">
                <button className={styles.secondary} type="button" disabled={busy} onClick={() => openCreationTool("template")}><InterfaceSymbol icon="clipboard" size={18} /> Usar um modelo</button>
                {aiAvailable && <button className={styles.secondary} type="button" disabled={busy} onClick={() => openCreationTool("ai")}><InterfaceSymbol icon="tools" size={18} /> Criar com IA</button>}
              </div>}
              {draftDirty && <p className={styles.unsavedNotice} role="status">{structureDirty ? "Alterações da estrutura não salvas. Salve antes de publicar, exportar ou aplicar configurações." : "Liberação de capítulos ainda não aplicada."}</p>}
              {draft.status !== "DRAFT" ? (
                    <div className={styles.publishedSummary}>
                      {published ? (
                        <div className={styles.fields}>
                          <label className={styles.field}><span>Título</span><input disabled={busy} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
                          <label className={`${styles.field} ${styles.full}`}><span>Descrição</span><textarea disabled={busy} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Objetivo e contexto da jornada." /></label>
                        </div>
                      ) : (
                        <>
                          <div className={styles.publishedTitle}><strong>{draft.title}</strong><span className={`${styles.status} ${styles[draft.status.toLowerCase()]}`}>{statusLabel(draft.status)}</span></div>
                          <p>{draft.description || "Sem descrição."}</p>
                        </>
                      )}
                      {published && <div className={styles.fields}>
                        <label className={[styles.field, styles.full, styles.copyToggle].join(" ")}>
                          <input type="checkbox" checked={draft.offlineAllowed} disabled={busy || structureDirty} onChange={(event) => void changeOfflineAccess(event.target.checked)} />
                          <span>Permitir acesso offline
                            <small>O aluno pode escolher baixar conteúdos já liberados. Recursos externos podem exigir internet.</small>
                          </span>
                        </label>
                        <label className={[styles.field, styles.full, styles.copyToggle].join(" ")}>
                          <input type="checkbox" checked={!draft.copyProtected} disabled={busy || structureDirty} onChange={(event) => void changeCopyProtection(!event.target.checked)} />
                          <span>Permitir copiar e colar conteúdo
                            <small>Materiais da Biblioteca com proteção própria continuam restritos. Não impede capturas de tela.</small>
                          </span>
                        </label>
                      </div>}
                      {published && <section className={styles.releasePanel} aria-label="Liberação gradual de capítulos">
                        <div><strong>Liberação gradual</strong><p>Escolha quantos capítulos iniciais ficarão disponíveis para a turma. Todos os conteúdos desses capítulos poderão ser estudados; os demais ficam bloqueados até sua liberação. O progresso é preservado.</p></div>
                        <div className={styles.releaseControls}>
                          <label htmlFor="journey-release-count">Modo de liberação</label>
                          <select id="journey-release-count" disabled={busy} value={releaseInput === "auto" ? "auto" : "teacher"} onChange={event => setReleaseInput(event.target.value === "auto" ? "auto" : String(draft.releasedChapterCount ?? Math.min(1, chapterCount)))}>
                            <option value="auto">Por conclusão</option>
                            <option value="teacher">Por quantidade</option>
                          </select>
                          {releaseInput !== "auto" && <label className={styles.releaseCountField} htmlFor="journey-released-amount">Liberar os primeiros
                            <input id="journey-released-amount" type="number" inputMode="numeric" min={0} max={chapterCount} step={1} value={releaseInput} disabled={busy} onChange={event => setReleaseInput(event.target.value)} />
                            <span>de {chapterCount} capítulos</span>
                          </label>}
                          <button className={styles.secondary} type="button" disabled={busy || structureDirty || releaseInput === (draft.releasedChapterCount == null ? "auto" : String(draft.releasedChapterCount))} onClick={() => void saveRelease()}>Aplicar liberação</button>
                        </div>
                      </section>}
                      <div className={styles.publishedMeta}><span>{stageGroups.length} {stageGroups.length === 1 ? "módulo" : "módulos"}</span><span>{draft.stages.length} {draft.stages.length === 1 ? "conteúdo" : "conteúdos"}</span></div>
                      {published && <div className={styles.redemptionBox}>
                        <div><span>ACESSO POR CÓDIGO</span><strong>{redemptionStatus === "loading" ? "Consultando código..." : redemptionStatus === "error" ? "Código não verificado" : redemption?.active ? redemption.code ?? "Código ativo" : "Não disponibilizado"}</strong>{redemptionStatus === "ready" && <small>{redemption?.redeemedCount ?? 0} resgate(s) · o código adiciona a Jornada ao perfil do aluno.</small>}{redemptionStatus === "error" && <p role="alert">Não foi possível verificar o acesso por código.</p>}</div>
                        <div className={styles.redemptionActions}>
                          {redemptionStatus === "error" && <button type="button" className={styles.secondary} onClick={() => { setRedemptionState(null); setRedemptionReload(value => value + 1); }}>Tentar novamente</button>}
                          {redemptionStatus === "ready" && !redemption?.active && <button type="button" className={styles.secondary} disabled={busy} onClick={async()=>{if(!draft.id)return;const journeyId=draft.id;setBusy(true);try{setRedemption(journeyId,await enableJourneyRedemption(journeyId));notify("Código da Jornada disponibilizado.");}catch(e){notify(e instanceof Error?e.message:"Não foi possível gerar o código.", "error");}finally{setBusy(false);}}}>Gerar código</button>}
                          {redemptionStatus === "ready" && redemption?.active && <><button type="button" className={styles.secondary} disabled={busy} onClick={async()=>{if(!draft.id||!window.confirm("Gerar um novo código? O anterior deixará de aceitar novos resgates."))return;const journeyId=draft.id;setBusy(true);try{setRedemption(journeyId,await regenerateJourneyRedemption(journeyId));notify("Código regenerado. Acessos existentes foram preservados.");}catch(e){notify(e instanceof Error?e.message:"Não foi possível regenerar o código.", "error");}finally{setBusy(false);}}}>Regenerar</button><button type="button" className={styles.ghost} disabled={busy} onClick={async()=>{if(!draft.id)return;const journeyId=draft.id;setBusy(true);try{await disableJourneyRedemption(journeyId);setRedemption(journeyId,redemption?{...redemption,active:false}:null);notify("Novos resgates foram desativados. Acessos existentes permanecem.");}catch(e){notify(e instanceof Error?e.message:"Não foi possível desativar o código.", "error");}finally{setBusy(false);}}}>Desativar</button></>}
                        </div>
                      </div>}
                    </div>
                  ) : (
                    <div className={styles.fields}>
                      <label className={styles.field}><span>Título</span><input disabled={busy} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="Ex.: Fundamentos de Backend" /></label>
                      <label className={`${styles.field} ${styles.full}`}><span>Descrição</span><textarea disabled={busy} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Objetivo e contexto da jornada." /></label>
                      <label className={[styles.field, styles.full, styles.copyToggle].join(" ")}>
                        <input type="checkbox" disabled={busy} checked={draft.offlineAllowed} onChange={(event) => setDraft({ ...draft, offlineAllowed: event.target.checked })} />
                        <span>Permitir acesso offline
                          <small>O aluno pode baixar materiais liberados por escolha própria. Nenhum download automático.</small>
                        </span>
                      </label>
                      <label className={[styles.field, styles.full, styles.copyToggle].join(" ")}>
                        <input type="checkbox" disabled={busy} checked={!draft.copyProtected} onChange={(event) => setDraft({ ...draft, copyProtected: !event.target.checked })} />
                        <span>Permitir copiar e colar conteúdo
                          <small>Materiais da Biblioteca com proteção própria permanecem restritos. Não impede extração técnica.</small>
                        </span>
                      </label>
                    </div>
                  )}

                  <div className={styles.builderSection}>
                    <div className={styles.builderHeader}>
                      <div>
                        <h4>Estrutura da jornada</h4>
                        <span>Organize o material em módulos e conteúdos, na mesma ordem em que o aluno estudará.</span>
                      </div>
                      {!structuralLocked && (
                        <div className={styles.builderActions}>
                          <button className={styles.secondary} type="button" disabled={busy} onClick={()=>void openLibrary()}>Biblioteca</button><button className={styles.secondary} type="button" disabled={busy} onClick={addModule}>+ Adicionar módulo</button>
                        </div>
                      )}
                    </div>

                    <div className={styles.moduleList}>
                      {stageGroups.map((group, groupIndex) => (
                        <section className={styles.moduleCard} key={group.key}>
                          <header className={styles.moduleHeader}>
                            <div className={styles.moduleNumber}>{String(groupIndex + 1).padStart(2, "0")}</div>
                            <div className={styles.moduleIdentity}>
                              <span>MÓDULO</span>
                              {structuralLocked ? (
                                <h4>{group.title}</h4>
                              ) : (
                                <input
                                  disabled={busy}
                                  value={group.title}
                                  aria-label={`Título do módulo ${groupIndex + 1}`}
                                  onChange={(event) => renameModule(group.key, event.target.value)}
                                />
                              )}
                            </div>
                            <div className={styles.moduleMeta}>
                              <span>{group.entries.length} {group.entries.length === 1 ? "conteúdo" : "conteúdos"}</span>
                              {!structuralLocked && (
                                <div className={styles.moduleControls}>
                                  <button type="button" title="Mover módulo para cima" disabled={busy || groupIndex === 0} onClick={() => moveModule(groupIndex, -1)}>↑</button>
                                  <button type="button" title="Mover módulo para baixo" disabled={busy || groupIndex === stageGroups.length - 1} onClick={() => moveModule(groupIndex, 1)}>↓</button>
                                  <button type="button" disabled={busy} onClick={() => void openLibrary(group.key)}>Biblioteca</button><button type="button" disabled={busy} onClick={() => insertContent(group.key)}>+ Adicionar conteúdo</button>
                                </div>
                              )}
                            </div>
                          </header>

                          <div className={styles.moduleItems}>
                            {group.entries.map(({ stage, index }, entryIndex) => (
                              structuralLocked ? (
                                <article className={styles.builderItemReadOnly} key={stage.id ?? `new-${index}`}>
                                  <div className={styles.contentHandle} aria-hidden="true">{String(entryIndex + 1).padStart(2, "0")}</div>
                                  <div className={styles.itemMain}>
                                    <strong>{stage.title}</strong>
                                    {stage.description && <p>{stage.description}</p>}
                                  </div>
                                </article>
                              ) : (
                                <article className={styles.builderItem} key={stage.id ?? `new-${index}`}>
                                  <div className={styles.contentHandle} aria-hidden="true">{String(entryIndex + 1).padStart(2, "0")}</div>
                                  <div className={styles.itemMain}>
                                    <input
                                      className={styles.itemTitleInput}
                                      disabled={busy}
                                      value={stage.title}
                                      aria-label={`Título do conteúdo ${index + 1}`}
                                      onChange={(event) => patchStage(index, { title: event.target.value })}
                                      placeholder="Título do conteúdo"
                                    />
                                    <input
                                      className={styles.itemDescriptionInput}
                                      disabled={busy}
                                      value={stage.description ?? ""}
                                      aria-label={`Descrição do conteúdo ${index + 1}`}
                                      onChange={(event) => patchStage(index, { description: event.target.value })}
                                      placeholder="Descrição opcional"
                                    />
                                  </div>
                                  <div className={styles.itemActions} aria-label={`Organizar conteúdo ${index + 1}`}>
                                    {interactiveEnabled && draft.status === "DRAFT" && stage.id && selected?.stages.some(row => row.id === stage.id) && (
                                      <button type="button" className={styles.editText} disabled={busy} onClick={() => {
                                        if (!selected || JSON.stringify(toDraft(selected)) !== JSON.stringify(draft)) { notify("Salve as alterações da Jornada antes de compor."); return; }
                                        setCompositionStage({ id: stage.id!, title: stage.title });
                                      }}>Simuladores</button>
                                    )}
                                    {stage.id && stage.learningResourceId && (
                                      <button type="button" className={styles.editText} disabled={busy} onClick={() => void openTextEditor(stage.id!)}>Editar texto</button>
                                    )}
                                    <button type="button" title="Mover para cima" disabled={busy || entryIndex === 0} onClick={() => moveStageTo(index, group.entries[entryIndex - 1]?.index ?? index)}>↑</button>
                                    <button type="button" title="Mover para baixo" disabled={busy || entryIndex === group.entries.length - 1} onClick={() => moveStageTo(index, group.entries[entryIndex + 1]?.index ?? index)}>↓</button>
                                    <button type="button" title="Remover conteúdo" disabled={busy} onClick={() => removeStage(index)}>×</button>
                                  </div>
                                </article>
                              )
                            ))}
                          </div>
                        </section>
                      ))}

                      {draft.stages.length === 0 && (
                        <div className={styles.builderEmpty}>
                          <strong>Sua jornada ainda está vazia.</strong>
                          <span>Comece criando o primeiro módulo da jornada.</span>
                          {!structuralLocked && <button className={styles.primary} type="button" disabled={busy} onClick={addModule}>Criar primeiro módulo</button>}
                        </div>
                      )}
                    </div>
                  </div>
            </>
          )}
        </section>
      </div>
      {libraryOpen && (
        <div className={styles.libraryBackdrop}>
          <section ref={libraryDialogRef} tabIndex={-1} className={styles.libraryPicker} role="dialog" aria-modal="true" aria-labelledby="library-picker-title">
            <header><div><span>BIBLIOTECA</span><h3 id="library-picker-title">Adicionar material</h3><p>Escolha um material reutilizável. A Jornada receberá um snapshot ao ser salva.</p></div><DialogCloseButton ref={libraryCloseRef} label="Fechar biblioteca" onClick={closeLibrary} /></header>
            <input type="search" disabled={libraryStatus !== "ready"} className={styles.librarySearch} value={libraryQuery} onChange={(event)=>setLibraryQuery(event.target.value)} placeholder="Buscar materiais..." aria-label="Buscar materiais na Biblioteca"/>
            <div className={styles.libraryResults}>
              {libraryStatus === "loading" ? <p role="status" className={styles.libraryEmpty}>Carregando materiais...</p>
                : libraryStatus === "error" ? <div className={styles.libraryEmpty} role="alert"><p>Não foi possível carregar a Biblioteca.</p><button type="button" className={styles.secondary} onClick={() => { libraryCloseRef.current?.focus(); void openLibrary(libraryTargetModule); }}>Tentar novamente</button></div>
                : libraryResources.length === 0 ? <p className={styles.libraryEmpty}>Sua Biblioteca ainda está vazia.</p>
                : visibleLibraryResources.length === 0
                  ? <div className={styles.libraryEmpty}><p>Nenhum material corresponde à busca.</p><button type="button" className={styles.secondary} onClick={() => setLibraryQuery("")}>Limpar busca</button></div>
                  : visibleLibraryResources.map(resource => (
                    <button type="button" key={resource.id} onClick={() => addFromLibrary(resource)}>
                      <span><strong>{resource.title}</strong><small>{resource.summary || "Sem descrição."}</small></span><em>Revisão {resource.revision}</em>
                    </button>
                  ))}
            </div>
          </section>
        </div>
      )}
      {markdownEditor && (
        <div className={styles.libraryBackdrop}>
          <section ref={markdownDialogRef} tabIndex={-1} className={`${styles.libraryPicker} ${styles.markdownEditor}`} role="dialog" aria-modal="true" aria-labelledby="journey-markdown-title">
            <header><div><span>JORNADA · MARKDOWN</span><h3 id="journey-markdown-title">Sobrescrever jornada</h3><p>Substitua a estrutura completa utilizando Markdown. Para editar um módulo ou conteúdo isoladamente, use o editor da jornada.</p></div><DialogCloseButton ref={markdownCloseRef} label="Fechar Markdown" onClick={closeMarkdown} /></header>
            <p className={styles.markdownModeHint}>A substituição mantém o ID, a turma e a publicação da jornada, mas reinicia o progresso dos alunos. O histórico anterior será armazenado em uma cópia de segurança.</p>
            <textarea className={styles.markdownEditorBody} aria-label="Markdown completo" spellCheck={false} disabled={busy} value={markdownEditor.body} onChange={event => { setRebuildPreview(null); setOverwriteConfirmation(""); setMarkdownEditor(current => current ? { ...current, body: event.target.value } : current); }} />
            {rebuildPreview && (
              <div className={styles.markdownRebuildPreview} aria-label="Prévia da substituição completa">
                <h4>Prévia da substituição completa</h4>
                <div className={styles.markdownCompare}>
                  <div><span>Jornada atual</span><strong>{rebuildPreview.preview.previousModules} módulos</strong><strong>{rebuildPreview.preview.previousContents} conteúdos</strong></div>
                  <div><span>Mesma jornada, novo material</span><strong>{rebuildPreview.preview.newModules} módulos</strong><strong>{rebuildPreview.preview.newContents} conteúdos</strong></div>
                </div>
                <p className={styles.markdownOverwriteWarning} role="alert">
                  Esta operação substitui todos os módulos e conteúdos antigos e reinicia o progresso da jornada para todos os alunos.
                  O ID, a turma e o estado de publicação permanecem. Os vínculos das atividades antigas não são transferidos.
                </p>
                <p>Registros de progresso que deixarão a trilha ativa: <strong>{rebuildPreview.preview.enrollmentProgressToReset + rebuildPreview.preview.redeemedProgressToReset}</strong> ({rebuildPreview.preview.enrollmentProgressToReset} matrículas e {rebuildPreview.preview.redeemedProgressToReset} acessos por código).</p>
                {rebuildPreview.preview.linkedActivitiesToDetach > 0 &&
                  <p className={styles.markdownOverwriteWarning}>{rebuildPreview.preview.linkedActivitiesToDetach} associações a atividades serão retiradas da jornada. As atividades originais não serão excluídas.</p>}
                <p>Uma cópia interna da jornada anterior, com textos e progresso, será salva no banco de dados antes da substituição. Essa cópia não é restaurável pela interface. Conquistas já concedidas permanecem registradas.</p>
                <details><summary>Conferir módulos e conteúdos da nova versão</summary>
                  <ol className={styles.markdownModuleList}>{rebuildPreview.preview.draft.sections.map((section, index) =>
                    <li key={index}><strong>{section.title}</strong> · {section.items.length} conteúdos
                      <ol>{section.items.map((item, itemIndex) => <li key={itemIndex}>{item.title}</li>)}</ol>
                    </li>
                  )}</ol>
                </details>
                <label className={styles.markdownOverwriteConfirm} htmlFor="journey-overwrite-confirmation">
                  <span>Para autorizar a substituição, digite exatamente o nome da jornada:</span>
                  <strong>{rebuildPreview.preview.confirmationTitle}</strong>
                  <input id="journey-overwrite-confirmation" type="text" autoComplete="off" spellCheck={false}
                    value={overwriteConfirmation} onChange={(event) => setOverwriteConfirmation(event.target.value)}
                    placeholder="Digite o título completo da jornada" aria-describedby="journey-overwrite-note" />
                </label>
                <p id="journey-overwrite-note">A substituição somente será habilitada quando o texto digitado corresponder exatamente ao título. Não altera outras jornadas da turma.</p>
              </div>
            )}
            <div className={styles.textEditorActions}>
              <button className={styles.secondary} type="button" onClick={() => navigator.clipboard.writeText(markdownEditor.original).then(() => notify("Versão original copiada para backup.")).catch(() => notify("Não foi possível copiar o original.", "error"))}>Copiar versão original</button>
              <button className={styles.secondary} type="button" onClick={() => navigator.clipboard.writeText(markdownEditor.body).then(() => notify("Markdown copiado.")).catch(() => notify("Não foi possível copiar.", "error"))}>Copiar Markdown</button>
              <button className={styles.secondary} type="button" onClick={closeMarkdown}>Cancelar</button>
              {rebuildPreview ? (
                <button className={styles.markdownOverwriteButton} type="button" disabled={busy || rebuildPreview.source !== markdownEditor.body || overwriteConfirmation !== rebuildPreview.preview.confirmationTitle} onClick={() => void overwriteExistingJourney()}>{busy ? "Substituindo..." : "Sobrescrever jornada original"}</button>
              ) : (
                <button className={styles.primary} type="button" disabled={busy || !markdownEditor.body.trim()} onClick={() => void previewReconstruction()}>{busy ? "Analisando..." : "Pré-visualizar substituição"}</button>
              )}
            </div>
          </section>
        </div>
      )}
      {compositionStage && draft?.id && interactiveEnabled && <JourneyCompositionDialog key={draft.id + ":" + compositionStage.id}
        journeyId={draft.id} stageId={compositionStage.id} title={compositionStage.title} onClose={() => setCompositionStage(null)}
        onSaved={async () => { const saved = await fetchJourney(draft.id!); setJourneys(rows => rows.map(row => row.id === saved.id ? saved : row)); setDraft(toDraft(saved)); }}/>}
      {textEditor && (
        <div className={styles.libraryBackdrop}>
          <section ref={textDialogRef} tabIndex={-1} className={`${styles.libraryPicker} ${styles.textEditor}`} role="dialog" aria-modal="true" aria-labelledby="stage-text-title">
            <header><div><span>CONTEÚDO DA ETAPA</span><h3 id="stage-text-title">{textEditor.content.title}</h3><p>{textEditor.content.readOnly ? "Conteúdo protegido. Para etapas com simuladores em rascunho, use o editor de composição." : "As alterações afetam apenas esta etapa. O original da Biblioteca e o progresso dos alunos são preservados."}</p></div><DialogCloseButton ref={textCloseRef} label="Fechar editor de texto" onClick={closeText} /></header>
            <textarea className={styles.textEditorBody} value={textEditor.body} disabled={busy} readOnly={textEditor.content.readOnly} aria-label="Texto do conteúdo" onChange={(event) => setTextEditor((current) => current ? { ...current, body: event.target.value } : current)} />
            <div className={styles.textEditorActions}>
              <button className={styles.secondary} type="button" onClick={closeText}>Cancelar</button>
              {!textEditor.content.readOnly && <button className={styles.primary} type="button" disabled={busy || !textEditor.body.trim()} onClick={() => void saveText()}>{busy ? "Salvando..." : "Salvar texto"}</button>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
