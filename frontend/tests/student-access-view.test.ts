import test from "node:test";
import assert from "node:assert/strict";
import {
  academicNameFor,
  joinPreviewCopy,
  refusedRequests,
  studentAccessView,
} from "../lib/student-access-view";
import {
  ClassroomLinkError,
  INVALID_JOIN_LINK_MESSAGE,
  joinLinkTokenFromInput,
  previewClassroomLink,
  rememberPendingJoinLink,
  type ClassroomLinkPreview,
  type OwnJoinRequest,
  type StudentOidcSession,
} from "../lib/student-oidc-api";

const TOKEN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const unlinked: StudentOidcSession = { accountId: "a1", studentId: null, role: "STUDENT" };
const linked: StudentOidcSession = { accountId: "a1", studentId: "s1", role: "STUDENT" };
const request = (status: OwnJoinRequest["status"], id = "r1", classroomName = "Turma A"): OwnJoinRequest =>
  ({ requestId: id, status, classroomName, createdAt: "2026-11-23T10:00:00Z", decidedAt: null });
const preview = (overrides: Partial<ClassroomLinkPreview> = {}): ClassroomLinkPreview => ({
  classroomName: "Turma A", expiresAt: "2026-12-01T00:00:00Z", requiresApproval: false,
  alreadyMember: false, pendingRequest: false, ...overrides,
});

// ---- R-10: one focused screen per state ----

test("R-10: visitante só vê login, mesmo com link capturado (a turma não é revelada antes da conta)", () => {
  assert.deepEqual(studentAccessView({ session: null, pendingLink: TOKEN, requests: [request("PENDING")], claimSucceeded: false }),
    { kind: "guest" });
});

test("R-10: link pendente tem precedência: o aluno confirma a turma antes de qualquer outra tela", () => {
  for (const session of [unlinked, linked]) {
    assert.equal(studentAccessView({ session, pendingLink: TOKEN, requests: [request("PENDING")], claimSucceeded: true }).kind,
      "confirm-join");
  }
});

test("R-10: pedido pendente vira tela própria; recusado ou aprovado não prende o aluno nela", () => {
  const view = studentAccessView({ session: unlinked, pendingLink: null,
    requests: [request("PENDING", "r1", "Turma A"), request("REJECTED", "r2", "Turma B")], claimSucceeded: false });
  assert.equal(view.kind, "request-pending");
  assert.deepEqual(view.kind === "request-pending" ? view.pending.map((item) => item.requestId) : [], ["r1"]);
  for (const status of ["REJECTED", "APPROVED"] as const) {
    assert.equal(studentAccessView({ session: unlinked, pendingLink: null, requests: [request(status)], claimSucceeded: false }).kind,
      "join-classroom");
  }
});

test("R-10: convite individual resgatado mostra o resultado antes do painel", () => {
  assert.equal(studentAccessView({ session: linked, pendingLink: null, requests: [], claimSucceeded: true }).kind, "joined");
});

test("pedidos recusados aparecem uma vez por turma, sem misturar pendentes ou aprovados", () => {
  const items = [request("REJECTED", "r3", "Turma B"), request("REJECTED", "r2", "Turma B"),
    request("PENDING", "r1", "Turma A"), request("APPROVED", "r4", "Turma C")];
  assert.deepEqual(refusedRequests(items).map((item) => item.requestId), ["r3"]);
});

// ---- R-12 / R-16: honest preview copy ----

test("R-12: sem aprovação explícita, a prévia não promete entrada imediata (pode virar pedido)", () => {
  const copy = joinPreviewCopy(preview());
  assert.equal(copy.headline, "Entrar na turma Turma A com esta conta?");
  assert.match(copy.detail, /Em alguns casos o professor precisa conferir/);
  assert.equal(copy.canConfirm, true);
  assert.equal(copy.confirmLabel, "Confirmar e entrar na turma");
});

test("R-12: aprovação exigida pelo link é dita de forma direta", () => {
  assert.match(joinPreviewCopy(preview({ requiresApproval: true })).detail, /O professor precisará aprovar seu ingresso\./);
});

test("R-16: recusa anterior com aprovação obrigatória impede POST que sempre falharia", () => {
  const copy = joinPreviewCopy(preview({ requiresApproval: true, previouslyRejected: true }));
  assert.equal(copy.tone, "warning");
  assert.match(copy.headline, /já recusou um pedido seu para a turma Turma A/);
  assert.match(copy.detail, /peça um novo link/);
  assert.equal(copy.canConfirm, false);
  assert.equal(copy.confirmLabel, "");
});

test("R-16: recusa anterior sem aprovação obrigatória permite apenas a tentativa que o backend decide", () => {
  const copy = joinPreviewCopy(preview({ requiresApproval: false, previouslyRejected: true }));
  assert.equal(copy.canConfirm, true);
  assert.equal(copy.confirmLabel, "Tentar entrar mesmo assim");
});

test("membro ou pedido já existente não oferecem nova confirmação (evita POST duplicado, R-25)", () => {
  assert.equal(joinPreviewCopy(preview({ alreadyMember: true, previouslyRejected: true })).canConfirm, false);
  assert.equal(joinPreviewCopy(preview({ pendingRequest: true })).canConfirm, false);
});

test("backend antigo sem previouslyRejected mantém a redação genérica", () => {
  const legacy = preview();
  delete (legacy as Partial<ClassroomLinkPreview>).previouslyRejected;
  assert.equal(joinPreviewCopy(legacy).tone, "info");
});

// ---- R-20: academic record vs provider profile ----

test("R-20: nome na turma vem só do cadastro acadêmico próprio; ausente não é inventado", () => {
  const base = { enrollmentId: "e", classroomId: "c", classroomName: "T", studentStudyAccessEnabled: true };
  assert.equal(academicNameFor({ ...base, academicName: "Carla Antiga", preferredName: "Carlinha" }), "Carlinha");
  assert.equal(academicNameFor({ ...base, academicName: "Carla Antiga", preferredName: "  " }), "Carla Antiga");
  assert.equal(academicNameFor({ ...base, academicName: null }), null);
  assert.equal(academicNameFor(base), null); // older backend: no field, no guess from Google name
});

// ---- link parsing and storage ----

test("link colado: aceita URL completa, código agrupado e recusa código administrativo", () => {
  assert.equal(joinLinkTokenFromInput(`https://ramuvi.example/learn?account=1#ingresso=${TOKEN.toLowerCase()}`), TOKEN);
  assert.equal(joinLinkTokenFromInput("abcd-efgh-ijkl-mnop-qrst-uvwx-yz23-4567"), TOKEN);
  assert.equal(joinLinkTokenFromInput(`https://ramuvi.example/learn#ingresso=${TOKEN}&x=1`), TOKEN);
  assert.equal(joinLinkTokenFromInput("TURMA2026"), null);
  assert.equal(joinLinkTokenFromInput("https://ramuvi.example/learn?account=1"), null);
});

test("link colado fica só no sessionStorage da aba, nunca no localStorage", () => {
  const session = new Map<string, string>();
  const local = new Map<string, string>();
  const store = (map: Map<string, string>) => ({
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  });
  (globalThis as unknown as { window: unknown }).window = { sessionStorage: store(session), localStorage: store(local) };
  assert.equal(rememberPendingJoinLink("TURMA2026"), false);
  assert.equal(session.size, 0);
  assert.equal(rememberPendingJoinLink(TOKEN.toLowerCase()), true);
  assert.deepEqual([...session.values()], [TOKEN]);
  assert.equal(local.size, 0);
  delete (globalThis as unknown as { window?: unknown }).window;
});

// ---- R-17: unusable link, same answer for unknown/expired/revoked ----

async function previewWith(status: number, body: unknown) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/auth/csrf")) return new Response(JSON.stringify({ token: "csrf" }), { status: 200 });
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  }) as typeof fetch;
  try {
    await previewClassroomLink(TOKEN);
    return null;
  } catch (caught) {
    return caught;
  } finally {
    globalThis.fetch = original;
  }
}

test("R-17: link inválido, expirado ou revogado recebe a mesma mensagem e pede novo link", async () => {
  const failure = await previewWith(400, { message: "Link de ingresso inválido, expirado ou revogado. Peça um novo link ao professor." });
  assert.ok(failure instanceof ClassroomLinkError);
  assert.equal(failure.kind, "invalid");
  assert.equal(failure.retryable, false);
  assert.equal(failure.message, INVALID_JOIN_LINK_MESSAGE);
  assert.match(failure.message, /Peça um novo link ao professor/);
  // A different HTTP 400 (e.g. a constraint violation) must not be falsely
  // classified as an invalid/expired link, nor expose the backend detail.
  const other = await previewWith(400, { message: "Violação de unicidade interna: token xyz" });
  assert.ok(other instanceof ClassroomLinkError);
  assert.equal(other.kind, "refused");
  assert.match(other.message, /Fale com o professor/);
  assert.doesNotMatch(other.message, /xyz/);
});

test("recusa do professor (409) usa a decisão da própria conta; rede e 5xx permitem tentar de novo", async () => {
  const refused = await previewWith(409, { message: "O professor recusou seu pedido para este link. Fale com ele ou peça um novo link." });
  assert.ok(refused instanceof ClassroomLinkError);
  assert.equal(refused.kind, "refused");
  assert.match(refused.message, /recusou seu pedido/);
  const server = await previewWith(503, undefined);
  assert.ok(server instanceof ClassroomLinkError);
  assert.equal(server.retryable, true);
  const session = await previewWith(401, undefined);
  assert.ok(session instanceof ClassroomLinkError);
  assert.equal(session.kind, "session");
});
