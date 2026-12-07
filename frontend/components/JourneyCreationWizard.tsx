"use client";

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  fetchContentIngestionCapabilities,
  previewContentFile,
  previewContentIngestion,
  type ContentDraft,
  type ContentIngestionCapabilities,
  type ContentIngestionSource,
  type ImportOrganization,
} from "@/lib/content-ingestion-api";
import { fetchLibraryIngestionCapabilities, materializeLibraryImport, previewLibraryImport } from "@/lib/library-ingestion-api";
import { mediaImportSummary } from "@/lib/library-journey";
import { isNotionUrl } from "@/lib/notion-url";
import { fetchNotionReadiness, fetchNotionPages, startNotionOAuth, type NotionPageSummary } from "@/lib/microsoft-integration-api";
import styles from "./JourneyCreationWizard.module.css";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { detectJourneyImportSource, type PastedMaterialKind } from "@/lib/journey-import-source";
import DraftReviewWorkspace from "./DraftReviewWorkspace";
import LibraryJourneyBuilder from "./LibraryJourneyBuilder";
import type { Notify } from "@/components/ui";

type Props = {
  classroomId: string;
  classroomName: string;
  onClose: () => void;
  onBlank: () => void;
  onUseDraft: (draft: ContentDraft) => Promise<void> | void;
  notify: Notify;
  initialMode?: "choose" | "template" | "ai";
  initialTitle?: string;
};

type Mode = "choose" | "ai" | "template" | "import" | "library" | "preview";


const TEMPLATE_OPTIONS = [
  { key: "SEQUENCE", title: "Sequência de estudo", text: "Contexto, desenvolvimento e síntese." },
  { key: "PROJECT", title: "Estudo por projeto", text: "Contexto, construção e síntese do projeto." },
  { key: "EXAM_PREP", title: "Preparação para avaliação", text: "Conhecimentos prévios, revisão e síntese." },
  { key: "CHALLENGE", title: "Estudo por desafios", text: "Contexto, análise e estratégias de resolução." },
] as const;

// rc.8: creation is a screen of its own inside the Journeys tab, not a modal.
// It has a history entry, so the browser "back" returns to the Journey list,
// and Esc or a click outside can no longer discard what the teacher prepared.
export default function JourneyCreationWizard({
  classroomId,
  classroomName,
  onClose,
  onBlank,
  onUseDraft,
  notify,
  initialMode = "choose",
  initialTitle = "",
}: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [organization, setOrganization] = useState<ImportOrganization>("AUTO");
  const [pastedKind, setPastedKind] = useState<PastedMaterialKind>("AUTO");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewOrigin, setPreviewOrigin] = useState<Mode>("import");
  const [capabilities, setCapabilities] = useState<ContentIngestionCapabilities | null>(null);
  const [title, setTitle] = useState(initialTitle);
  const [brief, setBrief] = useState("");
  const [textContent, setTextContent] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [notionConnected, setNotionConnected] = useState(false);
  const [notionOAuthReady, setNotionOAuthReady] = useState<boolean | null>(null);
  const [notionPages, setNotionPages] = useState<NotionPageSummary[]>([]);
  const [notionQuery, setNotionQuery] = useState("");
  const [notionSnapshot, setNotionSnapshot] = useState("");
  const [notionSnapshotUrl, setNotionSnapshotUrl] = useState("");
  const [notionLoading, setNotionLoading] = useState(false);
  const [notionError, setNotionError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ContentDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const notionPagesRequested = useRef(false);

  const pasteSource = detectJourneyImportSource(textContent, pastedKind);
  const isLink = pasteSource === "URL" || pasteSource === "NOTION";
  const hasWork = Boolean(draft || selectedFile || title.trim() || brief.trim() || textContent.trim() || sourceLabel.trim() || notionSnapshot.trim() || notionSnapshotUrl.trim());

  useEffect(() => {
    void fetchContentIngestionCapabilities().then(setCapabilities).catch(() => setCapabilities(null));
    void fetchNotionReadiness().then((ready) => setNotionOAuthReady(ready.delegatedOAuthConfigured)).catch(() => setNotionOAuthReady(null));
    void fetchLibraryIngestionCapabilities().then((state) => {
      const connected = state.notionConfigured;
      setNotionConnected(connected);
    }).catch(() => setNotionConnected(false));
  }, []);

  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, [mode]);

  // A reload or closed tab would lose the prepared material; the browser asks first.
  useEffect(() => {
    if (!hasWork) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasWork]);

  function leave() {
    if (busy) return;
    if (hasWork && !window.confirm("Sair da criação? O que você preparou para esta jornada será descartado.")) return;
    onClose();
  }

  function canPrepare() {
    if (busy) return false;
    if (draft && !window.confirm("Preparar outro material? A estrutura revisada será substituída somente se a nova análise funcionar.")) return false;
    if (organization === "AI_ASSISTED" && !capabilities?.aiConfigured) {
      notify("A assistência por IA não está disponível. Selecione outra forma de organização.", "error");
      return false;
    }
    return true;
  }
  function loadNotionPages(query = "") {
    setNotionLoading(true);
    setNotionError(null);
    void fetchNotionPages(query).then(setNotionPages).catch((error) => {
      setNotionPages([]);
      setNotionError(error instanceof Error ? error.message : "Falha ao consultar páginas do Notion.");
    }).finally(() => setNotionLoading(false));
  }
  function backToStart() {
    if (initialMode !== "choose") leave();
    else setMode("choose");
  }
  function review(result: ContentDraft) {
    setPreviewOrigin(mode);
    setDraft(result);
    setMode("preview");
  }

  async function preview(input: {
    source: ContentIngestionSource;
    templateKey?: string;
    content?: string;
    sourceUrl?: string;
    sourceLabel?: string;
  }) {
    if (!canPrepare()) return;
    setBusy(true);
    try {
      const result = await previewContentIngestion({
        classroomId,
        source: input.source,
        title: title.trim() || undefined,
        templateKey: input.templateKey,
        content: input.content,
        sourceUrl: input.sourceUrl,
        sourceLabel: input.sourceLabel,
        importOrganization: ["AI", "TEMPLATE", "URL"].includes(input.source) ? undefined : organization,
      });
      review(result);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível preparar a jornada.", "error");
    } finally {
      setBusy(false);
    }
  }
  /**
   * v0.13.1 I7: the Journey import reuses the Library's safe Notion ingestion (allowlisted,
   * SSRF-guarded media internalization). The teacher opts in explicitly because the page is
   * saved as a Library material; the Journey is then prepared from it like "Da Biblioteca".
   */
  async function importNotionWithMedia(page: NotionPageSummary) {
    if (!canPrepare()) return;
    if (!window.confirm(`Importar “${page.title}” com imagens? A página será salva na Biblioteca e a Jornada usará esse material.`)) return;
    setBusy(true);
    try {
      const imported = await previewLibraryImport({ source: "NOTION", sourceUrl: page.url, sourceLabel: page.title });
      if (imported.format === "LINK") throw new Error("Não foi possível ler a página autorizada do Notion. Conecte o workspace ou cole o conteúdo exportado.");
      const material = await materializeLibraryImport(imported);
      const result = await previewContentIngestion({
        classroomId, source: "LIBRARY", libraryResourceId: material.id, organization: organization === "WHOLE" || organization === "CUSTOM" ? "WHOLE" : "STRUCTURED",
        title: title.trim() || undefined,
      });
      review(result);
      notify(`Página salva na Biblioteca. ${mediaImportSummary(imported.media)}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível importar a página com imagens.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function analyzeFile(file: File) {
    if (!canPrepare()) return;
    setSelectedFile(file);
    setBusy(true);
    try {
      const result = await previewContentFile(classroomId, file, title, organization);
      review(result);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível analisar o arquivo.", "error");
    } finally {
      setBusy(false);
      setDragOver(false);
    }
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await analyzeFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void analyzeFile(file);
  }

  function chooseBlank() {
    if (busy || (hasWork && !window.confirm("Começar em branco? O material preparado neste assistente será descartado."))) return;
    onBlank();
    onClose();
  }

  /** Synchronous in-flight guard: materialization is not idempotent (ADR-0084). */
  const submitting = useRef(false);
  async function applyDraft() {
    if (!draft || busy || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await onUseDraft(draft);
      onClose();
    } catch {
      // The parent already surfaced the domain/API error.
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={styles.screen} aria-labelledby="journey-creation-title">
        <header className={`${styles.screenHeader} classroom-creation-header`}>
          {mode !== "library" && <button type="button" className={styles.backLink} disabled={busy} onClick={mode === "choose" ? leave : mode === "preview" ? () => setMode(previewOrigin) : backToStart}><InterfaceSymbol icon="back" size={18} />{mode === "choose" ? "Jornadas" : "Voltar"}</button>}
          <span className={styles.eyebrow}>NOVA JORNADA</span>
          <h2 id="journey-creation-title" ref={headingRef} tabIndex={-1}>{mode === "choose" ? "Como você quer começar?" : mode === "preview" ? "Revise a estrutura sugerida" : mode === "import" ? "Importar material" : mode === "library" ? "Da Biblioteca" : mode === "template" ? "Usar um modelo" : "Criar com IA"}</h2>
          <p>{mode === "choose" ? "Aproveite um material existente ou crie sua jornada." : mode === "import" ? "Selecione um arquivo ou cole seu material. Você poderá revisar a estrutura antes de salvar." : mode === "preview" ? "Confira e ajuste o conteúdo antes de criar o rascunho." : mode === "library" ? "Selecione um material da sua Biblioteca." : mode === "template" ? "Escolha uma estrutura pedagógica para adaptar." : "Descreva o que deseja ensinar."}</p>
        </header>
        {mode !== "preview" && draft && <div className={styles.resumeReview}><span>Você tem uma estrutura em revisão.</span><button type="button" className={styles.secondary} disabled={busy} onClick={() => setMode("preview")}>Retomar revisão</button></div>}
        {mode === "choose" && (
          <div className={styles.choiceGrid} data-testid="journey-start-options">
            <button type="button" className={styles.choice} onClick={() => setMode("import")}>
              <span className={styles.choiceIcon}><InterfaceSymbol icon="upload" size={24} /></span>
              <span className={styles.choiceCopy}><strong>Importar material</strong><small>Arquivo, texto ou link.</small></span>
            </button>
            <button type="button" className={styles.choice} onClick={() => setMode("library")}>
              <span className={styles.choiceIcon}><InterfaceSymbol icon="study" size={24} /></span>
              <span className={styles.choiceCopy}><strong>Da Biblioteca</strong><small>Reutilize seus materiais.</small></span>
            </button>
            <button type="button" className={styles.choice} onClick={chooseBlank}>
              <span className={styles.choiceIcon}><InterfaceSymbol icon="add" size={24} /></span>
              <span className={styles.choiceCopy}><strong>Criar jornada</strong><small>Comece em branco, com modelos ou IA quando disponível.</small></span>
            </button>
          </div>
        )}

        {mode === "ai" && (
          <div className={styles.formPanel}>
            <label><span>Título opcional</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Introdução a Banco de Dados" /></label>
            <label><span>Descreva o que precisa ensinar</span><textarea value={brief} onChange={(event) => setBrief(event.target.value)} placeholder="Ex.: Turma iniciante, 20 horas, foco em modelagem e SQL, com prática a cada módulo e projeto final." /></label>
            {!capabilities?.aiConfigured && <div className={styles.notice}>A criação com IA não está disponível neste ambiente. Você pode criar manualmente ou usar um modelo.</div>}
            <div className={styles.footer}><button className={styles.primary} disabled={busy || !brief.trim() || !capabilities?.aiConfigured} onClick={() => void preview({ source: "AI", content: brief })}>{busy ? "Gerando..." : "Gerar rascunho"}</button></div>
          </div>
        )}
        {mode === "template" && (
          <div className={styles.formPanel}>
            <label><span>Título opcional</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Você pode definir o título depois" /></label>
            <div className={styles.templateGrid}>
              {TEMPLATE_OPTIONS.map((template) => (
                <button key={template.key} className={styles.template} type="button" disabled={busy} onClick={() => void preview({ source: "TEMPLATE", templateKey: template.key })}>
                  <strong>{template.title}</strong>
                  <small>{template.text}</small>
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === "import" && (
          <div className={styles.formPanel}>
            <div
              className={`${styles.dropZone} ${dragOver ? styles.dropZoneActive : ""}`}
              onDragEnter={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragLeave={(event) => { if (event.currentTarget === event.target) setDragOver(false); }}
              onDrop={handleDrop}
            >
              <InterfaceSymbol icon="upload" size={28} />
              <strong>{busy ? "Preparando material..." : dragOver ? "Solte o arquivo aqui" : "Importar arquivo"}</strong>
              <p>PDF, Word, PowerPoint, Markdown e TXT · até 20 MB</p>
              <label className={styles.fileButton}>Escolher arquivo<input type="file" disabled={busy} accept=".pdf,.doc,.docx,.ppt,.pptx,.md,.markdown,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/markdown" onChange={(event) => void handleFile(event)} /></label>
              {selectedFile && <div className={styles.selectedFile}><small>{selectedFile.name}</small><button type="button" className={styles.secondary} disabled={busy} onClick={() => void analyzeFile(selectedFile)}>Analisar novamente</button></div>}
            </div>
            <div className={styles.importDivider}><span>ou</span></div>
            <label><span>Cole seu material</span><textarea className={styles.pasteText} value={textContent} disabled={busy} onChange={(event) => setTextContent(event.target.value)} placeholder="Cole texto, Markdown ou um link https://..." /></label>
            {textContent.trim() && <p role="status" className={styles.detectedSource}>{pasteSource === "NOTION" ? "Página do Notion reconhecida." : pasteSource === "URL" ? "Link reconhecido. Será tratado como recurso externo." : pasteSource === "MARKDOWN" ? "Markdown reconhecido. Os títulos orientam a divisão automática." : "Texto reconhecido."}{pasteSource === "NOTION" && !notionConnected ? " A importação depende de acesso autorizado à página." : ""}</p>}
            <button type="button" className={styles.primary} disabled={busy || !textContent.trim() || (pastedKind === "URL" && !isLink)} onClick={() => void preview(isLink ? { source: pasteSource, sourceUrl: textContent.trim(), sourceLabel: sourceLabel.trim() || undefined } : { source: pasteSource, content: textContent, sourceLabel: pasteSource === "MARKDOWN" ? "Markdown colado" : "Texto colado" })}>{busy ? "Preparando..." : "Continuar"}</button>
            <details className={styles.advancedImport}>
              <summary><InterfaceSymbol icon="settings" size={18} /> Opções de importação</summary>
              <label><span>Organização do material</span>
                <select value={organization} disabled={busy} onChange={(event) => setOrganization(event.target.value as ImportOrganization)}>
                  <option value="AUTO">Automática (sugerir estrutura)</option>
                  <option value="WHOLE">Integral (uma etapa)</option>
                  <option value="CUSTOM">Personalizada (dividir na revisão)</option>
                  {capabilities?.aiConfigured && <option value="AI_ASSISTED">Assistida por IA (pode reorganizar ou resumir)</option>}
                </select>
                <small>Por padrão, a estrutura é sugerida sem IA. Revise e ajuste antes de salvar.</small>
              </label>
              <label><span>Formato do conteúdo colado</span><select value={pastedKind} disabled={busy} onChange={(event) => setPastedKind(event.target.value as PastedMaterialKind)}><option value="AUTO">Detectar automaticamente</option><option value="TEXT">Texto</option><option value="MARKDOWN">Markdown</option><option value="URL">Link</option></select></label>
              <label><span>Identificação opcional do link</span><input value={sourceLabel} disabled={busy} onChange={(event) => setSourceLabel(event.target.value)} placeholder="Ex.: Material de referência" /></label>
            </details>
            {organization === "AI_ASSISTED" && <div className={styles.notice} role="status">A análise de documentos com IA enviará o conteúdo ao provedor configurado. Compare a sugestão com o original.</div>}
            <details className={styles.advancedImport} onToggle={(event) => {
              if (event.currentTarget.open && notionConnected && !notionPagesRequested.current) {
                notionPagesRequested.current = true;
                loadNotionPages();
              }
            }}>
              <summary><InterfaceSymbol icon="integrations" size={18} /> Importar do Notion</summary>
              <div className={styles.notionPanel}>
                {notionConnected ? <>
                  <div className={styles.structureHint}><strong>Workspace conectado</strong><span>Escolha uma página autorizada. A página é importada como um snapshot que preserva a hierarquia para revisão.</span><small>Alterações posteriores no Notion não modificam a jornada automaticamente.</small></div>
                  <label><span>Buscar página</span><input value={notionQuery} onChange={(event)=>setNotionQuery(event.target.value)} placeholder="Python, Django, Banco de Dados..." /></label>
                  <button type="button" className={styles.secondary} disabled={notionLoading || busy} onClick={() => loadNotionPages(notionQuery)}>{notionLoading?"Buscando...":"Buscar"}</button>
                  <div className={styles.notionPages}>{notionPages.map((page)=><div key={page.id} className={styles.notionPageRow}><button type="button" className={styles.notionPage} disabled={busy} onClick={()=>void preview({source:"NOTION",sourceUrl:page.url,sourceLabel:page.title})}><strong>{page.title}</strong><small>Importar só o texto</small></button><button type="button" className={styles.secondary} disabled={busy || organization === "AI_ASSISTED"} onClick={()=>void importNotionWithMedia(page)}>Com imagens (salvar na Biblioteca)</button></div>)}{!notionLoading && !notionError && notionPages.length===0 && <small className={styles.emptyPages}>Nenhuma página autorizada encontrada.</small>}</div>
                  {notionError && <p role="alert" className={styles.notice}>{notionError}</p>}
                  <div className={styles.sourceHint}>Você também pode colar diretamente o link de uma página autorizada no campo de material.</div>
                </> : <div className={styles.notionConnect}><strong>Conecte seu Notion para importar páginas</strong><p>Autorize a Ramuvi a acessar somente as páginas que você escolher. Nenhum token precisa ser copiado manualmente.</p><button type="button" disabled={busy || notionOAuthReady !== true} className={styles.primary} onClick={()=>{if (hasWork && !window.confirm("Conectar ao Notion sairá desta tela. Descartar o material ainda não salvo?")) return; void startNotionOAuth().then(({authorizationUrl})=>window.location.assign(authorizationUrl)).catch((e)=>notify(e instanceof Error?e.message:"Falha ao iniciar conexão com Notion.", "error"));}}>Conectar Notion</button>{notionOAuthReady !== true && <small>Conexão OAuth indisponível. Configure a integração no servidor ou importe o Markdown exportado.</small>}</div>}
                <details>
                  <summary>Importar Markdown exportado do Notion</summary>
                  <label><span>URL da página</span><input type="url" value={notionSnapshotUrl} onChange={(event) => setNotionSnapshotUrl(event.target.value)} /></label>
                  <label><span>Conteúdo exportado</span><textarea className={styles.largeText} value={notionSnapshot} onChange={(event) => setNotionSnapshot(event.target.value)} /></label>
                  <button type="button" className={styles.secondary} disabled={busy || !isNotionUrl(notionSnapshotUrl) || !notionSnapshot.trim()} onClick={() => void preview({ source: "NOTION", sourceUrl: notionSnapshotUrl, content: notionSnapshot, sourceLabel: "Notion" })}>Analisar conteúdo exportado</button>
                </details>
              </div>
            </details>
          </div>
        )}
        {mode === "library" && (
          <LibraryJourneyBuilder
            classrooms={[{ id: classroomId, name: classroomName }]}
            classroomId={classroomId}
            notify={notify}
            compactEntry
            onCancel={() => setMode("choose")}
            onUseDraft={async (_, libraryDraft) => {
              await onUseDraft(libraryDraft);
              onClose();
            }}
          />
        )}
        {mode === "preview" && draft && (
          <DraftReviewWorkspace
            draft={draft}
            busy={busy}
            onChange={setDraft}
            onBack={() => setMode(previewOrigin)}
            onUse={() => void applyDraft()}
          />
        )}
    </section>
  );
}
