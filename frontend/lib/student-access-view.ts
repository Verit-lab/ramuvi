import type { ClassroomLinkPreview, OwnJoinRequest, StudentActiveClassroom, StudentOidcSession } from "./student-oidc-api";

/**
 * R-10: the /learn entry shows ONE focused task at a time instead of a single card that
 * mixes login, identity, classrooms, requests, link entry and invitations.
 * Account management lives in /learn/conta, inside the study shell (R-19/R-20).
 *
 * Precedence follows what the student just did, never adding a step to the happy path:
 *   guest → (Google) → confirm-join → dashboard
 *   confirm-join → request-pending (when the teacher must approve) → dashboard
 */
export type StudentAccessView =
  /** Not signed in: provider buttons only (plus a short notice when a link was captured). */
  | { kind: "guest" }
  /** A join link is waiting for explicit confirmation (ADR-0074). */
  | { kind: "confirm-join" }
  /** Individual invitation redeemed: confirm the result, then open the dashboard. */
  | { kind: "joined" }
  /** At least one request waits for the teacher; refreshed automatically (R-06). */
  | { kind: "request-pending"; pending: OwnJoinRequest[] }
  /** Signed in without an effective classroom: paste the link (invitation as exception). */
  | { kind: "join-classroom" };

export function studentAccessView(input: {
  session: StudentOidcSession | null;
  pendingLink: string | null;
  requests: readonly OwnJoinRequest[];
  claimSucceeded: boolean;
}): StudentAccessView {
  if (!input.session) return { kind: "guest" };
  if (input.pendingLink) return { kind: "confirm-join" };
  if (input.claimSucceeded) return { kind: "joined" };
  const pending = input.requests.filter((item) => item.status === "PENDING");
  if (pending.length > 0) return { kind: "request-pending", pending };
  return { kind: "join-classroom" };
}

/** Requests the teacher refused, newest first, without duplicates per classroom name. */
export function refusedRequests(requests: readonly OwnJoinRequest[]): OwnJoinRequest[] {
  const seen = new Set<string>();
  return requests.filter((item) => {
    if (item.status !== "REJECTED" || seen.has(item.classroomName)) return false;
    seen.add(item.classroomName);
    return true;
  });
}

/**
 * R-12/R-16: honest copy for the link preview. The backend only tells this account about its
 * own previous refusal and about the link's explicit approval setting; it never discloses
 * whether the roster would turn the join into a POSSIBLE_DUPLICATE request. So the generic
 * case says the join MAY need approval instead of promising an immediate entry.
 */
export type JoinPreviewCopy = {
  tone: "info" | "warning";
  headline: string;
  detail: string;
  canConfirm: boolean;
  confirmLabel: string;
};

export function joinPreviewCopy(preview: ClassroomLinkPreview): JoinPreviewCopy {
  const name = preview.classroomName;
  if (preview.alreadyMember) {
    return { tone: "info", headline: `Você já participa da turma ${name}.`,
      detail: "Nada precisa ser confirmado.", canConfirm: false, confirmLabel: "" };
  }
  if (preview.pendingRequest) {
    return { tone: "info", headline: `Seu pedido para a turma ${name} já está com o professor.`,
      detail: "Nada foi vinculado ainda. Esta página avisa quando ele responder.", canConfirm: false, confirmLabel: "" };
  }
  if (preview.previouslyRejected) {
    return { tone: "warning", headline: `O professor já recusou um pedido seu para a turma ${name} por este link.`,
      detail: preview.requiresApproval
        ? "Este link exige aprovação e seu pedido anterior já foi recusado. Fale com o professor ou peça um novo link."
        : "Se o seu cadastro precisar de aprovação, um novo pedido não será reenviado. Fale com o professor ou peça outro link.",
      canConfirm: !preview.requiresApproval,
      confirmLabel: preview.requiresApproval ? "" : "Tentar entrar mesmo assim" };
  }
  if (preview.requiresApproval) {
    return { tone: "info", headline: `Entrar na turma ${name} com esta conta?`,
      detail: "O professor precisará aprovar seu ingresso. Você acompanha o pedido por aqui.",
      canConfirm: true, confirmLabel: "Confirmar e entrar na turma" };
  }
  return { tone: "info", headline: `Entrar na turma ${name} com esta conta?`,
    detail: "Em alguns casos o professor precisa conferir seu cadastro antes; se isso acontecer, você verá o pedido aqui.",
    canConfirm: true, confirmLabel: "Confirmar e entrar na turma" };
}

/**
 * R-20: the name a classroom knows the student by, separate from the provider profile.
 * Returns null when the backend does not send it (older version) or the teacher-side name is pending.
 */
export function academicNameFor(classroom: StudentActiveClassroom): string | null {
  const preferred = classroom.preferredName?.trim();
  if (preferred) return preferred;
  const name = classroom.academicName?.trim();
  return name || null;
}
