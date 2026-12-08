import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  captureJoinLinkFromLocation,
  clearPendingJoinLink,
  joinResultMessage,
  normalizeJoinLinkToken,
} from "../lib/student-oidc-api";
import { JoinLinkRevealError, joinLinkUrl, revealJoinLink } from "../lib/classroom-join-link-api";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const TOKEN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function fakeWindow(hash: string) {
  const storage = new Map<string, string>();
  const replaced: string[] = [];
  (globalThis as unknown as { window: unknown }).window = {
    location: { hash, pathname: "/learn", search: "?account=1" },
    history: { replaceState: (_: unknown, __: string, url: string) => replaced.push(url) },
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  };
  return { storage, replaced };
}

test("o token do link aceita grupos, minúsculas e espaços, e rejeita o código administrativo", () => {
  assert.equal(normalizeJoinLinkToken("abcd-efgh ijkl-mnop-qrst-uvwx-yz23-4567"), TOKEN);
  assert.equal(normalizeJoinLinkToken("TURMA2026"), null);
  assert.equal(normalizeJoinLinkToken(TOKEN + "A"), null);
  assert.equal(normalizeJoinLinkToken("ABCDEFGHIJKLMNOPQRSTUVWXYZ234561"), null); // 1 is not base32
});

test("o fragmento #ingresso sai da barra de endereço e fica só na aba até ser usado", () => {
  const { storage, replaced } = fakeWindow("#ingresso=" + TOKEN.toLowerCase());
  assert.equal(captureJoinLinkFromLocation(), TOKEN);
  assert.deepEqual(replaced, ["/learn?account=1"]);
  assert.equal([...storage.values()][0], TOKEN);
  clearPendingJoinLink();
  assert.equal(storage.size, 0);
  const invalid = fakeWindow("#ingresso=TURMA2026");
  assert.equal(captureJoinLinkFromLocation(), null);
  assert.equal(invalid.storage.size, 0);
});

test("mensagens não prometem Jornadas bloqueadas nem XP sem prova", () => {
  const blocked = joinResultMessage({ status: "JOINED_NEW_STUDENT", classroomName: "T", journeysAvailable: false });
  assert.match(blocked, /quando o professor liberar o acesso a estudos/);
  assert.doesNotMatch(blocked, /pontuações e progresso/);
  assert.match(joinResultMessage({ status: "LINKED_EXISTING_STUDENT", classroomName: "T", journeysAvailable: true }),
    /pontuações e progresso/);
  const pending = joinResultMessage({ status: "PENDING_APPROVAL", classroomName: "T", journeysAvailable: true });
  assert.match(pending, /Nenhum cadastro foi criado ou vinculado/);
  assert.doesNotMatch(pending, /Jornadas publicadas/);
});

test("o link compartilhado carrega o segredo apenas no fragmento", () => {
  const url = new URL(joinLinkUrl("https://ramuvi.example", {
    token: TOKEN, path: "/learn?account=1#ingresso=" + TOKEN, expiresAt: "", requiresApproval: false,
  }));
  assert.equal(url.search, "?account=1");
  assert.equal(url.hash, "#ingresso=" + TOKEN);
});

test("UI: confirmação explícita, retry, convite como exceção e sem classrooms.code", () => {
  const student = read("components/student/StudentAccountAccess.tsx") + read("components/student/StudentJoinForms.tsx");
  assert.match(read("lib/student-access-view.ts"), /Confirmar e entrar na turma/);
  assert.match(student, /Tentar novamente/);
  assert.match(student, /Tenho um convite individual do professor/);
  assert.doesNotMatch(student, /classCode|joinStudentClassroom/);
  // Preview runs automatically; accept only from the confirm button.
  assert.equal((student.match(/acceptClassroomLink\(/g) ?? []).length, 1);
  const api = read("lib/student-oidc-api.ts");
  assert.match(api, /body: JSON\.stringify\(\{ token \}\)/);
  assert.doesNotMatch(api, /classrooms\/join/);
  const teacher = read("components/teacher/ClassroomJoinLinkPanel.tsx");
  assert.match(teacher, /classroomJoinLinksEnabled/);
  assert.match(teacher, /mostrado só agora/);
  assert.doesNotMatch(teacher, /localStorage|sessionStorage/);
  assert.doesNotMatch(read("components/teacher/ClassroomManagementPage.tsx"), /selfEnrollment|classCode/);
});

test("Home mostra o estado do convite; gestão continua a controlar emissão e revogação", () => {
  const home = read("components/teacher/ClassroomHome.tsx");
  const quick = read("components/teacher/ClassroomJoinShareActions.tsx");
  const manage = read("components/teacher/ClassroomJoinLinkPanel.tsx");
  const app = read("components/ArenaApp.tsx");
  assert.match(home, /Identificação interna da turma/);
  const ingress = read("components/teacher/ClassroomHomeIngress.tsx");
  assert.match(home, /ClassroomHomeIngress/);
  assert.match(ingress, /ClassroomJoinShareActions/);
  assert.match(ingress, /fetchJoinLinkCapabilities/);
  assert.match(ingress, /fetchJoinLinkStatus/);
  // v0.14 I2: mensagens em lib/classroom-home-ingress.ts (ver classroom-home-ingress.test.ts).
  assert.match(read("lib/classroom-home-ingress.ts"), /O link continua válido para quem já o recebeu/);
  assert.match(ingress, /view\.canShare && shareLink/);
  assert.doesNotMatch(ingress, /issueJoinLink|revokeJoinLink|revealJoinLink|localStorage|sessionStorage/);
  assert.match(home, /<footer className=\{classroomHomeStyles.managementFooter\}/);
  assert.doesNotMatch(home, /joinCard|classroom-join-quick-card/);
  assert.match(quick, /Copiar link/);
  assert.match(quick, /QR Code/);
  assert.match(quick, /fetchJoinLinkStatus\(/);
  assert.match(quick, /<Modal open=\{open\}/);
  assert.doesNotMatch(quick, /issueJoinLink|revokeJoinLink|setJoinLinkApproval|ClassroomJoinRequestQueue|validDays|requiresApproval/);
  assert.doesNotMatch(quick, /(?:window\.)?(?:localStorage|sessionStorage)\.(?:setItem|getItem)/);
  assert.match(manage, /issueJoinLink\(/);
  assert.match(manage, /ClassroomJoinRequestQueue/);
  assert.match(manage, /onShareLinkIssued/);
  assert.match(manage, /onShareLinkRevoked/);
  assert.match(app, /setRecentJoinShare\(/);
  assert.match(app, /setRecentJoinShare\(null\)/);
  assert.doesNotMatch(manage, /(?:window\.)?(?:localStorage|sessionStorage)\.(?:setItem|getItem)/);
});

test("I2: fila única de decisões em Gerenciar turma, Alunos e diálogo da Home", () => {
  const queue = read("components/teacher/ClassroomJoinRequestQueue.tsx");
  const users = [
    "components/teacher/ClassroomJoinLinkPanel.tsx",
    "components/teacher/StudentsView.tsx",
    "components/teacher/ClassroomHomeIngress.tsx",
  ];
  for (const file of users) {
    const source = read(file);
    assert.match(source, /<ClassroomJoinRequestQueue/, file);
    assert.doesNotMatch(source, /approveJoinRequest|rejectJoinRequest|fetchJoinReviewQueue/, file);
  }
  assert.doesNotMatch(
    read("components/teacher/ClassroomJoinShareActions.tsx"),
    /<ClassroomJoinRequestQueue/,
  );
  assert.match(queue, /joinApprovalDecision\(request, choice\[request\.requestId\]\)/);
  assert.doesNotMatch(queue, /localStorage|sessionStorage|issueJoinLink|joinLinkUrl/);
});

test("Jornadas: nenhum formulário de nome/matrícula para liberar estudo", () => {
  const page = read("app/learn/journeys/page.tsx");
  assert.doesNotMatch(page, /bootstrapJourneyRedemption|Matrícula, e-mail ou nome/);
  assert.doesNotMatch(read("lib/study-api.ts"), /redeem\/bootstrap/);
});

// ------------------------------------------------------------- v0.12.4 R-08

type Call = { url: string; init?: RequestInit };
function stubFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/api/auth/csrf")) {
      return new Response(JSON.stringify({ token: "csrf-reveal" }), { status: 200 });
    }
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return calls;
}

test("R-08: recuperar link usa POST com CSRF, sem cache e sem segredo na URL", async () => {
  const calls = stubFetch(200, {
    linkId: "l1", token: TOKEN, path: "/learn?account=1#ingresso=" + TOKEN,
    expiresAt: "2026-12-01T00:00:00Z", requiresApproval: false,
  });
  const revealed = await revealJoinLink("room/1");
  assert.equal(revealed.token, TOKEN);
  const reveal = calls.find((call) => call.url.includes("/join-link/reveal"));
  assert.ok(reveal);
  assert.equal(reveal.url, "http://localhost:8080/api/classrooms/room%2F1/join-link/reveal");
  assert.equal(reveal.init?.method, "POST");
  assert.equal(reveal.init?.cache, "no-store");
  assert.equal(reveal.init?.referrerPolicy, "no-referrer");
  assert.equal(new Headers(reveal.init?.headers).get("X-XSRF-TOKEN"), "csrf-reveal");
  assert.equal(reveal.init?.body, undefined);
  for (const call of calls) assert.doesNotMatch(call.url, new RegExp(TOKEN));
});

test("R-08: links legados, expirados ou sem link viram recusa tipada orientando novo link", async () => {
  const cases: [number, unknown, string | null][] = [
    [409, { code: "NOT_RECOVERABLE", message: "Gere um novo link para compartilhar." }, "NOT_RECOVERABLE"],
    [409, { code: "CLASSROOM_INACTIVE", message: "Reative a turma." }, "CLASSROOM_INACTIVE"],
    [410, { code: "EXPIRED", message: "O link expirou." }, "EXPIRED"],
    [404, { code: "NO_ACTIVE_LINK" }, "NO_ACTIVE_LINK"],
    [409, { code: "INVENTED" }, "NOT_RECOVERABLE"],
    [500, { message: "boom" }, null],
    [403, {}, null],
  ];
  for (const [status, body, code] of cases) {
    stubFetch(status, body);
    await assert.rejects(revealJoinLink("room"), (error: unknown) => {
      assert.ok(error instanceof JoinLinkRevealError, String(status));
      assert.equal(error.code, code, String(status));
      if (code) assert.doesNotMatch(error.message, /boom/);
      return true;
    });
  }
});

test("R-08: resposta adulterada nunca é aceita como link", async () => {
  stubFetch(200, { token: "TURMA2026", path: "/learn?account=1#ingresso=TURMA2026", expiresAt: "", requiresApproval: false });
  await assert.rejects(revealJoinLink("room"), /link de ingresso inválido/);
  stubFetch(200, { token: TOKEN, path: "https://evil.example/#ingresso=" + TOKEN, expiresAt: "", requiresApproval: false });
  await assert.rejects(revealJoinLink("room"), /link de ingresso inválido/);
});

test("R-08 UI: recuperar só por ação explícita na gestão; Home não revela; nada persiste", () => {
  const manage = read("components/teacher/ClassroomJoinLinkPanel.tsx");
  const quick = read("components/teacher/ClassroomJoinShareActions.tsx");
  const home = read("components/teacher/ClassroomHome.tsx");
  assert.match(manage, /Recuperar link/);
  assert.equal((manage.match(/revealJoinLink\(/g) ?? []).length, 1);
  assert.match(manage, /const recover = \(\) => run\(/);
  assert.match(manage, /onClick=\{\(\) => \{ void recover\(\); \}\}/);
  assert.match(manage, /gere um novo link/);
  for (const source of [quick, home]) {
    assert.doesNotMatch(source, /revealJoinLink|join-link\/reveal/);
  }
  for (const source of [manage, quick, read("lib/classroom-join-link-api.ts")]) {
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie/);
    assert.doesNotMatch(source, /api\.qrserver|chart\.googleapis|quickchart/);
  }
  assert.match(manage, /import\("qrcode"\)/);
});
