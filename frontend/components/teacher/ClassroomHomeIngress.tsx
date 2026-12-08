"use client";

import { useEffect, useState } from "react";
import styles from "@/components/ClassroomHome.module.css";
import type { Notify } from "@/components/ui";
import { fetchJoinLinkCapabilities, fetchJoinLinkStatus, type JoinLinkStatus } from "@/lib/classroom-join-link-api";
import { homeIngressView, pendingRequestsLabel } from "@/lib/classroom-home-ingress";
import { ClassroomJoinShareActions } from "./ClassroomJoinShareActions";
import { ClassroomJoinRequestQueue } from "./ClassroomJoinRequestQueue";
import { Modal } from "./ui";

type IngressState =
  | { kind: "loading" }
  | { kind: "disabled" }
  | { kind: "error" }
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
  const view = homeIngressView({ classroomActive, load: state, shareLink });
  const pending = view.pendingRequests;

  return (
    <section className={styles.ingressCard} aria-label="Ingresso de alunos" data-testid="classroom-home-ingress" data-tone={view.tone}>
      <div className={styles.ingressRow}>
        <div className={styles.ingressCopy}>
          <h3>Convidar alunos</h3>
          <div role="status" className={styles.ingressStatus}>
            <p className={styles.ingressMessage} data-tone={view.tone}>{view.message}</p>
            {view.detail && <p className={styles.ingressDetail}>{view.detail}</p>}
          </div>
        </div>
        <div className={styles.ingressActions}>
          {view.retry && <button type="button" className="button ghost small" onClick={refresh}>Tentar novamente</button>}
          {view.canShare && shareLink && <ClassroomJoinShareActions
            classroomId={classroomId}
            shareUrl={shareLink.url}
            expiresAt={shareLink.expiresAt}
            onUnavailable={() => { onShareLinkUnavailable(); refresh(); }}
            notify={notify}
          />}
          {view.primaryAction === "create"
            ? <button type="button" className="button primary small" onClick={onManage}>Criar convite</button>
            : <button type="button" className="button ghost small" onClick={onManage}>Gerenciar convite</button>}
        </div>
      </div>
      {pending !== null && <div className={styles.ingressPending}>
        <span role="status" className={pending > 0 ? styles.pendingCount : undefined}>{pendingRequestsLabel(pending)}</span>
        {pending > 0 && <button type="button" className="button secondary small" onClick={() => setReviewOpen(true)}>Analisar pedidos</button>}
        <button type="button" className="button ghost small" onClick={refresh}>Atualizar ingresso</button>
      </div>}
      <Modal open={reviewOpen} title="Pedidos de ingresso" size="large" onClose={() => { setReviewOpen(false); refresh(); }}>
        <ClassroomJoinRequestQueue classroomId={classroomId} available={true} notify={notify}
          testId="classroom-home-join-requests" onDecided={async () => { refresh(); await onDecided(); }} />
      </Modal>
    </section>
  );
}
