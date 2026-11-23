"use client";

import { useState } from "react";
import { fetchJoinLinkStatus } from "@/lib/classroom-join-link-api";
import { Modal } from "./ui";
import styles from "./ClassroomJoinShareActions.module.css";

/**
 * Two share actions only, integrated in the classroom's existing hero header.
 * A token is shared only in the current authenticated teacher's React memory;
 * it is never written to storage or recovered from a hash-only status endpoint.
 */
export function ClassroomJoinShareActions({
  classroomId,
  shareUrl,
  expiresAt,
  onUnavailable,
  notify,
}: {
  classroomId: string;
  shareUrl: string | null;
  expiresAt: string | null;
  onUnavailable: () => void;
  notify: (message: string, tone?: "info" | "error") => void;
}) {
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const url = shareUrl ?? "";
  const expiry = expiresAt ?? "";
  if (!url || !expiry) return null;

  async function verifyActive(): Promise<boolean> {
    try {
      const status = await fetchJoinLinkStatus(classroomId);
      if (
        !status.active ||
        status.expired ||
        Date.parse(status.expiresAt ?? "") !== Date.parse(expiry) ||
        Date.parse(expiry) <= Date.now()
      ) {
        onUnavailable();
        setOpen(false);
        notify("O link não está mais disponível. Gere outro em Gerenciar turma.", "error");
        return false;
      }
      return true;
    } catch {
      notify("Não foi possível verificar o link. Tente novamente.", "error");
      return false;
    }
  }

  async function copy() {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await verifyActive())) return;
      await navigator.clipboard.writeText(url);
      notify("Link copiado.");
    } catch {
      notify("Não foi possível copiar o link. Verifique a permissão do navegador.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function showQr() {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await verifyActive())) return;
      const { toDataURL } = await import("qrcode");
      setQrImage(await toDataURL(url, { width: 360, margin: 2, errorCorrectionLevel: "M" }));
      setOpen(true);
    } catch {
      notify("Não foi possível gerar o QR Code neste dispositivo.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        className={styles.actions}
        role="group"
        aria-label="Compartilhar ingresso da turma"
        data-testid="classroom-home-share-actions"
      >
        <button
          type="button"
          className="button ghost small"
          onClick={() => void copy()}
          disabled={busy}
        >
          Copiar link
        </button>
        <button
          type="button"
          className="button ghost small"
          onClick={() => void showQr()}
          disabled={busy}
        >
          QR Code
        </button>
      </div>
      <Modal open={open} title="QR Code de ingresso" onClose={() => setOpen(false)}>
        {qrImage && (
          <div className={styles.qr}>
            {/* O código é gerado localmente, sem serviço externo. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrImage} alt="QR Code de ingresso da turma" width={260} height={260} />
            <p>Apresente este QR Code aos alunos para ingressarem na turma.</p>
          </div>
        )}
      </Modal>
    </>
  );
}
