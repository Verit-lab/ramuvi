"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnchoredMarkdown } from "@/components/LibraryContentViews";
import { teacherAssets } from "@/lib/content-media";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { fetchLiveStageState } from "@/lib/live-stage-api";
import { flattenMaterialOutline } from "@/lib/material-section-sync";
import {
  getMaterialPresentation, publishMaterial, withdrawMaterial, navigateMaterialSection, materialRequestId,
  type MaterialPublication,
} from "@/lib/material-presentation-api";
import {
  fetchContentLibrary, fetchLibraryResource, type LearningResource,
} from "@/lib/learning-resource-api";
import {
  fetchArenaContextMaterial, linkArenaContextMaterial, unlinkArenaContextMaterial,
  type ArenaContextMaterial,
} from "@/lib/arena-context-material-api";
import { grantLessonMaterial, listLessonMaterialGrants, revokeLessonMaterial,
  type LessonMaterialGrant } from "@/lib/live-lesson-material-api";
import styles from "./ArenaContextualMaterial.module.css";
import { DialogCloseButton } from "@/components/ui";
import { ArenaGlyph } from "@/components/arena/live/ArenaLiveChrome";
import type { Notify } from "@/components/ui";

type Props = { sessionId: string; notify: Notify };

/** Teacher-only placement. Does not publish material to student/projector or advance steps. */
export default function ArenaContextualMaterial(props: Props) {
  return <ContextualMaterial key={props.sessionId} {...props} />;
}
function ContextualMaterial({ sessionId, notify }: Props) {
  const [grants, setGrants] = useState<LessonMaterialGrant[]>([]);
  const [placement, setPlacement] = useState<ArenaContextMaterial | null>(null);
  const [presentation, setPresentation] = useState<MaterialPublication | null>(null);
  const [sectionAnchor, setSectionAnchor] = useState<string | null>(null);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [loadedResource, setSelected] = useState<LearningResource | null>(null);
  const selected = placement?.available && loadedResource?.id === placement.resourceId ? loadedResource : null;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const headingId = useId();
  useBodyScrollLock(open);

  useEffect(() => {
    let active = true;
    void fetchArenaContextMaterial(sessionId)
      .then((value) => { if (active) setPlacement(value); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Falha ao buscar material."); });
    void getMaterialPresentation(sessionId)
      .then((value) => { if (active) setPresentation(value); })
      .catch(() => { if (active) setPresentation(null); });
    return () => { active = false; };
  }, [sessionId]);

  useEffect(() => {
    let active = true;
    const onMaterialUpdated = (event: Event) => {
      if ((event as CustomEvent<{ sessionId: string }>).detail?.sessionId !== sessionId) return;
      void fetchArenaContextMaterial(sessionId)
        .then(value => { if (active) setPlacement(value); })
        .catch(() => { if (active) setError("Não foi possível atualizar o vínculo do material."); });
    };
    window.addEventListener("arena-context-material-updated", onMaterialUpdated);
    return () => { active = false; window.removeEventListener("arena-context-material-updated", onMaterialUpdated); };
  }, [sessionId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void listLessonMaterialGrants(sessionId).then((value) => { if (active) setGrants(value); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Falha ao consultar materiais liberados."); });
    const refresh = () => {
      void Promise.all([getMaterialPresentation(sessionId), fetchLiveStageState(sessionId)])
        .then(([current, state]) => {
          if (!active) return;
          setPresentation(current);
          setSectionAnchor(state.primary.type === "MATERIAL"
            && state.primary.sourceId === current?.id ? state.primary.sectionAnchor ?? null : null);
        })
        .catch(() => { if (active) setError("Não foi possível verificar a apresentação atual."); });
    };
    refresh();
    const interval = window.setInterval(refresh, 6000);
    return () => { active = false; window.clearInterval(interval); };
  }, [open, sessionId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void fetchContentLibrary({ sort: "TITLE_ASC" })
      .then((rows) => { if (active) setResources(rows.filter((row) => row.libraryVisible && !row.archivedAt)); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Biblioteca indisponível."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    if (placement?.available) {
      void fetchLibraryResource(placement.resourceId)
        .then((resource) => { if (active) setSelected(resource); })
        .catch(() => { if (active) setSelected(null); });
    }
    return () => { active = false; };
  }, [open, placement?.resourceId, placement?.available]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const trigger = triggerRef.current;
    const dialog = dialogRef.current;
    const first = dialog?.querySelector<HTMLElement>("button");
    first?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); return; }
      if (event.key !== "Tab" || !dialog) return;
      const controls = [...dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]),select:not([disabled]),input:not([disabled]),a[href],textarea:not([disabled])',
      )].filter((element) => element.getClientRects().length > 0);
      if (!controls.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault(); controls[controls.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
        event.preventDefault(); controls[0].focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const mobileMenu = document.querySelector<HTMLButtonElement>('.arena-nav-menu-trigger');
      const visibleTrigger = trigger && trigger.getClientRects().length > 0 ? trigger : null;
      (visibleTrigger ?? (mobileMenu && mobileMenu.getClientRects().length > 0 ? mobileMenu : null) ?? previousFocus)?.focus();
    };
  }, [open]);

  async function attach(resourceId: string) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const saved = await linkArenaContextMaterial(sessionId, resourceId);
      if (placement?.resourceId !== resourceId) { setPresentation(null); setSectionAnchor(null); }
      setPlacement(saved);
      const resource = resources.find((item) => item.id === resourceId);
      if (resource) setSelected(resource);
      notify("Material vinculado. Para os alunos consultarem, use Liberar para os alunos; para conduzir a leitura, use Apresentar na sessão.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao vincular material.");
    } finally { setBusy(false); }
  }

  async function remove() {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      await unlinkArenaContextMaterial(sessionId);
      setPlacement(null); setSelected(null); setPresentation(null); setSectionAnchor(null);
      notify("Vínculo removido. O material original permanece na Biblioteca e na Jornada.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao desvincular material.");
    } finally { setBusy(false); }
  }

  async function releaseForLesson() {
    if (busy || !selected || selected.id !== placement?.resourceId || !placement.available) return;
    setBusy(true); setError(null);
    try {
      const saved = await grantLessonMaterial(sessionId, selected.id);
      setGrants((current) => [...current.filter((grant) => grant.resourceId !== saved.resourceId), saved]);
      notify("Material liberado na aba Materiais da sessão. A dinâmica atual não mudou.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível liberar o material.");
    } finally { setBusy(false); }
  }

  async function removeLessonGrant(id: string) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      await revokeLessonMaterial(sessionId, id);
      setGrants((current) => current.filter((grant) => grant.id !== id));
      notify("Acesso ao material retirado desta sessão. A projeção não mudou.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível retirar o acesso.");
    } finally { setBusy(false); }
  }

  async function present() {
    if (busy || !placement?.available || !selected || placement.resourceId !== selected.id
        || selected.format === "LINK" || !selected.body?.trim()) return;
    setBusy(true); setError(null);
    try {
      const stage = await fetchLiveStageState(sessionId);
      const result = await publishMaterial(sessionId, selected.id, stage.stageVersion ?? 0, materialRequestId());
      setPresentation(result);
      setSectionAnchor(null);
      notify("Material publicado no palco. O projetor conectado receberá a leitura da sessão.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível apresentar o material.");
      void getMaterialPresentation(sessionId).then(setPresentation).catch(() => setPresentation(null));
    } finally { setBusy(false); }
  }

  async function withdraw() {
    if (busy || !presentation || presentation.status !== "ACTIVE") return;
    setBusy(true); setError(null);
    try {
      const stage = await fetchLiveStageState(sessionId);
      await withdrawMaterial(sessionId, presentation.id, stage.stageVersion ?? 0, materialRequestId());
      setPresentation(null);
      setSectionAnchor(null);
      notify("Material retirado do projetor. A fonte permanece vinculada à sessão.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível retirar o material.");
      void getMaterialPresentation(sessionId).then(setPresentation).catch(() => setPresentation(null));
    } finally { setBusy(false); }
  }

  async function navigateSection(anchor: string | null) {
    if (busy || !presentation || presentation.status !== "ACTIVE") return;
    setBusy(true); setError(null);
    try {
      const currentStage = await fetchLiveStageState(sessionId);
      const next = await navigateMaterialSection(sessionId, presentation.id, anchor,
        currentStage.stageVersion ?? 0, materialRequestId());
      if (next.primary.type === "MATERIAL" && next.primary.sourceId === presentation.id) {
        setSectionAnchor(next.primary.sectionAnchor ?? null);
        notify(anchor ? "Seção enviada ao projetor." : "Projetor retornou ao início do material.");
      } else {
        setPresentation(null);
        setSectionAnchor(null);
        setError("A apresentação foi alterada. Reabra o material para continuar.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível mudar de seção.");
      void fetchLiveStageState(sessionId).then((state) =>
        setSectionAnchor(state.primary.type === "MATERIAL"
          && state.primary.sourceId === presentation.id ? state.primary.sectionAnchor ?? null : null))
        .catch(() => {});
    } finally { setBusy(false); }
  }

  const sectionItems = presentation ? flattenMaterialOutline(presentation.outline ?? []) : [];
  const selectedSectionIndex = sectionAnchor
    ? sectionItems.findIndex((entry) => entry.anchor === sectionAnchor) : -1;

  const isPresented = presentation?.status === "ACTIVE"
    && presentation.resourceId === placement?.resourceId;
  const hasNewRevision = Boolean(isPresented && selected && presentation
    && selected.revision > presentation.resourceRevision);

  const visible = resources.filter((item) =>
    `${item.title} ${item.subject ?? ""} ${item.tags.join(" ")}`
      .toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")),
  );
  const externalUrl = selected?.format === "LINK" && selected.sourceUrl
    && /^https:\/\/[^\s]+$/i.test(selected.sourceUrl) ? selected.sourceUrl : null;

  return (
    <>
      <div className={styles.strip}>
        <span className={styles.caption}>Material da sessão</span>
        <strong className={styles.title}>{placement?.title ?? "Nenhum material vinculado"}</strong>
        {placement && !placement.available && <span className={styles.warning}>Indisponível no acervo</span>}
        <button type="button" ref={triggerRef} className={styles.action}
          title={placement?.title ?? "Selecionar material da Biblioteca"}
          aria-label={placement ? "Abrir material" : "Selecionar material"}
          onClick={() => { setLoading(true); setError(null); setOpen(true); }} aria-haspopup="dialog" aria-expanded={open}>
          <ArenaGlyph name="material" /> Material da sessão{isPresented ? " · No palco" : ""}
        </button>
      </div>
      {open && typeof document !== "undefined" && createPortal(
        <div className={styles.backdrop}>
          <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={headingId} className={styles.dialog}>
            <header className={styles.header}>
              <div>
                <h2 id={headingId}>Biblioteca nesta sessão</h2>
                <p>Selecione um material. Vincular prepara a aula; liberar disponibiliza na aba Materiais da sessão; apresentar exibe no palco. Conteúdos da Jornada continuam no Learn.</p>
              </div>
              <DialogCloseButton onClick={() => setOpen(false)} label="Fechar biblioteca" />
            </header>
            {error && <p role="alert" aria-live="assertive" className={styles.error}>{error}</p>}
            <div className={styles.content}>
              <div className={styles.catalog}>
                <label htmlFor={`${headingId}-search`}>Encontrar material na Biblioteca</label>
                <input id={`${headingId}-search`} value={query} onChange={(event) => setQuery(event.target.value)}
                  placeholder="Título, assunto ou tag" />
                {loading ? <p role="status">Carregando materiais…</p> : (
                  <ul className={styles.list} aria-label="Materiais disponíveis">
                    {visible.map((item) => <li key={item.id}>
                      <button type="button" disabled={busy}
                        aria-pressed={placement?.resourceId === item.id}
                        onClick={() => { void attach(item.id); }}>
                        <strong>{item.title}</strong>
                        <span>{item.subject ?? "Sem assunto"} · revisão {item.revision}</span>
                      </button>
                    </li>)}
                    {!visible.length && <li>Nenhum material disponível para a busca.</li>}
                  </ul>
                )}
              </div>
              <div className={styles.preview}>
                <section className={styles.lessonGrants} aria-label="Materiais liberados para a sessão">
                  <h3>Disponíveis para os alunos ({grants.length})</h3>
                  <p className={styles.explanation}>Os materiais permanecem na aba Materiais até serem retirados ou a sessão terminar.</p>
                  {grants.length === 0 ? <p>Nenhum material liberado.</p> : <ul>
                    {grants.map((grant) => <li key={grant.id}>
                      <div><strong>{grant.title}</strong><small>Versão {grant.revision}</small></div>
                      <button type="button" className={styles.withdrawAction} disabled={busy}
                        aria-label={`Retirar acesso a ${grant.title}`} onClick={() => void removeLessonGrant(grant.id)}>Retirar acesso</button>
                    </li>)}
                  </ul>}
                </section>
                {selected && placement?.available ? (
                  <>
                    <h3>{selected.title}</h3>
                    <p className={styles.explanation} role="status">{grants.some(grant => grant.resourceId === selected.id) ? "Disponível na aba Materiais dos alunos desta sessão." : "Ainda não disponível na aba Materiais dos alunos."}</p>
                    <button type="button" className={styles.presentAction} disabled={busy}
                      onClick={() => void releaseForLesson()}>
                      {grants.some((grant) => grant.resourceId === selected.id) ? "Atualizar material liberado" : "Liberar para os alunos"}
                    </button>
                    <div className={styles.presentationBar} role="group" aria-label="Apresentação do material">
                      <p className={styles.presentationStatus} role="status" aria-live="polite">
                        {isPresented ? `Publicado no palco · revisão ${presentation?.resourceRevision}`
                          : "Material vinculado · ainda não apresentado"}
                        {hasNewRevision ? " · Há uma revisão mais recente na Biblioteca" : ""}
                      </p>
                      <div className={styles.presentationActions}>
                        {isPresented ? (
                          <>
                            <button className={styles.withdrawAction} type="button"
                              disabled={busy} onClick={() => { void withdraw(); }}>
                              {busy ? "Processando…" : "Encerrar apresentação"}
                            </button>
                            {hasNewRevision && (
                              <button type="button" className={styles.presentAction}
                                disabled={busy} onClick={() => { void present(); }}>
                                Publicar revisão atual
                              </button>
                            )}
                          </>
                        ) : (
                          <button type="button" className={styles.presentAction}
                            disabled={busy || selected.format === "LINK" || !selected.body?.trim()}
                            onClick={() => { void present(); }}>
                            {busy ? "Publicando…" : "Apresentar na sessão"}
                          </button>
                        )}
                      </div>
                      {isPresented && (
                        <div className={styles.sectionNavigator} role="group" aria-label="Navegação guiada do material">
                          <label htmlFor={`${headingId}-section`}>Seção apresentada na sessão</label>
                          <select id={`${headingId}-section`} value={sectionAnchor ?? ""} disabled={busy}
                            onChange={(event) => { void navigateSection(event.target.value || null); }}>
                            <option value="">Início do material</option>
                            {sectionItems.map((section) => (
                              <option key={section.anchor} value={section.anchor}>
                                {`${"— ".repeat(Math.max(0,section.level - 1))}${section.title}`}
                              </option>
                            ))}
                          </select>
                          <div className={styles.sectionSteps}>
                            <button type="button" disabled={busy || selectedSectionIndex < 0}
                              onClick={() => { void navigateSection(
                                selectedSectionIndex <= 0 ? null : sectionItems[selectedSectionIndex - 1].anchor
                              ); }}>Seção anterior</button>
                            <button type="button" disabled={busy || selectedSectionIndex >= sectionItems.length - 1}
                              onClick={() => { void navigateSection(sectionItems[selectedSectionIndex + 1]?.anchor ?? null); }}>
                              Próxima seção
                            </button>
                          </div>
                          <p className={styles.explanation} role="status">
                            {sectionItems.length
                              ? sectionAnchor
                                ? `Seção ${selectedSectionIndex + 1} de ${sectionItems.length} · sincronizada com o palco`
                                : `No início do material · ${sectionItems.length} seções disponíveis`
                              : "Sem títulos estruturados. A apresentação exibe o conteúdo completo."}
                          </p>
                        </div>
                      )}
                      {selected.format === "LINK"
                        ? <p className={styles.explanation}>Links externos não são publicados. Use Markdown ou texto da Biblioteca.</p>
                        : <p className={styles.explanation}>A apresentação substituirá o palco atual. Não registra XP ou progresso de estudo.</p>}
                    </div>
                    {selected.summary && <p>{selected.summary}</p>}
                    <p className={styles.meta}>Origem: Biblioteca canônica · revisão {selected.revision}</p>
                    {selected.format === "LINK" ? (
                      externalUrl
                        ? <a href={externalUrl} target="_blank" rel="noopener noreferrer"
                            className={styles.action}>Abrir fonte externa (nova aba)</a>
                        : <p>O link não utiliza HTTPS válido. Corrija a fonte na Biblioteca.</p>
                    ) : selected.format === "MARKDOWN" ? (
                      <AnchoredMarkdown outline={selected.outline} resolveAsset={teacherAssets}>{selected.body ?? ""}</AnchoredMarkdown>
                    ) : <p className={styles.plain}>{selected.body ?? ""}</p>}
                    <button type="button" className={styles.remove} disabled={busy} onClick={() => { void remove(); }}>
                      Desvincular desta sessão
                    </button>
                  </>
                ) : <p>Selecione um material publicado. Vincular não libera o acesso automaticamente. Use a ação explícita de liberar ou apresentar.</p>}
              </div>
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
