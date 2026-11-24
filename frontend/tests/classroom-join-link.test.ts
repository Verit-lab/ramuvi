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
import { joinLinkUrl } from "../lib/classroom-join-link-api";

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

test("Home oferece somente compartilhar via dois atalhos, sem card; gestão controla o ingresso", () => {
  const home = read("components/teacher/ClassroomHome.tsx");
  const quick = read("components/teacher/ClassroomJoinShareActions.tsx");
  const manage = read("components/teacher/ClassroomJoinLinkPanel.tsx");
  const app = read("components/ArenaApp.tsx");
  assert.match(home, /Identificação interna da turma/);
  assert.match(home, /ClassroomJoinShareActions/);
  assert.match(home, /<div className=\{classroomHomeStyles.headerActions\}>/);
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

test("R-26: fila única de decisões em Gerenciar turma e Alunos; Home não exibe pedidos", () => {
  const queue = read("components/teacher/ClassroomJoinRequestQueue.tsx");
  const users = [
    "components/teacher/ClassroomJoinLinkPanel.tsx",
    "components/teacher/StudentsView.tsx",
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
