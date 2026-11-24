import { useCallback, useEffect, useRef, useState } from "react";
import { type Notify } from "@/components/ui";
import {
  fetchJoinLinkCapabilities,
  fetchJoinLinkStatus,
  issueJoinLink,
  joinLinkUrl,
  JoinLinkRevealError,
  revealJoinLink,
  revokeJoinLink,
  setJoinLinkApproval,
  type JoinLinkCapabilities,
  type JoinLinkStatus,
} from "@/lib/classroom-join-link-api";
import { ClassroomJoinRequestQueue } from "./ClassroomJoinRequestQueue";
import { Modal } from "./ui";
import qrStyles from "./ClassroomJoinShareActions.module.css";
import { errorMessage } from "./format";

/**
 * ADR-0074. Rendered only when the backend capability is ON (same condition as the API).
 * The link URL lives only in component state right after generation. After a reload it can
 * be shown again only by an explicit "Recuperar link" (v0.12.4 R-08, POST reveal) and only
 * for links issued with recovery ON; legacy hash-only links require a new link. The current
 * tab may share it from the classroom header until reload or logout, with no browser persistence.
 */
export function ClassroomJoinLinkPanel({ classroomId, classroomActive, notify, shareUrl, onShareLinkIssued, onShareLinkRevoked }: {
  classroomId: string;
  classroomActive: boolean;
  notify: Notify;
  shareUrl: string | null;
  onShareLinkIssued: (url: string, expiresAt: string) => void;
  onShareLinkRevoked: () => void;
}) {
  const [capabilities, setCapabilities] = useState<JoinLinkCapabilities | null>(null);
  const [status, setStatus] = useState<JoinLinkStatus | null>(null);
  const [freshUrl, setFreshUrl] = useState<string | null>(shareUrl);
  // Derived, so a classroom switch or a new link never shows a stale "recovered" label.
  const [recoveredUrl, setRecoveredUrl] = useState<string | null>(null);
  const recovered = freshUrl !== null && freshUrl === recoveredUrl;
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [qrError, setQrError] = useState("");
  const [validDays, setValidDays] = useState(7);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<"replace" | "revoke" | null>(null);

  const refresh = useCallback(async () => {
    setStatus(await fetchJoinLinkStatus(classroomId));
  }, [classroomId]);

  // The parent may recreate notify on state changes. This must never erase a
  // newly issued one-time enrollment token. Only classroom changes reset it.
  const notifyRef = useRef(notify);
  useEffect(() => { notifyRef.current = notify; }, [notify]);
  useEffect(() => {
    let active = true;
    setFreshUrl(shareUrl);
    setRecoveredUrl(null);
    setQrImage(null);
    setQrError("");
    void fetchJoinLinkCapabilities()
      .then((value) => {
        if (!active) return;
        setCapabilities(value);
        if (value.classroomJoinLinksEnabled) void refresh().catch((error) => {
          if (active) notifyRef.current(errorMessage(error), "error");
        });
      })
      .catch((error) => { if (active) notifyRef.current(errorMessage(error), "error"); });
    return () => { active = false; };
  }, [classroomId, refresh]);

  // A settings navigation item must never point to an empty section when the
  // installation has not enabled classroom join links.
  if (!capabilities?.classroomJoinLinksEnabled) {
    return (
      <section className="classroom-settings-card" aria-labelledby="join-link-heading">
        <div className="classroom-settings-section-heading">
          <span className="eyebrow accent">PRIMEIRO ACESSO</span>
          <h3 id="join-link-heading">Ingresso de alunos</h3>
          <p>{capabilities === null
            ? "Verificando disponibilidade do ingresso por link…"
            : "O ingresso por link não está habilitado nesta instalação. As matrículas existentes continuam disponíveis na seção Alunos."}</p>
        </div>
      </section>
    );
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try { await action(); } catch (error) { notify(errorMessage(error), "error"); } finally { setBusy(false); }
  }

  const issueNew = () => run(async () => {
    const issued = await issueJoinLink(classroomId, validDays, requiresApproval);
    const url = joinLinkUrl(window.location.origin, issued);
    setFreshUrl(url);
    setRecoveredUrl(null);
    onShareLinkIssued(url, issued.expiresAt);
    setQrImage(null);
    setQrError("");
    await refresh();
    notify("Link gerado. Copie ou mostre o QR Code na gestão ou no início da turma enquanto esta aba estiver aberta.");
  });

  const generate = () => {
    if (busy) return;
    if (status?.active) { setConfirmation("replace"); return; }
    void issueNew();
  };

  // R-08: explicit action only; the secret stays in React state, never in storage.
  const recover = () => run(async () => {
    try {
      const revealed = await revealJoinLink(classroomId);
      const url = joinLinkUrl(window.location.origin, revealed);
      setFreshUrl(url);
      setRecoveredUrl(url);
      onShareLinkIssued(url, revealed.expiresAt);
      setQrImage(null);
      setQrError("");
      notify("Link recuperado. Ele fica visível só nesta aba até recarregar ou sair.");
    } catch (error) {
      if (error instanceof JoinLinkRevealError && error.code) await refresh().catch(() => undefined);
      throw error;
    }
  });

  const copy = async () => {
    if (!freshUrl) return;
    try {
      await navigator.clipboard.writeText(freshUrl);
      notify("Link copiado. Os alunos entram com Google e confirmam a turma.");
    } catch {
      notify("Não foi possível copiar automaticamente. Selecione o link e copie manualmente.", "error");
    }
  };

  const toggleQr = async () => {
    if (!freshUrl) return;
    if (qrImage) { setQrImage(null); return; }
    setQrError("");
    try {
      const { toDataURL } = await import("qrcode");
      setQrImage(await toDataURL(freshUrl, { width: 360, margin: 2, errorCorrectionLevel: "M" }));
    } catch {
      setQrError("Não foi possível gerar o QR Code. Compartilhe o link por texto.");
    }
  };

  const revoke = () => run(async () => {
    await revokeJoinLink(classroomId);
    onShareLinkRevoked();
    setFreshUrl(null);
    setRecoveredUrl(null);
    setQrImage(null);
    setQrError("");
    await refresh();
    notify("Link revogado. Matrículas e pedidos existentes foram preservados.");
  });

  const toggleApproval = () => run(async () => {
    setStatus(await setJoinLinkApproval(classroomId, !(status?.requiresApproval ?? false)));
  });

  const formatDate = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR") : "—";

  return (
    <section className="classroom-settings-card" aria-labelledby="join-link-heading">
      <div className="classroom-settings-section-heading">
        <span className="eyebrow accent">PRIMEIRO ACESSO</span>
        <h3 id="join-link-heading">Link de ingresso da turma</h3>
        <p>Os alunos abrem o link, entram com Google e confirmam a turma. O código administrativo da turma não dá acesso.
          O link expira, pode ser revogado e não libera Jornadas sozinho: isso depende do acesso a estudos abaixo.
          {capabilities.autoEmailLinkEnabled
            ? " Alunos que você já cadastrou nesta turma com o mesmo e-mail Google verificado recuperam o histórico automaticamente."
            : " Alunos já cadastrados chegam como pedido para você confirmar o vínculo."}</p>
      </div>

      {status?.active ? (
        <p role="status">{status.expired ? "Link expirado" : "Link ativo"} · válido até {formatDate(status.expiresAt)} ·
          {" "}{status.acceptedCount} ingresso(s){status.requiresApproval ? " · com aprovação" : ""}</p>
      ) : <p role="status">Nenhum link ativo. Convites individuais continuam disponíveis como exceção.</p>}

      {status?.active && !status.expired && !freshUrl && (status.recoverable
        ? <div className={qrStyles.actions}>
          <button type="button" className="button secondary" disabled={busy}
            onClick={() => { void recover(); }} data-testid="join-link-recover">Recuperar link</button>
        </div>
        : <p data-testid="join-link-not-recoverable">Este link não pode ser exibido novamente. Para compartilhar outra vez, gere um novo link.</p>)}

      {freshUrl && (
        <div className="stack-sm">
          <label htmlFor="fresh-join-link"><strong>{recovered
            ? "Link atual (visível só nesta aba)"
            : "Novo link (mostrado só agora)"}</strong></label>
          <input id="fresh-join-link" className="input" readOnly value={freshUrl} onFocus={(event) => event.target.select()} />
          <div className={qrStyles.actions}>
            <button type="button" className="button secondary" onClick={() => { void copy(); }}>Copiar link para alunos</button>
            <button type="button" className="button secondary" onClick={() => { void toggleQr(); }}
              aria-expanded={Boolean(qrImage)} aria-controls="manage-classroom-join-qr">
              {qrImage ? "Ocultar QR Code" : "Mostrar QR Code"}
            </button>
          </div>
          {qrError && <p role="alert">{qrError}</p>}
          {qrImage && <div id="manage-classroom-join-qr" className={qrStyles.qr}>
            {/* QR created locally; no token sent to third-party image services. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrImage} alt="QR Code de ingresso da turma" width={260} height={260} />
            <p>Mostre aos alunos ou compartilhe. O QR Code tem a mesma validade do link.</p>
          </div>}
        </div>
      )}

      <div className="stack-sm">
        <label>Validade
          <select className="select" value={validDays} disabled={busy} onChange={(event) => setValidDays(Number(event.target.value))}>
            {[1, 3, 7, 14, 30].map((days) => <option key={days} value={days}>{days} dia(s)</option>)}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={requiresApproval} disabled={busy} onChange={(event) => setRequiresApproval(event.target.checked)} />
          {" "}Exigir minha aprovação para alunos novos
        </label>
        <button type="button" className="button" disabled={busy || !classroomActive} onClick={() => { void generate(); }}>
          {status?.active ? "Gerar novo link (desativa o atual)" : "Gerar link de ingresso"}
        </button>
        {status?.active && <>
          <button type="button" className="button secondary" disabled={busy} onClick={() => { void toggleApproval(); }}>
            {status.requiresApproval ? "Dispensar aprovação neste link" : "Exigir aprovação neste link"}
          </button>
          <button type="button" className="button secondary" disabled={busy} onClick={() => setConfirmation("revoke")}>Revogar link</button>
        </>}
      </div>

      <Modal open={confirmation !== null} title={confirmation === "replace" ? "Substituir link de ingresso?" : "Revogar link de ingresso?"}
        onClose={() => { if (!busy) setConfirmation(null); }}>
        <div className="stack-sm">
          {confirmation === "replace" ? (
            <p>Gerar outro link revoga imediatamente o link ativo. Alunos que ainda não ingressaram precisarão receber o novo link. Matrículas existentes não serão alteradas.</p>
          ) : (
            <p>O link deixará de aceitar novos ingressos. Matrículas existentes e pedidos já registrados serão preservados.</p>
          )}
          <div className={qrStyles.actions}>
            <button type="button" className="button ghost" disabled={busy} onClick={() => setConfirmation(null)}>Cancelar</button>
            <button type="button" className="button primary" disabled={busy} onClick={() => {
              const action = confirmation;
              setConfirmation(null);
              if (action === "replace") void issueNew();
              if (action === "revoke") void revoke();
            }}>{confirmation === "replace" ? "Substituir link" : "Confirmar revogação"}</button>
          </div>
        </div>
      </Modal>

      {/* R-26: the same queue component used by the classroom Home and the Alunos tab. */}
      <ClassroomJoinRequestQueue
        key={classroomId}
        classroomId={classroomId}
        available
        notify={notify}
        onDecided={() => refresh().catch((error) => notify(errorMessage(error), "error"))}
        testId="classroom-join-requests-manage"
      />
    </section>
  );
}
