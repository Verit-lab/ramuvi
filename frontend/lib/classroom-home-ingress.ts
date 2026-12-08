import type { JoinLinkStatus } from "./classroom-join-link-api";

/**
 * v0.14 I2 — estado da seção "Convidar alunos" na Home da turma.
 *
 * Regras (ADR-0074/R-08, PR #204/#205):
 * - "ativo" e "recuperável" são estados distintos: um convite ativo sem recuperação
 *   continua válido para quem já recebeu o link; a Home não sugere substituí-lo.
 * - Copiar/QR somente com o segredo efêmero recém-emitido nesta aba e com a mesma
 *   vigência informada pela API; a Home nunca revela nem emite link.
 * - Sem convite (ou expirado), o CTA leva à gestão para criar; matrículas existentes
 *   não são afetadas.
 */
export type HomeIngressLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; status: JoinLinkStatus };

export type HomeIngressShareLink = { url: string; expiresAt: string } | null;

export type HomeIngressTone = "neutral" | "info" | "warning" | "danger";

export type HomeIngressView = {
  message: string;
  detail: string | null;
  tone: HomeIngressTone;
  /** Copiar link e QR Code ficam disponíveis (segredo efêmero válido nesta aba). */
  canShare: boolean;
  /** Ação principal da seção; ambas abrem a gestão da turma, que emite e revoga. */
  primaryAction: "create" | "manage";
  retry: boolean;
  /** Pedidos reais vindos do status; null enquanto não há resposta da API. */
  pendingRequests: number | null;
};

const ENROLLMENTS_KEPT = "Alunos já vinculados não são afetados.";

export function homeIngressView(input: {
  classroomActive: boolean;
  load: HomeIngressLoad;
  shareLink: HomeIngressShareLink;
}): HomeIngressView {
  const { classroomActive, load, shareLink } = input;
  const status = load.kind === "ready" ? load.status : null;
  const pendingRequests = status ? status.pendingRequests : null;
  const base = { canShare: false, retry: false, pendingRequests };

  if (!classroomActive) {
    return { ...base, message: "Turma inativa.", detail: "Reative a turma para receber novos alunos.",
      tone: "neutral", primaryAction: "manage" };
  }
  if (load.kind === "loading") {
    return { ...base, message: "Consultando convite…", detail: null, tone: "neutral", primaryAction: "manage" };
  }
  if (load.kind === "error") {
    return { ...base, message: "Não foi possível consultar o convite.", detail: "Tente novamente em instantes.",
      tone: "danger", primaryAction: "manage", retry: true };
  }

  const current = load.status;
  if (current.active && !current.expired) {
    const canShare = Boolean(shareLink && current.expiresAt
      && Date.parse(shareLink.expiresAt) === Date.parse(current.expiresAt));
    if (canShare) {
      return { ...base, canShare, tone: "info", primaryAction: "manage",
        message: "Convite ativo e disponível nesta aba.",
        detail: "Copie o link ou mostre o QR Code agora; ele não fica salvo no navegador." };
    }
    if (current.recoverable === true) {
      return { ...base, tone: "info", primaryAction: "manage",
        message: "Convite ativo.",
        detail: "O link pode ser exibido novamente em Gerenciar convite." };
    }
    return { ...base, tone: "info", primaryAction: "manage",
      message: "Convite ativo.",
      detail: "O link continua válido para quem já o recebeu. Por segurança, ele não é exibido novamente." };
  }
  if (current.expired) {
    return { ...base, tone: "warning", primaryAction: "create",
      message: "Convite expirado.", detail: `Crie um novo convite para receber alunos. ${ENROLLMENTS_KEPT}` };
  }
  return { ...base, tone: "neutral", primaryAction: "create",
    message: "Nenhum convite ativo.", detail: `Crie um convite para receber novos alunos. ${ENROLLMENTS_KEPT}` };
}

export function pendingRequestsLabel(count: number): string {
  if (count === 0) return "Nenhum pedido aguardando.";
  return count === 1 ? "1 pedido aguardando aprovação" : `${count} pedidos aguardando aprovação`;
}
