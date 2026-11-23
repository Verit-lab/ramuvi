"use client";

import { useEffect, useState } from "react";
import {
  fetchJoinLinkCapabilities,
  fetchJoinLinkStatus,
  type JoinLinkStatus,
} from "@/lib/classroom-join-link-api";
import styles from "./ClassroomJoinQuickCard.module.css";

/**
 * Read-only classroom entrance summary.
 * All token generation, approval decisions, QR display and revocation live in
 * Gerenciar turma; the teacher's Home must not expose the enrollment form.
 * Active link tokens are hash-only server-side and cannot be recovered here.
 */
export function ClassroomJoinQuickCard({
  classroomId,
  onManage,
}: {
  classroomId: string;
  onManage: () => void;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [status, setStatus] = useState<JoinLinkStatus | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchJoinLinkCapabilities()
      .then(async ({ classroomJoinLinksEnabled }) => {
        if (!active) return;
        setAvailable(classroomJoinLinksEnabled);
        if (!classroomJoinLinksEnabled) return;
        const current = await fetchJoinLinkStatus(classroomId);
        if (active) setStatus(current);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [classroomId]);

  const activeLink = status?.active && !status.expired;
  const pending = status?.pendingRequests ?? 0;

  return (
    <section
      className={styles.card}
      aria-labelledby="classroom-join-quick-title"
      data-testid="classroom-join-quick-card"
    >
      <div className={styles.header}>
        <div>
          <span className="eyebrow accent">ALUNOS</span>
          <h3 id="classroom-join-quick-title">Ingresso na turma</h3>
        </div>
        <button type="button" className="button ghost small" onClick={onManage}>
          Gerenciar ingresso
        </button>
      </div>
      {error && (
        <p role="alert" className={styles.muted}>
          Não foi possível consultar o ingresso. Verifique em Gerenciar turma.
        </p>
      )}
      {available === null && !error && (
        <p role="status" className={styles.muted}>
          Consultando ingresso...
        </p>
      )}
      {available === false && <p className={styles.muted}>Ingresso por conta indisponível.</p>}
      {available && status && (
        <div className={styles.statusRow} data-testid="classroom-join-summary">
          <div className={styles.statusCopy}>
            <strong>
              {activeLink
                ? "Link de ingresso ativo"
                : status.active
                  ? "Link expirado"
                  : "Nenhum link de ingresso ativo"}
            </strong>
            <span className={styles.muted}>
              {activeLink && status.expiresAt
                ? `Válido até ${new Date(status.expiresAt).toLocaleDateString("pt-BR")}`
                : "Configure e compartilhe o ingresso em Gerenciar turma."}
            </span>
          </div>
          {pending > 0 && (
            <span className={styles.pending} role="status">
              {pending} {pending === 1 ? "pedido pendente" : "pedidos pendentes"}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
