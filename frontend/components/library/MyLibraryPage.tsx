"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fetchStudentCapabilities } from "@/lib/student-capabilities-api";
import { LibraryAccessError, fetchMyLibrary, formatLabel, removeMyLibraryItem, type LibraryItemSummary } from "@/lib/student-library-api";
import styles from "@/components/study/study.module.css";
import libraryStyles from "./MyLibrary.module.css";
import { contentStudyExcerpt } from "@/lib/study-excerpt";
import { LibraryItemReader } from "./MyLibraryItemPage";

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

type State =
  | { kind: "loading" }
  | { kind: "off" }
  | { kind: "signed-out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; items: LibraryItemSummary[] };

/** Minha Biblioteca (ADR-0076 D8): the account's collection, with or without a classroom. */
export default function MyLibraryPage() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const readerBack = useRef<HTMLAnchorElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const lastOpened = useRef<HTMLAnchorElement | null>(null);
  const restoreFocus = useRef(false);
  const removingRef = useRef(false);
  useLayoutEffect(() => {
    if (selectedId) readerBack.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      if (lastOpened.current?.isConnected) lastOpened.current.focus();
      else search.current?.focus();
    }
  }, [selectedId]);

  function closeReader() {
    restoreFocus.current = true;
    setSelectedId(null);
  }

  const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
  const visibleItems = state.kind === "ready" ? state.items.filter(item =>
    [item.title, contentStudyExcerpt(item.summary, item.title, 300)].some(value => value.toLocaleLowerCase("pt-BR").includes(normalizedQuery))) : [];


  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const items = await fetchMyLibrary();
        if (active) setState({ kind: "ready", items });
      } catch (error) {
        if (!active) return;
        if (error instanceof LibraryAccessError && error.kind === "ACCOUNT_REQUIRED") {
          setState({ kind: "signed-out" });
        } else if (error instanceof LibraryAccessError && error.kind === "UNAVAILABLE") {
          const capabilities = await fetchStudentCapabilities();
          if (active) setState(capabilities.personalLibrary ? { kind: "error", message: error.message } : { kind: "off" });
        } else {
          setState({ kind: "error", message: error instanceof Error ? error.message : "Não foi possível abrir sua Biblioteca." });
        }
      }
    })();
    return () => { active = false; };
  }, [attempt]);

  async function remove(item: LibraryItemSummary) {
    if (removingRef.current) return;
    if (!window.confirm(`Remover “${item.title}” da sua Biblioteca? O material do professor não é apagado.`)) return;
    removingRef.current = true;
    setRemoving(item.id);
    try {
      await removeMyLibraryItem(item.id);
      setState((current) => current.kind === "ready" ? { kind: "ready", items: current.items.filter((value) => value.id !== item.id) } : current);
      if (selectedId === item.id) restoreFocus.current = true;
      setSelectedId(current => current === item.id ? null : current);
      setNotice(`“${item.title}” foi removido da sua Biblioteca.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível remover.");
    } finally {
      removingRef.current = false;
      setRemoving(null);
    }
  }

  return <div className={libraryStyles.workspace}>
    <header className={libraryStyles.heading}>
      <h1 className={styles.title}>Minha Biblioteca</h1>
      <p className={styles.lead}>Seus materiais salvos, disponíveis na sua conta em qualquer aparelho.</p>
    </header>
    {notice && <p role="status" className={styles.liveLoadStatus}>{notice}</p>}
    {state.kind === "loading" && <div className={styles.empty} role="status">Carregando sua Biblioteca…</div>}
    {state.kind === "off" && <div className={styles.empty}><strong>Minha Biblioteca ainda não está disponível.</strong><p>Ela será liberada quando a escola ativar esta função.</p></div>}
    {state.kind === "signed-out" && <div className={styles.empty}>
      <strong>Entre com sua conta de estudante.</strong>
      <p>A Biblioteca pertence à sua conta; sem entrar, não há como mostrar seus materiais.</p>
      <Link className={styles.button} href="/learn?account=1">Entrar</Link>
    </div>}
    {state.kind === "error" && <div className={styles.error} role="alert">
      <strong>Não foi possível abrir sua Biblioteca.</strong><p>{state.message}</p>
      <button type="button" className={styles.button} onClick={() => { setState({ kind: "loading" }); setAttempt((value) => value + 1); }}>Tentar novamente</button>
    </div>}
    {state.kind === "ready" && state.items.length === 0 && <div className={styles.empty} data-testid="my-library-empty">
      <strong>Sua Biblioteca está vazia.</strong>
      <p>Quando um professor compartilhar um material com a opção de salvar, abra o link e toque em “Salvar na Minha Biblioteca”.</p>
    </div>}
    {state.kind === "ready" && state.items.length > 0 && <div className={libraryStyles.split} data-reading={selectedId ? "true" : undefined}>
      <section className={libraryStyles.catalogue} aria-label="Materiais salvos">
        <label className={libraryStyles.searchLabel}>Buscar material
          <input ref={search} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Título ou descrição" />
        </label>
        <p className={libraryStyles.count} role="status">{visibleItems.length} {visibleItems.length === 1 ? "material" : "materiais"}</p>
        {visibleItems.length === 0 && <div className={styles.empty}>Nenhum material encontrado.<button type="button" className={libraryStyles.action} onClick={() => setQuery("")}>Limpar busca</button></div>}
        <ul className={libraryStyles.list} data-testid="my-library-list">
          {visibleItems.map(item => <li key={item.id} data-selected={selectedId === item.id ? "true" : undefined}>
            <Link prefetch={false} className={libraryStyles.materialLink} href={`/learn/library/${encodeURIComponent(item.id)}`}
              aria-current={selectedId === item.id ? "true" : undefined}
              onClick={event => {
                if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                lastOpened.current = event.currentTarget;
                setSelectedId(item.id);
              }}>{item.title}</Link>
            <p>{formatLabel(item.format)} · versão {item.revision} · salvo em {dateFormat.format(new Date(item.savedAt))}</p>
            {contentStudyExcerpt(item.summary, item.title, 300) && <p>{contentStudyExcerpt(item.summary, item.title, 300)}</p>}
            <button type="button" className={libraryStyles.action} disabled={removing !== null} onClick={() => void remove(item)}
              aria-label={`Remover ${item.title} da Minha Biblioteca`}>
              {removing === item.id ? "Removendo…" : "Remover"}
            </button>
          </li>)}
        </ul>
      </section>
      <section className={libraryStyles.readerPane} aria-label="Leitura do material">
        {selectedId ? <>
          <nav className={libraryStyles.readerNav} aria-label="Navegação do material">
            <Link ref={readerBack} prefetch={false} href="/learn/library" className={libraryStyles.action}
              onClick={event => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault(); closeReader();
              }}>← Minha Biblioteca</Link>
          </nav>
          <LibraryItemReader key={selectedId} itemId={selectedId} embedded />
        </> : <div className={libraryStyles.readerPlaceholder}><strong>Escolha um material</strong><p>Abra um item da lista para ler sem sair da Biblioteca.</p></div>}
      </section>
    </div>}
  </div>;
}
