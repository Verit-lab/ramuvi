"use client";

import { useEffect, useState } from "react";
import styles from "@/components/ClassroomHome.module.css";
import type { Notify } from "@/components/ui";
import { fetchJoinLinkCapabilities, fetchJoinLinkStatus, type JoinLinkStatus } from "@/lib/classroom-join-link-api";
import { ClassroomJoinShareActions } from "./ClassroomJoinShareActions";
import { ClassroomJoinRequestQueue } from "./ClassroomJoinRequestQueue";
import { Modal } from "./ui";

type IngressState =
  | { kind: "loading" | "disabled" | "error" }
  | { kind: "ready"; status: JoinLinkStatus };

export function ClassroomHomeIngress({ classroomId, classroomActive, shareLink, onShareLinkUnavailable, onManage, onDecided, notify }: {
  classroomId: string;
  classroomActive: boolean;
  shareLink: { url: string; expiresAt: string } | null;
  onShareLinkUnavailable: () => void;
  onManage: () => void;
  onDecided: () => Promise<void>;
  notify: Notify;
}) {
  const [state, setState] = useState<IngressState>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const capability = await fetchJoinLinkCapabilities();
        if (!active) return;
        if (!capability.classroomJoinLinksEnabled) {
          setState({ kind: "disabled" });
          return;
        }
        const status = await fetchJoinLinkStatus(classroomId);
        if (active) setState({ kind: "ready", status });
      } catch {
        if (active) setState({ kind: "error" });
      }
    })();
    return () => { active = false; };
  }, [classroomId, revision]);

  function refresh() {
    setRevision((value) => value + 1);
  }

  if (state.kind === "disabled") return null;
  const status = state.kind === "ready" ? state.status : null;
  const activeLink = classroomActive && Boolean(status?.active && !status.expired);
  const canShare = activeLink && Boolean(shareLink && status?.expiresAt
    && Date.parse(shareLink.expiresAt) === Date.parse(status.expiresAt));
  const invitationMessage = !classroomActive ? "Turma inativa."
    : state.kind === "loading" ? "Consultando convite…"
    : state.kind === "error" ? "Não foi possível consultar o convite."
    : activeLink ? canShare ? "Convite ativo e disponível nesta aba."
      : status?.recoverable ? "Convite ativo. Recupere o link na gestão da turma."
      : "Convite ativo. O link não pode ser exibido novamente; gere outro somente se necessário."
    : status?.expired ? "Convite expirado." : "Nenhum convite ativo.";

  return (
    <section className={styles.ingressCard} aria-label="Ingresso de alunos" data-testid="classroom-home-ingress">
      <div className={styles.ingressRow}>
        <div className={styles.ingressCopy}>
          <h3>Convidar alunos</h3>
          <p role="status">{invitationMessage}</p>
        </div>
        <div className={styles.ingressActions}>
          {state.kind === "error" && <button type="button" className="button ghost small" onClick={refresh}>Tentar novamente</button>}
          {canShare && shareLink && <ClassroomJoinShareActions
            classroomId={classroomId}
            shareUrl={shareLink.url}
            expiresAt={shareLink.expiresAt}
            onUnavailable={() => { onShareLinkUnavailable(); refresh(); }}
            notify={notify}
          />}
          <button type="button" className="button ghost small" onClick={onManage}>Gerenciar convite</button>
        </div>
      </div>
      {status && <div className={styles.ingressPending}>
        <span role="status">{status.pendingRequests === 0 ? "Nenhum pedido aguardando."
          : status.pendingRequests === 1 ? "1 pedido aguardando aprovação"
          : `${status.pendingRequests} pedidos aguardando aprovação`}</span>
        {status.pendingRequests > 0 && <button type="button" className="button secondary small" onClick={() => setReviewOpen(true)}>Analisar pedidos</button>}
        <button type="button" className="button ghost small" onClick={refresh}>Atualizar ingresso</button>
      </div>}
      <Modal open={reviewOpen} title="Pedidos de ingresso" size="large" onClose={() => { setReviewOpen(false); refresh(); }}>
        <ClassroomJoinRequestQueue classroomId={classroomId} available={true} notify={notify}
          testId="classroom-home-join-requests" onDecided={async () => { refresh(); await onDecided(); }} />
      </Modal>
    </section>
  );
}
