"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { SafeMarkdown } from "@/components/SafeMarkdown";
import { splitNotionAsides } from "@/lib/notion-callout";
import { currentDiagramTheme, renderMermaid } from "@/components/mermaid-render";
import { prepareMermaid } from "@/lib/mermaid-source";
import { blockOutsideEditable } from "@/lib/copy-protection";
import type { AssetResolver } from "@/lib/content-media";
import {
  accountPrefix, decryptBytes, decryptPacket, deleteMediaOf, deletePackage, encryptBytes, encryptPacket, expired,
  getMedia, getPackage, keyFor, listPackages, packageKey, putMedia, putPackage, randomBytes, requiredBytes,
  type OfflinePacket, type OfflineSnapshot, type PackageRow, SUPPORTED_SNAPSHOT_VERSIONS,
} from "@/lib/offline-store";
import styles from "./OfflineJourneys.module.css";

type Active = { row: PackageRow; key: CryptoKey; packet: OfflinePacket };
type HttpError = Error & { status?: number };

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: "no-store", credentials: "include" });
  if (!response.ok) {
    const error: HttpError = new Error(response.status === 401 ? "Entre novamente na sua conta."
      : response.status === 403 || response.status === 404 ? "Acesso offline não permitido para esta Jornada."
        : response.status === 409 ? "Não há material liberado para download."
          : response.status === 413 ? "Esta Jornada excede o limite do download offline."
            : "Falha ao consultar a Ramuvi. Confira a conexão.");
    error.status = response.status;
    throw error;
  }
  return response.json() as Promise<T>;
}

async function currentAccount(): Promise<{ accountId: string }> {
  const session = await fetchJson<{ accountId?: string; studentId?: string }>("/api/student-account/session");
  if (!session.accountId || !session.studentId) throw new Error("Vincule sua matrícula antes de baixar.");
  return { accountId: session.accountId };
}

function validSnapshot(snapshot: OfflineSnapshot, journeyId: string): boolean {
  return SUPPORTED_SNAPSHOT_VERSIONS.includes(snapshot.schemaVersion) && snapshot.journey?.id === journeyId
    && Array.isArray(snapshot.contents) && snapshot.contents.length > 0;
}

/** Fetches every chapter image still missing locally and stores it encrypted with the package key. */
async function storeMedia(snapshot: OfflineSnapshot, packageId: string, key: CryptoKey) {
  for (const asset of snapshot.assets ?? []) {
    if (await getMedia(packageId, asset.assetId)) continue;
    const response = await fetch(`/api/student-account/study/journeys/${encodeURIComponent(snapshot.journey.id)}`
      + `/contents/${encodeURIComponent(asset.contentId)}/assets/${encodeURIComponent(asset.assetId)}`,
    { cache: "no-store", credentials: "include" });
    if (!response.ok) throw new Error("Uma imagem da Jornada não pôde ser baixada. Tente novamente.");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== asset.sizeBytes) throw new Error("Uma imagem chegou incompleta. Tente novamente.");
    const sealed = await encryptBytes(bytes, key);
    await putMedia({ id: `${packageId}|${asset.assetId}`, packageId, iv: sealed.iv, payload: sealed.payload, mimeType: asset.mimeType });
  }
  await warmDiagrams(snapshot);
}

/**
 * Renders each diagram once while online: Mermaid loads one chunk per diagram type on demand,
 * so this puts exactly the chunks the package needs in the Service Worker's static cache.
 */
async function warmDiagrams(snapshot: OfflineSnapshot) {
  const theme = currentDiagramTheme();
  for (const content of snapshot.contents) {
    for (const match of (content.body ?? "").matchAll(/^```mermaid[^\n]*\n([\s\S]*?)^```/gm)) {
      const prepared = prepareMermaid(match[1]);
      if (prepared.ok) await renderMermaid(prepared.source, theme).catch(() => undefined);
    }
  }
}

/**
 * Offline Journeys (v0.12 ADR-0073; v0.13.0 I8, ADR-0083). The same shared reader as the online
 * pages (SafeMarkdown: tables, links, H1–H6, images, diagrams, static HTML) over the decrypted
 * package; media come from encrypted local rows, never from the network.
 */
export default function OfflineJourneys() {
  const [status, setStatus] = useState<{ text: string; error: boolean }>({ text: "", error: false });
  const [rows, setRows] = useState<PackageRow[]>([]);
  const [hiddenOtherAccounts, setHiddenOtherAccounts] = useState(0);
  const [journeyParam, setJourneyParam] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(true);
  const unlockInput = useRef<HTMLInputElement>(null);

  const say = useCallback((text: string, error = false) => setStatus({ text, error }), []);

  const refreshList = useCallback(async () => {
    const all = await listPackages();
    let prefix: string | null = null;
    try {
      // F-10: when the signed-in account is known, list only its packages on a shared device.
      if (navigator.onLine) prefix = await accountPrefix((await currentAccount()).accountId);
    } catch { prefix = null; }
    const visible = prefix ? all.filter((row) => row.id.startsWith(`${prefix}:`)) : all;
    setHiddenOtherAccounts(all.length - visible.length);
    setRows(visible);
  }, []);

  useEffect(() => {
    // Browser-only capabilities and query string, read once after mount.
    const params = new URLSearchParams(window.location.search);
    const ok = "indexedDB" in window && Boolean(crypto?.subtle);
    queueMicrotask(() => {
      setJourneyParam(params.get("journey"));
      setSupported(ok);
      if (!ok) { say("Seu navegador não oferece armazenamento criptografado compatível.", true); return; }
      refreshList().catch((error: Error) => say("Não foi possível ler pacotes locais: " + error.message, true));
    });
  }, [refreshList, say]);

  const resolveAsset = useMemo<AssetResolver | undefined>(() => {
    if (!active) return undefined;
    return async (assetId: string) => {
      const media = await getMedia(active.row.id, assetId);
      if (!media) throw new Error("Imagem não disponível neste pacote.");
      return new Blob([await decryptBytes(media.iv, media.payload, active.key)], { type: media.mimeType });
    };
  }, [active]);

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const secret = (form.elements.namedItem("download-secret") as HTMLInputElement).value;
    const confirmation = (form.elements.namedItem("download-confirm") as HTMLInputElement).value;
    if (secret.length < 12 || secret !== confirmation) return say("Use pelo menos 12 caracteres e confirme a mesma senha offline.", true);
    const id = journeyParam;
    if (!id || !/^[a-f\d-]{36}$/i.test(id)) return say("Identificador da Jornada inválido.", true);
    setBusy(true);
    let localKey: string | null = null;
    try {
      const session = await currentAccount();
      await fetchJson("/api/student-account/study/offline/capabilities");
      const snapshot = await fetchJson<OfflineSnapshot>(`/api/student-account/study/offline/journeys/${encodeURIComponent(id)}`);
      if (!validSnapshot(snapshot, id)) throw new Error("Pacote incompleto ou incompatível.");
      const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
      if (estimate?.quota && estimate.usage !== undefined && estimate.quota - estimate.usage < requiredBytes(snapshot)) {
        throw new Error("Espaço insuficiente neste dispositivo para baixar esta Jornada.");
      }
      localKey = await packageKey(session.accountId, id);
      const older = await getPackage(localKey);
      if (older) {
        const previous = await decryptPacket(older, secret);
        if (previous.packet.ownerAccountId !== session.accountId) throw new Error("Há um pacote associado a outra conta. Remova-o antes de baixar.");
        if (previous.packet.pending.length) throw new Error("Sincronize o progresso pendente antes de atualizar este pacote.");
        await deletePackage(localKey);
      }
      const packet: OfflinePacket = { schemaVersion: snapshot.schemaVersion, localKey, ownerAccountId: session.accountId, snapshot, pending: [] };
      const salt = randomBytes(16);
      const key = await keyFor(secret, salt);
      // Media rows left by an interrupted download were sealed with another key: drop them first.
      await deleteMediaOf(localKey);
      await storeMedia(snapshot, localKey, key);
      // The package row is written last: an interrupted download never shows a partial package.
      await putPackage(await encryptPacket(packet, key, salt));
      form.reset();
      await refreshList();
      say("Jornada baixada e criptografada. Pode ser aberta sem internet neste navegador.");
    } catch (error) {
      if (localKey && !(await getPackage(localKey).catch(() => undefined))) await deleteMediaOf(localKey).catch(() => undefined);
      say((error as Error).message || "Download não concluído.", true);
    } finally {
      setBusy(false);
    }
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const input = unlockInput.current;
    try {
      const row = await getPackage(selected.id);
      if (!row) throw new Error("Pacote não encontrado.");
      const { key, packet } = await decryptPacket(row, input?.value ?? "");
      if (input) input.value = "";
      setActive({ row, key, packet });
      setSelected(null);
      say(expired(row) ? "A leitura expirou; reconecte-se para atualizar." : "Pacote desbloqueado.");
    } catch (error) {
      say((error as Error).message || "Falha ao abrir pacote.", true);
    }
  }

  function lock() {
    setActive(null);
    say("Leitura bloqueada. Informe a senha offline para abrir novamente.");
  }

  async function remove(row: PackageRow) {
    if (!confirm("Excluir o pacote e todas as conclusões pendentes neste dispositivo?")) return;
    try {
      await deletePackage(row.id);
      if (active?.row.id === row.id) setActive(null);
      await refreshList();
      say("Pacote removido.");
    } catch (error) { say((error as Error).message, true); }
  }

  async function save(next: Active): Promise<Active> {
    const row = await encryptPacket(next.packet, next.key, next.row.salt);
    await putPackage(row);
    return { ...next, row };
  }

  async function complete(contentId: string) {
    if (!active || active.packet.pending.includes(contentId)) return;
    const next = { ...active, packet: { ...active.packet, pending: [...active.packet.pending, contentId] } };
    try {
      setActive(await save(next));
      await refreshList();
      say("Progresso salvo neste dispositivo. Sincronize quando estiver conectado.");
    } catch (error) { say("Erro ao salvar localmente: " + (error as Error).message, true); }
  }

  async function sync() {
    if (!active) return;
    setBusy(true);
    let current = active;
    try {
      const session = await currentAccount();
      if (session.accountId !== current.packet.ownerAccountId) throw new Error("Conecte-se com a mesma conta que criou este download.");
      const id = current.packet.snapshot.journey.id;
      let latest: OfflineSnapshot;
      try {
        latest = await fetchJson<OfflineSnapshot>(`/api/student-account/study/offline/journeys/${encodeURIComponent(id)}`);
      } catch (error) {
        if ((error as HttpError).status === 403 || (error as HttpError).status === 404) {
          await deletePackage(current.row.id);
          setActive(null);
          await refreshList();
          throw new Error("Acesso offline revogado. O pacote foi removido deste dispositivo.");
        }
        throw error;
      }
      const available = new Set(latest.contents.map((content) => content.id));
      for (const contentId of [...current.packet.pending]) {
        if (!available.has(contentId)) throw new Error("Um conteúdo concluído não está mais liberado. Peça orientação ao professor.");
        const csrfResponse = await fetch("/api/auth/csrf", { credentials: "include", cache: "no-store" });
        if (!csrfResponse.ok) throw new Error("Sua sessão expirou. Entre novamente para sincronizar.");
        const csrf = await csrfResponse.json() as { token: string };
        const response = await fetch(`/api/student-account/study/journeys/${encodeURIComponent(id)}/contents/${encodeURIComponent(contentId)}/complete`, {
          method: "POST", credentials: "include", cache: "no-store",
          headers: { "X-XSRF-TOKEN": csrf.token, "Content-Type": "application/json" }, body: "{}",
        });
        if (!response.ok) throw new Error(`Conclusão rejeitada pelo servidor (${response.status}). O progresso continua salvo localmente.`);
        // Save each acknowledged completion before attempting the next request.
        current = await save({ ...current, packet: { ...current.packet, pending: current.packet.pending.filter((item) => item !== contentId) } });
        setActive(current);
      }
      // A fresh manifest may unlock another chapter, add images or remove content.
      latest = await fetchJson<OfflineSnapshot>(`/api/student-account/study/offline/journeys/${encodeURIComponent(id)}`);
      if (!validSnapshot(latest, id)) throw new Error("Pacote incompleto ou incompatível.");
      await storeMedia(latest, current.row.id, current.key);
      current = await save({ ...current, packet: { ...current.packet, schemaVersion: latest.schemaVersion, snapshot: latest } });
      setActive(current);
      await refreshList();
      say("Progresso sincronizado e pacote atualizado com as permissões atuais.");
    } catch (error) {
      say((error as Error).message || "Não foi possível sincronizar.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} href="/learn/journeys" prefetch={false}>R · RAMUVI <span>LEARN</span></Link>
        <span className={styles.eyebrow}>Leitura offline</span>
      </header>
      <main id="main" className={styles.main}>
        <h1>Suas Jornadas, mesmo sem conexão</h1>
        <p className={styles.lead}>Baixe apenas o que desejar enquanto estiver conectado. Para ler em outro momento, use a senha offline que você definiu. Os materiais não são públicos e não dependem de login enquanto estiver sem internet.</p>
        <div className={styles.note}>A leitura local expira em até 7 dias, pode ocupar espaço do dispositivo e não inclui vídeos, anexos ou páginas externas. Imagens e diagramas do material são guardados criptografados junto com o texto. Em aparelhos compartilhados, não compartilhe sua senha offline. A revogação de acesso só pode ser verificada quando houver conexão.</div>
        <p id="status" role="status" aria-live="polite" className={`${styles.status} ${status.error ? styles.statusError : ""}`}>{status.text}</p>

        {journeyParam && supported && (
          <section id="download" className={styles.panel}>
            <h2>Disponibilizar Jornada offline</h2>
            <p>É necessário estar conectado com sua conta de aluno e utilizar uma senha offline com pelo menos 12 caracteres. Ela não é enviada ao servidor e não pode ser recuperada.</p>
            <form id="download-form" className={styles.form} onSubmit={(event) => void download(event)}>
              <label>Senha offline <input id="download-secret" name="download-secret" type="password" autoComplete="new-password" minLength={12} required /></label>
              <label>Confirme a senha <input id="download-confirm" name="download-confirm" type="password" autoComplete="new-password" minLength={12} required /></label>
              <button type="submit" id="download-button" disabled={busy}>Baixar conteúdo permitido</button>
            </form>
          </section>
        )}

        <section className={styles.panel} aria-labelledby="saved-title">
          <div className={styles.head}>
            <h2 id="saved-title">Pacotes neste dispositivo</h2>
            <button type="button" className="secondary" id="refresh"
              onClick={() => void refreshList().catch((error: Error) => say(error.message, true))}>Atualizar lista</button>
          </div>
          <p className={styles.muted}>Os nomes dos materiais permanecem criptografados até você informar a senha offline.</p>
          {hiddenOtherAccounts > 0 && <p className={styles.muted}>Mostrando apenas os pacotes da conta conectada.</p>}
          <div id="saved-list">
            {rows.length === 0 ? <p className={styles.muted}>Nenhuma Jornada foi baixada neste dispositivo.</p> : rows.map((row, index) => (
              <div key={row.id} className={`${styles.stored} stored`}>
                <div>
                  <strong>Pacote offline {index + 1}</strong>
                  <small>{expired(row) ? "Validade expirada" : "Validade: " + new Date(row.expiresAt).toLocaleDateString("pt-BR")}</small>
                </div>
                <div>
                  <button type="button" onClick={() => { setSelected({ id: row.id, label: `Pacote ${index + 1}` }); queueMicrotask(() => unlockInput.current?.focus()); }}>Desbloquear</button>
                  <button type="button" className="secondary" onClick={() => void remove(row)}>Remover</button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {selected && (
          <section id="unlock" className={styles.panel}>
            <h2>Desbloquear pacote local</h2>
            <p id="selected-package">{selected.label}</p>
            <form id="unlock-form" className={styles.form} onSubmit={(event) => void unlock(event)}>
              <label>Senha offline <input id="unlock-secret" ref={unlockInput} type="password" autoComplete="off" required /></label>
              <button type="submit">Abrir minha Jornada</button>
            </form>
          </section>
        )}

        {active && (
          <section id="reader" className={styles.panel}>
            <div className={styles.head}>
              <div><span className={styles.eyebrow}>Cópia local</span><h2 id="journey-title">{active.packet.snapshot.journey.title}</h2></div>
              <button type="button" className="secondary" id="lock" onClick={lock}>Bloquear</button>
            </div>
            <p id="expires" className={styles.muted}>Válido até {new Date(active.row.expiresAt).toLocaleString("pt-BR")}. Permissões são conferidas ao reconectar.</p>
            <p id="pending" className={styles.muted}>{active.packet.pending.length
              ? `${active.packet.pending.length} conclusão(ões) aguardando sincronização.`
              : "Nenhuma conclusão pendente."}</p>
            <button type="button" id="sync" className="secondary" disabled={busy} onClick={() => void sync()}>Sincronizar progresso e verificar atualizações</button>
            <OfflineContents active={active} resolveAsset={resolveAsset} onComplete={(id) => void complete(id)} />
          </section>
        )}

        <footer className={styles.footer}><Link href="/learn/journeys" prefetch={false}>Voltar às Jornadas online</Link><span>Ramuvi · Dados armazenados somente neste navegador</span></footer>
      </main>
    </div>
  );
}

function OfflineContents({ active, resolveAsset, onComplete }: {
  active: Active;
  resolveAsset?: AssetResolver;
  onComplete: (contentId: string) => void;
}) {
  const { row, packet } = active;
  if (expired(row)) return <p className={styles.warn}>O pacote expirou. Reconecte-se e atualize antes de continuar a leitura.</p>;
  const downloaded = new Map(packet.snapshot.contents.map((content) => [content.id, content]));
  return (
    <div id="contents">
      {packet.snapshot.journey.modules.map((chapter) => {
        const stages = chapter.contents.filter((stage) => downloaded.has(stage.id));
        if (!stages.length) return null;
        return (
          <div key={chapter.id}>
            <h3>{chapter.title || "Conteúdo"}</h3>
            {stages.map((stage) => {
              const content = downloaded.get(stage.id)!;
              const locallyDone = packet.pending.includes(stage.id);
              const completed = content.state === "COMPLETED" || locallyDone;
              const protection = content.copyProtected
                ? { onCopy: blockOutsideEditable, onCut: blockOutsideEditable, onContextMenu: blockOutsideEditable, onDragStart: blockOutsideEditable }
                : {};
              return (
                <article key={stage.id} className={`${styles.material} ${content.copyProtected ? styles.protected : ""}`} {...protection}>
                  <h3>{content.title}</h3>
                  {content.copyProtected && <p className={styles.muted}>Cópia desativada pelo professor. Não constitui proteção DRM.</p>}
                  {content.format === "MARKDOWN"
                    ? <div className={styles.body}>{/* v0.13.1: same Notion callout segmentation as Library/Learn (SegmentedMarkdown), kept
                       inline so the offline reader visibly renders through SafeMarkdown (ADR-0083). */}
                      {splitNotionAsides(content.body ?? "").map((segment, index) => segment.kind === "aside"
                        ? <aside key={index} className={styles.callout} aria-label="Destaque do conteúdo"><SafeMarkdown resolveAsset={resolveAsset}>{segment.content}</SafeMarkdown></aside>
                        : <SafeMarkdown key={index} resolveAsset={resolveAsset}>{segment.content}</SafeMarkdown>)}</div>
                    : <div className={styles.plain}>{content.body}</div>}
                  {content.sourceUrl && <p className={styles.muted}>Recurso externo complementar requer conexão.</p>}
                  <p className={styles.state}>{locallyDone ? "Conclusão pendente de sincronização." : completed ? "Concluído no servidor." : "Pronto para estudar."}</p>
                  {!completed && <button type="button" onClick={() => onComplete(stage.id)}>Concluir neste dispositivo</button>}
                </article>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
