"use client";

import { useEffect, useState } from "react";
import {
  fetchJoinLinkCapabilities,
  fetchJoinLinkStatus,
  issueJoinLink,
  joinLinkUrl,
  type JoinLinkStatus,
} from "@/lib/classroom-join-link-api";
import styles from "@/components/teacher/ClassroomJoinQuickCard.module.css";
import { ClassroomJoinRequestQueue } from "@/components/teacher/ClassroomJoinRequestQueue";

/** Primary classroom entrance. Tokens remain ephemeral and are never re-fetched from the API. */
export function ClassroomJoinQuickCard({
  classroomId,
  classroomName,
  classroomActive,
  onManage,
  onStudentsChanged,
}: {
  classroomId: string;
  classroomName: string;
  classroomActive: boolean;
  onManage: () => void;
  /** R-07: an inline approval enrolls a student; lets the Home refresh its roster. */
  onStudentsChanged?: () => void | Promise<void>;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [status, setStatus] = useState<JoinLinkStatus | null>(null);
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [validDays, setValidDays] = useState(7);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void fetchJoinLinkCapabilities()
      .then(async (capabilities) => {
        if (!active) return;
        setAvailable(capabilities.classroomJoinLinksEnabled);
        if (!capabilities.classroomJoinLinksEnabled) return;
        const current = await fetchJoinLinkStatus(classroomId);
        if (active) {
          setStatus(current);
          if (current.active) setRequiresApproval(current.requiresApproval);
        }
      })
      .catch(() => {
        if (active)
          setError("Não foi possível consultar o ingresso. Tente novamente ao abrir a turma.");
      });
    return () => {
      active = false;
    };
  }, [classroomId]);

  async function generate() {
    if (busy || !available || !classroomActive) return;
    if (
      (status?.active || freshUrl) &&
      !window.confirm(
        "Gerar um novo link revoga o link anterior. Alunos que já entraram permanecem matriculados. Continuar?",
      )
    )
      return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const issued = await issueJoinLink(classroomId, validDays, requiresApproval);
      // The only secret is the one-time POST response; never persist in localStorage or logs.
      setFreshUrl(joinLinkUrl(window.location.origin, issued));
      setQrImage(null);
      setFeedback(
        "Link gerado. Copie ou mostre o QR Code agora; depois de sair desta tela, ele não poderá ser recuperado.",
      );
      try {
        setStatus(await fetchJoinLinkStatus(classroomId));
      } catch {
        /* Link remains available for immediate copy even if status refresh fails. */
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gerar o link.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!freshUrl) return;
    setError("");
    try {
      await navigator.clipboard.writeText(freshUrl);
      setFeedback(
        "Link copiado. Compartilhe com os alunos; eles entrarão com uma conta verificada.",
      );
    } catch {
      setError(
        "Não foi possível copiar automaticamente. Selecione o campo do link e copie manualmente.",
      );
    }
  }

  async function toggleQr() {
    if (!freshUrl) return;
    if (qrImage) {
      setQrImage(null);
      return;
    }
    setError("");
    try {
      const { toDataURL } = await import("qrcode");
      const image = await toDataURL(freshUrl, { width: 360, margin: 2, errorCorrectionLevel: "M" });
      setQrImage(image);
    } catch {
      setError("Não foi possível gerar o QR Code neste navegador. Compartilhe o link por texto.");
    }
  }

  const activeLink = status?.active && !status.expired;
  const expiresAt = status?.expiresAt ? new Date(status.expiresAt).toLocaleString("pt-BR") : null;

  return (
    <section
      className={styles.card}
      aria-labelledby="classroom-join-quick-title"
      data-testid="classroom-join-quick-card"
    >
      <header className={styles.header}>
        <div>
          <span className="eyebrow accent">ALUNOS</span>
          <h3 id="classroom-join-quick-title">Ingresso na turma</h3>
          <p>
            Compartilhe o link para vincular a conta Google do aluno a esta turma. Não use o código
            da aula ao vivo nem a identificação interna da turma.
          </p>
        </div>
        <button type="button" className="button ghost" onClick={onManage}>
          Gerenciar ingresso e aprovações
          {status?.pendingRequests ? ` (${status.pendingRequests})` : ""}
        </button>
      </header>

      {available === null && !error && (
        <p role="status" className={styles.muted}>
          Verificando opções de ingresso...
        </p>
      )}
      {available === false && (
        <p role="status" className={styles.muted}>
          Ingresso por conta indisponível nesta instalação. O acesso ao vivo continua independente.
        </p>
      )}
      {available && (
        <>
          <div className={styles.statusRow}>
            <strong>
              {activeLink
                ? "Link de ingresso ativo"
                : status?.active
                  ? "Link expirado"
                  : "Nenhum link de ingresso ativo"}
            </strong>
            {activeLink && (
              <span className={styles.muted}>
                Válido até {expiresAt} · {status?.acceptedCount ?? 0} ingresso(s)
                {status?.requiresApproval ? " · com aprovação" : ""}
              </span>
            )}
          </div>
          {/* R-07: decide join requests here, without opening Gerenciar turma. */}
          <ClassroomJoinRequestQueue
            classroomId={classroomId}
            available={available}
            testId="classroom-home-join-requests"
            onDecided={async () => {
              try {
                setStatus(await fetchJoinLinkStatus(classroomId));
              } catch {
                /* The queue already reloaded; the counter catches up on the next visit. */
              }
              await onStudentsChanged?.();
            }}
          />
          <div className={styles.controls}>
            <label>
              Validade
              <select
                className="select"
                value={validDays}
                disabled={busy || !classroomActive}
                onChange={(e) => setValidDays(Number(e.target.value))}
              >
                {[1, 3, 7, 14, 30].map((days) => (
                  <option value={days} key={days}>
                    {days} dia(s)
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.checkbox}>
              <input
                type="checkbox"
                checked={requiresApproval}
                disabled={busy || !classroomActive}
                onChange={(e) => setRequiresApproval(e.target.checked)}
              />{" "}
              Exigir aprovação dos alunos
            </label>
            <button
              type="button"
              className="button primary"
              onClick={() => void generate()}
              disabled={busy || !classroomActive}
            >
              {busy
                ? "Gerando..."
                : status?.active || freshUrl
                  ? "Gerar novo link"
                  : "Gerar link de ingresso"}
            </button>
          </div>
          {activeLink && !freshUrl && (
            <p className={styles.muted}>
              Por segurança, o link atual não pode ser reexibido. Para compartilhar novamente, gere
              outro link. Isso revoga apenas o anterior.
            </p>
          )}
          {freshUrl && (
            <div className={styles.share}>
              <label htmlFor="classroom-quick-new-link">Link gerado (visível somente agora)</label>
              <input
                id="classroom-quick-new-link"
                className="input"
                readOnly
                value={freshUrl}
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className={styles.actions}>
                <button type="button" className="button secondary" onClick={() => void copy()}>
                  Copiar link
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => void toggleQr()}
                  aria-expanded={Boolean(qrImage)}
                >
                  {qrImage ? "Ocultar QR Code" : "Mostrar QR Code"}
                </button>
              </div>
              {qrImage && (
                <div className={styles.qr}>
                  {/* Generated locally, not fetched from an external service. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrImage}
                    alt={`QR Code de ingresso da turma ${classroomName}`}
                    width={260}
                    height={260}
                  />
                  <p>
                    Projete ou compartilhe este QR Code com os alunos. Ele tem a mesma validade do
                    link.
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {feedback && (
        <p role="status" className={styles.success}>
          {feedback}
        </p>
      )}
    </section>
  );
}
