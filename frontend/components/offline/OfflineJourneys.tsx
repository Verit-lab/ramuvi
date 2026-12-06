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
  accountPrefix, commitSnapshot, completionRevision, decryptBytes, decryptPacket, deletePackage, encryptBytes, encryptPacket, expired,
  getMedia, getPackage, keyFor, listPackages, packageKey, putPackage, randomBytes, requiredBytes,
  pendingRevision, queueCompletion, removePending, replayable, retainsReading, validSnapshot,
  OfflinePackageConflict, samePackageVersion, withPackageWrite, type MediaRow, type OfflinePacket, type OfflineSnapshot, type PackageRow,
} from "@/lib/offline-store";
import styles from "./OfflineJourneys.module.css";
import { supportsOfflineV3 } from "@/lib/offline-capabilities";

type Active = { row: PackageRow; key: CryptoKey; packet: OfflinePacket };
type HttpError = Error & { status?: number; manifest?: boolean };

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

const EMPTY_INTERACTIVE = new Map<string, string>();

async function latestSnapshot(journeyId: string): Promise<OfflineSnapshot> {
  const capabilities = await fetchJson<{ enabled: boolean; schemaVersions?: number[] }>("/api/student-account/study/offline/capabilities");
  if (!supportsOfflineV3(capabilities)) {
    throw new Error("Atualize a Ramuvi para baixar ou sincronizar com segurança. Pacotes anteriores continuam legíveis.");
  }
  const snapshot = await fetchJson<unknown>(`/api/student-account/study/offline/journeys/${encodeURIComponent(journeyId)}/v3`).catch((error: HttpError) => {
    error.manifest = true;
    throw error;
  });
  if (!validSnapshot(snapshot, journeyId) || snapshot.schemaVersion !== 3) throw new Error("Pacote incompleto ou incompatível.");
  return snapshot;
}

/** Stage encrypted media in memory (manifest ceiling 50 MiB), then commit atomically. */
async function stageMedia(snapshot: OfflineSnapshot, packageId: string, key: CryptoKey, reuse: boolean): Promise<MediaRow[]> {
  const staged: MediaRow[] = [];
  const seen = new Set<string>();
  for (const asset of snapshot.assets ?? []) {
    if (seen.has(asset.assetId)) continue;
    seen.add(asset.assetId);
    if (reuse) {
      const existing = await getMedia(packageId, asset.assetId);
      if (existing?.mimeType === asset.mimeType) {
        try {
          if ((await decryptBytes(existing.iv, existing.payload, key)).byteLength === asset.sizeBytes) continue;
        } catch { /* repair damaged or orphaned media from a fresh authorized response */ }
      }
    }
    const response = await fetch(`/api/student-account/study/journeys/${encodeURIComponent(snapshot.journey.id)}`
      + `/contents/${encodeURIComponent(asset.contentId)}/assets/${encodeURIComponent(asset.assetId)}`,
    { cache: "no-store", credentials: "include" });
    if (!response.ok) throw new Error("Uma imagem da Jornada não pôde ser baixada. Tente novamente.");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== asset.sizeBytes) throw new Error("Uma imagem chegou incompleta. Tente novamente.");
    const sealed = await encryptBytes(bytes, key);
    staged.push({ id: `${packageId}|${asset.assetId}`, packageId, iv: sealed.iv, payload: sealed.payload, mimeType: asset.mimeType });
  }
  await warmDiagrams(snapshot);
  return staged;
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
  const [listStatus,setListStatus] = useState<"loading"|"ready"|"error">("loading");
  const listRevision=useRef(0);
  const [hiddenOtherAccounts, setHiddenOtherAccounts] = useState(0);
  const [journeyParam, setJourneyParam] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(true);
  const unlockInput = useRef<HTMLInputElement>(null);
  const focusNext = useRef<string | null>(null);
  const previousActiveId = useRef<string | null>(null);
  const operation = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const [expiredDeadline, setExpiredDeadline] = useState<string | null>(null);

  function begin(): boolean {
    if (operation.current) return false;
    operation.current = true;
    setBusy(true);
    return true;
  }

  function end() { operation.current = false; setBusy(false); }
  function announce(id: string) { channel.current?.postMessage(id); }

  const say = useCallback((text: string, error = false) => setStatus({ text, error }), []);

  // Move focus only after the corresponding DOM has committed, including when a
  // successful action removes its own control. Never move it on every save.
  useEffect(() => {
    if (busy) return;
    const prior = previousActiveId.current;
    const current = active?.row.id ?? null;
    previousActiveId.current = current;
    const target = focusNext.current
      ?? (prior && !current && document.activeElement === document.body ? "status" : null);
    focusNext.current = null;
    if (target) (document.getElementById(target) ?? document.getElementById("saved-title"))?.focus();
  }, [active, selected, busy, rows]);


  const refreshList = useCallback(async () => {
    const revision=++listRevision.current;
    setListStatus("loading");
    try {
      const all = await listPackages();
      let prefix: string | null = null;
      try {
        // Only a verified account filters the encrypted local list; offline password access is preserved.
        if (navigator.onLine) prefix = await accountPrefix((await currentAccount()).accountId);
      } catch { prefix = null; }
      if (revision !== listRevision.current) return;
      const visible = prefix ? all.filter((row) => row.id.startsWith(`${prefix}:`)) : all;
      setHiddenOtherAccounts(all.length - visible.length);
      setRows(visible);
      setSelected(previous => previous && visible.some(row => row.id === previous.id) ? previous : null);
      setListStatus("ready");
    } catch {
      if (revision !== listRevision.current) return;
      setRows([]);
      setSelected(null);
      setHiddenOtherAccounts(0);
      setListStatus("error");
    }
  }, []);

  useEffect(() => {
    // Browser-only capabilities and query string, read once after mount.
    const params = new URLSearchParams(window.location.search);
    const ok = "indexedDB" in window && Boolean(crypto?.subtle);
    queueMicrotask(() => {
      setJourneyParam(params.get("journey"));
      setSupported(ok);
      if (!ok) { setListStatus("error"); say("Seu navegador não oferece armazenamento criptografado compatível.", true); return; }
      refreshList().catch((error: Error) => say("Não foi possível ler pacotes locais: " + error.message, true));
    });
    return () => { listRevision.current += 1; };
  }, [refreshList, say]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const instance = new BroadcastChannel("ramuvi-offline-packages");
    channel.current = instance;
    return () => { channel.current = null; instance.close(); };
  }, []);

  useEffect(() => {
    if (!active) return;
    const deadline = active.row.expiresAt;
    let timeout: number;
    const checkExpiry = () => {
      window.clearTimeout(timeout);
      if (expired(active.row)) {
        setExpiredDeadline(deadline);
      } else {
        timeout = window.setTimeout(checkExpiry, Math.min(2_147_483_647, Date.parse(deadline) - Date.now()));
      }
    };
    timeout = window.setTimeout(checkExpiry, 0);
    window.addEventListener("focus", checkExpiry);
    document.addEventListener("visibilitychange", checkExpiry);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("focus", checkExpiry);
      document.removeEventListener("visibilitychange", checkExpiry);
    };
  }, [active]);

  useEffect(() => {
    if (!active || busy) return;
    let disposed = false;
    let checking = false;
    const check = async () => {
      if (operation.current || disposed || checking) return;
      checking = true;
      try {
        const stored = await getPackage(active.row.id);
        if (!disposed && !operation.current && !samePackageVersion(stored, active.row)) {
          setActive(null);
          say("Pacote alterado em outra aba. Desbloqueie novamente para continuar.", true);
          await refreshList();
        }
      } catch {
        if (!disposed && !operation.current) {
          setActive(null);
          say("Não foi possível verificar o pacote local. Desbloqueie novamente.", true);
        }
      } finally { checking = false; }
    };
    const onMessage = (event: MessageEvent) => { if (event.data === active.row.id) void check(); };
    const instance = channel.current;
    instance?.addEventListener("message", onMessage);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    // BroadcastChannel is the fast path. A slow visible-tab fallback also detects
    // writes by older readers, without copying ciphertext into memory every second.
    const interval = window.setInterval(() => { if (!document.hidden) void check(); }, 30_000);
    void check();
    return () => {
      disposed = true;
      instance?.removeEventListener("message", onMessage);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(interval);
    };
  }, [active, busy, refreshList, say]);

  function report(error: unknown, fallback: string) {
    if (error instanceof OfflinePackageConflict) {
      setActive(null);
      void refreshList().catch(() => undefined);
    }
    say((error as Error).name === "QuotaExceededError"
      ? "Espaço insuficiente para gravar o pacote. A atualização não foi concluída."
      : (error as Error).message || fallback, true);
  }

  const resolveAsset = useMemo<AssetResolver | undefined>(() => {
    if (!active) return undefined;
    const allowed = new Set((active.packet.snapshot.assets ?? []).map((asset) => asset.assetId));
    return async (assetId: string) => {
      if (!allowed.has(assetId)) throw new Error("Imagem não disponível neste pacote.");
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
    if (!begin()) return;
    try {
      const session = await currentAccount();
      const localKey = await packageKey(session.accountId, id);
      await withPackageWrite(localKey, async () => {
        let previous: Active | null = null;
        try {
          const older = await getPackage(localKey);
          let salt = randomBytes(16);
          let key: CryptoKey;
          if (older) {
            const opened = await decryptPacket(older, secret);
            if (opened.packet.ownerAccountId !== session.accountId) throw new Error("Há um pacote associado a outra conta.");
            salt = older.salt;
            key = opened.key;
            previous = { row: older, packet: opened.packet, key };
          } else {
            key = await keyFor(secret, salt);
          }
          const snapshot = await latestSnapshot(id);
          if ((await currentAccount()).accountId !== session.accountId) throw new Error("A conta mudou durante o download. Tente novamente.");
          if (previous && !retainsReading(previous.packet.snapshot, snapshot) && !previous.packet.readingBlocked) {
            // Persist known permission/content changes before attempting media or quota checks.
            previous = await blockReading(previous);
            if (active?.row.id === previous.row.id) setActive(previous);
          }
          if (previous?.packet.pending.length) throw new Error("Sincronize o progresso pendente antes de atualizar este pacote.");
          const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
          if (estimate?.quota !== undefined && estimate.usage !== undefined && estimate.quota - estimate.usage < requiredBytes(snapshot)) {
            throw new Error("Espaço insuficiente neste dispositivo para baixar esta Jornada.");
          }
          const packet: OfflinePacket = { schemaVersion: snapshot.schemaVersion, localKey, ownerAccountId: session.accountId, snapshot, pending: [], pendingRevisions: {} };
          const staged = await stageMedia(snapshot, localKey, key, !!older);
          if ((await currentAccount()).accountId !== session.accountId) throw new Error("A conta mudou durante o download. Tente novamente.");
          const row = await encryptPacket(packet, key, salt);
          await commitSnapshot(row, snapshot.assets ?? [], staged, previous?.row);
          announce(row.id);
          if (active?.row.id === row.id) {
            setExpiredDeadline(expired(row) ? row.expiresAt : null);
            setActive({ row, packet, key });
          }
          form.reset();
          await refreshList();
          say("Jornada baixada e criptografada. Pode ser aberta sem internet neste navegador.");
        } catch (error) {
          if (!previous || !await handleManifestFailure(error, previous)) throw error;
        }
      });
    } catch (error) { report(error, "Download não concluído."); }
    finally { end(); }
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !begin()) return;
    const input = unlockInput.current;
    try {
      const row = await getPackage(selected.id);
      if (!row) throw new Error("Pacote não encontrado.");
      const { key, packet } = await decryptPacket(row, input?.value ?? "");
      if (input) input.value = "";
      setExpiredDeadline(expired(row) ? row.expiresAt : null);
      focusNext.current = "journey-title";
      setActive({ row, key, packet });
      setSelected(null);
      say(expired(row) ? "A leitura expirou; reconecte-se para atualizar." : "Pacote desbloqueado.");
    } catch (error) {
      focusNext.current = "unlock-secret";
      report(error, "Falha ao abrir pacote.");
    } finally { end(); }
  }

  function lock() {
    focusNext.current = active ? "unlock-" + active.row.id : "saved-title";
    setActive(null);
    say("Leitura bloqueada. Informe a senha offline para abrir novamente.");
  }

  async function remove(row: PackageRow) {
    if (operation.current || !confirm("Excluir o pacote e todas as conclusões pendentes neste dispositivo?") || !begin()) return;
    try {
      await withPackageWrite(row.id, () => deletePackage(row));
      announce(row.id);
      if (active?.row.id === row.id) setActive(null);
      focusNext.current = "saved-title";
      await refreshList();
      say("Pacote removido.");
    } catch (error) { report(error, "Falha ao remover pacote."); }
    finally { end(); }
  }

  async function save(next: Active): Promise<Active> {
    const row = await encryptPacket(next.packet, next.key, next.row.salt);
    await putPackage(row, next.row);
    announce(row.id);
    return { ...next, row };
  }

  async function blockReading(current: Active): Promise<Active> {
    try {
      if (current.packet.readingBlocked) {
        if (!samePackageVersion(await getPackage(current.row.id), current.row)) throw new OfflinePackageConflict();
        return current;
      }
      return await save({ ...current, packet: { ...current.packet, readingBlocked: true } });
    } catch (error) {
      // A failed write cannot promise persistent revocation. At least close this reader.
      setActive(null);
      throw error;
    }
  }

  async function handleManifestFailure(error: unknown, current: Active): Promise<boolean> {
    const { status: code, manifest } = error as HttpError;
    if (!manifest || ![403, 404, 409].includes(code ?? 0)) return false;
    try {
      if ((await currentAccount()).accountId !== current.packet.ownerAccountId) {
        setActive(null);
        throw new Error("A conta mudou. Reconecte-se com a conta que criou este pacote.");
      }
      if (code === 403 || code === 404) {
        await deletePackage(current.row);
        announce(current.row.id);
        setActive(null);
        await refreshList();
        const pending = current.packet.pending.length;
        say("Acesso offline revogado. O pacote foi removido deste dispositivo."
          + (pending ? ` ${pending} conclusão(ões) local(is) não foram sincronizadas; consulte o professor.` : ""), true);
      } else {
        const blocked = await blockReading(current);
        setActive(previous => previous?.row.id === blocked.row.id ? blocked : previous);
        say("Não há material liberado. Leitura bloqueada; conclusões pendentes preservadas neste dispositivo.", true);
      }
    } catch (failure) {
      setActive(null);
      report(failure, "Não foi possível aplicar a atualização local de permissões. Tente sincronizar novamente.");
    }
    return true;
  }

  async function complete(contentId: string) {
    if (!active || busy || expired(active.row) || active.packet.readingBlocked) return;
    const packet = queueCompletion(active.packet, contentId);
    if (packet === active.packet) return;
    if (!begin()) return;
    try {
      const saved = await withPackageWrite(active.row.id, () => save({ ...active, packet }));
      focusNext.current = "status";
      setActive(saved);
      await refreshList();
      say("Progresso salvo neste dispositivo. Sincronize quando estiver conectado.");
    } catch (error) { report(error, "Erro ao salvar localmente."); }
    finally { end(); }
  }

  async function discardPending(contentId: string) {
    if (!active || busy || !confirm("Remover apenas esta conclusão pendente local? O progresso já registrado no servidor não será alterado.")) return;
    if (!begin()) return;
    try {
      const saved = await withPackageWrite(active.row.id, () => save({ ...active, packet: removePending(active.packet, contentId) }));
      focusNext.current = "status";
      setActive(saved);
      say("Conclusão pendente removida deste dispositivo.");
    } catch (error) { report(error, "Falha ao remover pendência."); }
    finally { end(); }
  }

  async function sync() {
    if (!active || busy || !begin()) return;
    try {
      await withPackageWrite(active.row.id, async () => {
        let current = active;
        try {
          const session = await currentAccount();
          if (session.accountId !== current.packet.ownerAccountId) throw new Error("Conecte-se com a mesma conta que criou este download.");
          const id = current.packet.snapshot.journey.id;
          let latest = await latestSnapshot(id);
          if ((await currentAccount()).accountId !== session.accountId) throw new Error("A conta mudou durante a atualização.");
          // Once new permissions are known, do not keep rendering the old copy if
          // replay or media refresh fails. Persist the block until the new commit.
          current = await blockReading(current);
          setActive(current);
          // Never send legacy IDs, or pendings whose original revision differs from the
          // manifest. A conflict does not prevent unrelated eligible stages from syncing.
          let rejected = false;
          for (const contentId of [...current.packet.pending]) {
            if (!replayable(current.packet, latest, contentId)) continue;
            const revision = pendingRevision(current.packet, contentId)!;
            const csrfResponse = await fetch("/api/auth/csrf", { credentials: "include", cache: "no-store" });
            if (!csrfResponse.ok) throw new Error("Sua sessão expirou. Entre novamente para sincronizar.");
            const csrf = await csrfResponse.json() as { token: string };
            if ((await currentAccount()).accountId !== session.accountId) throw new Error("A conta mudou durante a sincronização.");
            if (!samePackageVersion(await getPackage(current.row.id), current.row)) throw new OfflinePackageConflict();
            const response = await fetch(`/api/student-account/study/offline/journeys/${encodeURIComponent(id)}/v3/contents/${encodeURIComponent(contentId)}/complete`, {
              method: "POST", credentials: "include", cache: "no-store",
              headers: { "X-XSRF-TOKEN": csrf.token, "Content-Type": "application/json" }, body: JSON.stringify({ revision }),
            });
            if (response.status === 409) { rejected = true; continue; }
            if (!response.ok) throw new Error(`Conclusão rejeitada pelo servidor (${response.status}). O progresso continua salvo localmente.`);
            // Save each acknowledged completion before attempting the next request.
            current = await save({ ...current, packet: removePending(current.packet, contentId) });
            setActive(current);
          }
          // Fresh authorization after replay; preserve the ORIGINAL revision map (legacy
          // pending IDs have no revision), not the current revision from the new manifest.
          latest = await latestSnapshot(id);
          const staged = await stageMedia(latest, current.row.id, current.key, true);
          if ((await currentAccount()).accountId !== session.accountId) throw new Error("A conta mudou durante a atualização. Tente novamente.");
          const packet: OfflinePacket = { ...current.packet, schemaVersion: 3, snapshot: latest,
            pendingRevisions: current.packet.pendingRevisions ?? {}, readingBlocked: false };
          const row = await encryptPacket(packet, current.key, current.row.salt);
          await commitSnapshot(row, latest.assets ?? [], staged, current.row);
          announce(row.id);
          current = { ...current, packet, row };
          setExpiredDeadline(expired(row) ? row.expiresAt : null);
          setActive(current);
          await refreshList();
          say(current.packet.pending.length
            ? "Pacote atualizado. Há conclusões pendentes não confirmadas; revise online ou remova-as explicitamente."
            : "Progresso sincronizado e pacote atualizado com as permissões atuais.", rejected || current.packet.pending.length > 0);
        } catch (error) {
          if (!await handleManifestFailure(error, current)) throw error;
        }
      });
    } catch (error) { report(error, "Não foi possível sincronizar."); }
    finally { end(); }
  }

  return (
    <div className={styles.page}>
      <a className="skip-link" href="#main">Pular para o conteúdo</a>
      <header className={styles.header}>
        <Link className={styles.brand} href="/learn/journeys" prefetch={false}>R · RAMUVI <span>LEARN</span></Link>
        <span className={styles.eyebrow}>Leitura offline</span>
      </header>
      <main id="main" tabIndex={-1} className={styles.main}>
        <h1>Suas Jornadas, mesmo sem conexão</h1>
        <p className={styles.lead}>Baixe apenas o que desejar enquanto estiver conectado. Para ler em outro momento, use a senha offline que você definiu. Os materiais não são públicos e não dependem de login enquanto estiver sem internet.</p>
        <div className={styles.note}>A leitura local expira em até 7 dias, pode ocupar espaço do dispositivo e não inclui vídeos, anexos ou páginas externas. Simuladores exigem conexão; materiais híbridos podem ser lidos, mas não concluídos offline. Imagens e diagramas do material são guardados criptografados junto com o texto. Em aparelhos compartilhados, não compartilhe sua senha offline. A revogação de acesso só pode ser verificada quando houver conexão.</div>
        <div id="status" tabIndex={-1} className={styles.status}>
          <div role="status" aria-atomic="true">{status.error ? "" : status.text}</div>
          <div role="alert" aria-atomic="true" className={styles.statusError}>{status.error ? status.text : ""}</div>
        </div>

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
            <h2 id="saved-title" tabIndex={-1}>Pacotes neste dispositivo</h2>
            <button type="button" className={styles.secondary} id="refresh"
              disabled={busy || listStatus === "loading" || !supported} onClick={() => void refreshList()}>Atualizar lista</button>
          </div>
          <p className={styles.muted}>Os nomes dos materiais permanecem criptografados até você informar a senha offline.</p>
          {listStatus === "ready" && hiddenOtherAccounts > 0 && <p className={styles.muted}>Mostrando apenas os pacotes da conta conectada.</p>}
          <div id="saved-list">
            {listStatus === "loading" ? <p role="status" className={styles.muted}>Consultando pacotes locais…</p>
              : listStatus === "error" ? <p role="alert" className={styles.statusError}>Não foi possível consultar os pacotes locais. {supported ? "Atualize a lista para tentar novamente." : "Armazenamento criptografado indisponível."}</p>
              : rows.length === 0 ? <p className={styles.muted} role="status">Nenhuma Jornada foi baixada neste dispositivo.</p> : rows.map((row, index) => (
              <div key={row.id} className={`${styles.stored} stored`}>
                <div>
                  <strong>Pacote offline {index + 1}</strong>
                  <small>{expired(row) ? "Validade expirada" : "Validade: " + new Date(row.expiresAt).toLocaleDateString("pt-BR")}</small>
                </div>
                <div>
                  <button id={"unlock-" + row.id} type="button" disabled={busy} onClick={() => { focusNext.current = "unlock-secret"; setSelected({ id: row.id, label: `Pacote ${index + 1}` }); }}>Desbloquear</button>
                  <button type="button" className={styles.secondary} disabled={busy} onClick={() => void remove(row)}>Remover</button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {selected && listStatus === "ready" && (
          <section id="unlock" className={styles.panel}>
            <h2>Desbloquear pacote local</h2>
            <p id="selected-package">{selected.label}</p>
            <form id="unlock-form" className={styles.form} onSubmit={(event) => void unlock(event)}>
              <label>Senha offline <input id="unlock-secret" ref={unlockInput} type="password" autoComplete="off" required /></label>
              <button type="submit" disabled={busy}>Abrir minha Jornada</button>
            </form>
          </section>
        )}

        {active && (
          <section id="reader" aria-labelledby="journey-title" className={styles.panel}>
            <div className={styles.head}>
              <div><span className={styles.eyebrow}>Cópia local</span><h2 id="journey-title" tabIndex={-1}>{active.packet.snapshot.journey.title}</h2></div>
              <button type="button" className={styles.secondary} id="lock" disabled={busy} onClick={lock}>Bloquear</button>
            </div>
            <p id="expires" className={styles.muted}>Válido até {new Date(active.row.expiresAt).toLocaleString("pt-BR")}. Permissões são conferidas ao reconectar.</p>
            <p id="pending" className={styles.muted}>{active.packet.pending.length
              ? `${active.packet.pending.length} conclusão(ões) aguardando sincronização.`
              : "Nenhuma conclusão pendente."}</p>
            <button type="button" id="sync" className={styles.secondary} disabled={busy} onClick={() => void sync()}>Sincronizar progresso e verificar atualizações</button>
            {active.packet.schemaVersion !== 3 && <p role="note" className={styles.warn}>
              Pacote antigo: leitura preservada. Atualize com conexão para registrar novas conclusões.
              Conclusões anteriores sem revisão exigem resolução online.
            </p>}
            {active.packet.pending.length > 0 &&
              <div className={styles.warn} role="region" aria-label="Conclusões que exigem revisão online">
                <p>Conclusões sem revisão verificável, alteradas ou não liberadas não serão enviadas automaticamente. Você pode revisar online ou remover uma pendência local.</p>
                <Link href={`/learn/journeys/${encodeURIComponent(active.packet.snapshot.journey.id)}`} prefetch={false}>Revisar Jornada online</Link>
                <ul>{active.packet.pending.map((id, index) =>
                  <li key={id}>{active.packet.snapshot.contents.find((item) => item.id === id)?.title ?? `Etapa não disponível ${index + 1}`}
                    {" "}<button type="button" className={styles.secondary} disabled={busy} aria-label={`Remover pendência local: ${active.packet.snapshot.contents.find((item) => item.id === id)?.title ?? `Etapa ${index + 1}`}`} onClick={() => void discardPending(id)}>Remover pendência local</button>
                  </li>)}</ul>
              </div>}
            <OfflineContents active={active} readingExpired={expiredDeadline === active.row.expiresAt} busy={busy} resolveAsset={resolveAsset} onComplete={(id) => void complete(id)} />
          </section>
        )}

        <footer className={styles.footer}><Link href="/learn/journeys" prefetch={false}>Voltar às Jornadas online</Link><span>Ramuvi · Dados armazenados somente neste navegador</span></footer>
      </main>
    </div>
  );
}

function OfflineContents({ active, readingExpired, busy, resolveAsset, onComplete }: {
  active: Active;
  readingExpired: boolean;
  busy: boolean;
  resolveAsset?: AssetResolver;
  onComplete: (contentId: string) => void;
}) {
  const { packet } = active;
  if (packet.readingBlocked) return <p role="status" className={styles.warn}>Leitura indisponível. Verifique as permissões online.</p>;
  if (readingExpired) return <p role="status" className={styles.warn}>O pacote expirou. Reconecte-se e atualize antes de continuar a leitura.</p>;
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
              const completed = content.state === "COMPLETED";
              const eligible = !!completionRevision(packet.snapshot, stage.id);
              const protection = content.copyProtected
                ? { onCopy: blockOutsideEditable, onCut: blockOutsideEditable, onContextMenu: blockOutsideEditable, onDragStart: blockOutsideEditable }
                : {};
              return (
                <article key={stage.id} className={`${styles.material} ${content.copyProtected ? styles.protected : ""}`} {...protection}>
                  <h4>{content.title}</h4>
                  {content.copyProtected && <p className={styles.muted}>Cópia desativada pelo professor. Não constitui proteção DRM.</p>}
                  {content.availability === "PARTIAL" && <p role="note" className={styles.warn}>Leitura parcial offline. Conecte-se para usar os simuladores e concluir esta etapa.</p>}
                  {content.availability === "ONLINE_ONLY" && <p role="note" className={styles.warn}>Esta etapa exige conexão.</p>}
                  {content.format === "MARKDOWN"
                    ? <div className={styles.body}>{/* v0.13.1: same Notion callout segmentation as Library/Learn (SegmentedMarkdown), kept
                       inline so the offline reader visibly renders through SafeMarkdown (ADR-0083). */}
                      {splitNotionAsides(content.body ?? "").map((segment, index) => segment.kind === "aside"
                        ? <aside key={index} className={styles.callout} aria-label="Destaque do conteúdo"><SafeMarkdown interactive={EMPTY_INTERACTIVE} resolveAsset={resolveAsset}>{segment.content}</SafeMarkdown></aside>
                        : <SafeMarkdown key={index} interactive={EMPTY_INTERACTIVE} resolveAsset={resolveAsset}>{segment.content}</SafeMarkdown>)}</div>
                    : <div className={styles.plain}>{content.body}</div>}
                  {content.sourceUrl && <p className={styles.muted}>Recurso externo complementar requer conexão.</p>}
                  <p className={styles.state}>{locallyDone ? "Conclusão pendente de sincronização." : completed ? "Concluído no servidor." : eligible ? "Pronto para estudar." : content.availability === "PARTIAL" ? "Conclusão somente online." : content.availability === "ONLINE_ONLY" ? "Disponível somente online." : "Conclusão requer atualização ou conexão."}</p>
                  {!completed && !locallyDone && eligible && <button type="button" disabled={busy} onClick={() => onComplete(stage.id)}>Concluir neste dispositivo</button>}
                </article>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
