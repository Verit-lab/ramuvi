import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { journeyStudyStatus, learnEmptyState, progressBarAttributes, shouldOpenStudyAfterJoin, studyCatalogRecovery, journeyDescription, journeyCardDescription, JOURNEY_STATUS_LABELS } from "../lib/learn-home-state";
import { StudyApiError } from "../lib/study-api";
import { AccountJourneysUnavailable, VerifiedStudyCatalogError } from "../lib/verified-study-api";
import { StudentAccountSessionUnavailable, joinResultMessage, type ClassroomJoinStatus, type StudentActiveClassroom, type StudentOidcSession } from "../lib/student-oidc-api";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const classroom = (name: string, studentStudyAccessEnabled: boolean): StudentActiveClassroom => ({
  enrollmentId: `e-${name}`, classroomId: `c-${name}`, classroomName: name, studentStudyAccessEnabled,
});
const linked: StudentOidcSession = { accountId: "a1", studentId: "s1", role: "STUDENT" };
const unlinked: StudentOidcSession = { accountId: "a1", studentId: null, role: "STUDENT" };

// ---- R-03: empty /learn explains blocked study access instead of "no Journeys" ----

test("R-03: turma com estudo bloqueado (flag OFF) informa o nome e não diz que não há Jornadas", () => {
  const state = learnEmptyState([classroom("9º A", false)]);
  assert.deepEqual(state, { kind: "study-blocked", blockedClassroomNames: ["9º A"], hasEnabledClassrooms: false });
});

test("R-03: mistura de turmas liberadas e bloqueadas prioriza o bloqueio e sinaliza as liberadas", () => {
  const state = learnEmptyState([classroom("A", true), classroom("B", false), classroom("C", false)]);
  assert.deepEqual(state, { kind: "study-blocked", blockedClassroomNames: ["B", "C"], hasEnabledClassrooms: true });
});

test("R-03: todas liberadas (flag ON) sem Jornadas, nenhuma turma, listagem indisponível e erro são distintos", () => {
  assert.equal(learnEmptyState([classroom("A", true)]).kind, "no-available-journeys");
  assert.equal(learnEmptyState([]).kind, "no-classrooms");
  assert.equal(learnEmptyState(null).kind, "unknown"); // rollout switch OFF / not ACCOUNT mode
  assert.equal(learnEmptyState(undefined).kind, "loading");
  // A failed API call must never be presented as "no Journeys".
  assert.equal(learnEmptyState([classroom("A", true)], true).kind, "unknown-error");
  assert.equal(learnEmptyState(undefined, true).kind, "unknown-error");
});

test("R-03: painel consulta turmas só em modo ACCOUNT, sem tokens DEVICE, e mantém MemberLiveClasses", () => {
  const home = read("app/learn/page.tsx");
  assert.match(home, /catalog\.mode !== "ACCOUNT"/);
  assert.match(home, /fetchStudentClassrooms\(\)/);
  assert.doesNotMatch(home, /studyDeviceClaims|studyToken/);
  assert.match(home, /<MemberLiveClasses \/>/);
  const empty = read("components/study/EmptyStudyState.tsx");
  assert.match(home, /<EmptyStudyState /);
  assert.match(read("app/learn/journeys/page.tsx"), /<EmptyStudyState /);
  assert.match(empty, /Acesso aos estudos ainda não liberado/);
  assert.match(empty, /Não foi possível verificar suas turmas/);
  // No claim about publication when the API only says the classroom is open.
  const allEnabled = home.slice(home.indexOf('case "no-available-journeys"'), home.indexOf('case "unknown":'));
  assert.doesNotMatch(allEnabled, /publicad/i);
});

// ---- R-13: no promise of a non-existent history merge ----

test("R-13: cadastro novo não promete unir histórico e descreve a situação real", () => {
  const statuses: ClassroomJoinStatus[] = ["JOINED_NEW_STUDENT", "LINKED_EXISTING_STUDENT", "JOINED", "ALREADY_MEMBER", "PENDING_APPROVAL"];
  for (const status of statuses) {
    for (const journeysAvailable of [true, false]) {
      assert.doesNotMatch(joinResultMessage({ status, classroomName: "T", journeysAvailable }), /unir|mesclar|juntar/i);
    }
  }
  const fresh = joinResultMessage({ status: "JOINED_NEW_STUDENT", classroomName: "T", journeysAvailable: true });
  assert.match(fresh, /cadastro novo, que começa sem histórico de participações anteriores/);
  assert.doesNotMatch(fresh, /pontuações/); // never hints at recovered XP
  assert.doesNotMatch(fresh, /avise o professor/); // no manual step that leads nowhere
});

// ---- R-24: accessible progress bar ----

test("R-24: barra de progresso expõe progressbar com min/max/now e rótulo", () => {
  assert.deepEqual(progressBarAttributes(42.4, "Progresso da jornada X"), {
    role: "progressbar", "aria-label": "Progresso da jornada X",
    "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": 42, "aria-valuetext": "42% concluído",
  });
  assert.equal(progressBarAttributes(140, "x")["aria-valuenow"], 100);
  assert.equal(progressBarAttributes(-3, "x")["aria-valuenow"], 0);
  assert.equal(progressBarAttributes(Number.NaN, "x")["aria-valuenow"], 0);
  const home = read("app/learn/page.tsx");
  assert.match(home, /className=\{styles\.progress\} \{\.\.\.currentProgress\}/);
  // aria-label on a role-less div is prohibited ARIA; it must not come back.
  assert.doesNotMatch(home, /styles\.progress\} aria-label=/);
});

// ---- R-11: effective join opens the study dashboard ----

test("R-11: ingresso efetivo com aluno vinculado abre o painel; pendente, erro ou sem vínculo não", () => {
  for (const status of ["JOINED", "JOINED_NEW_STUDENT", "LINKED_EXISTING_STUDENT", "ALREADY_MEMBER"] as const) {
    assert.equal(shouldOpenStudyAfterJoin({ status, classroomName: "T", journeysAvailable: false }, linked), true, status);
    assert.equal(shouldOpenStudyAfterJoin({ status, classroomName: "T", journeysAvailable: true }, unlinked), false, status);
    assert.equal(shouldOpenStudyAfterJoin({ status, classroomName: "T", journeysAvailable: true }, null), false, status);
  }
  assert.equal(shouldOpenStudyAfterJoin({ status: "PENDING_APPROVAL", classroomName: "T", journeysAvailable: true }, linked), false);
  assert.equal(shouldOpenStudyAfterJoin(null, linked), false); // accept failed
});

test("R-11: redirecionamento vai para /learn limpo, sem ?account=1, e só após confirmação", () => {
  const home = read("app/learn/page.tsx");
  const student = read("components/student/StudentAccountAccess.tsx");
  const handler = home.slice(home.indexOf("onJoinedStudy={"), home.indexOf("onLogout={"));
  assert.match(handler, /router\.replace\("\/learn"\)/);
  assert.match(handler, /setShowAccountAfterClaim\(false\)/);
  assert.doesNotMatch(handler, /account=1/);
  const confirm = student.slice(student.indexOf("async function confirmJoin"), student.indexOf("function openPastedLink"));
  assert.match(confirm, /shouldOpenStudyAfterJoin\(result, current\)/);
  assert.ok(confirm.indexOf("acceptClassroomLink(") < confirm.indexOf("onJoinedStudy("));
  // Accept must complete and the token must be discarded before a refresh can open the dashboard.
  const accepted = confirm.indexOf("acceptClassroomLink(");
  const cleared = confirm.indexOf("discardLink();");
  const redirected = confirm.indexOf("onJoinedStudy(");
  const readFailure = confirm.indexOf('setError("Seu ingresso foi registrado');
  assert.ok(accepted >= 0 && accepted < cleared && cleared < redirected && redirected < readFailure,
    "Apenas um POST confirmado pode abrir o painel; falhas no refresh não repetem o aceite");
  assert.equal((student.match(/acceptClassroomLink\(/g) ?? []).length, 1);
});

// ---- R-18: guest with captured invitation ----

test("R-18: visitante com convite capturado vê aviso curto sem nome da turma nem token", () => {
  const student = read("components/student/StudentAccountAccess.tsx");
  const guest = student.slice(student.indexOf(") : providers.length ? ("), student.indexOf("<nav aria-label=\"Provedores de identidade\""));
  assert.match(guest, /\{pendingLink && <p role="status"/);
  assert.match(guest, /Você recebeu um convite\. Entre com sua conta para continuar\./);
  assert.doesNotMatch(guest, /classroomName|linkPreview|\{pendingLink\}/);
  // Preview (which reveals the classroom) still requires a session.
  assert.match(student, /const accountKey = session\?\.accountId \?\? null/);
  assert.match(student, /if \(!accountKey \|\| !pendingLink\) return;[\s\S]*?void previewClassroomLink\(pendingLink\)/);
  assert.match(student, /previewRequest\.current === request && accountRef\.current === accountKey/);
});


test("I4a: status curricular considera início sem conclusão e preserva conclusão", () => {
  const summary = (started: boolean, percent: number) => ({ started, progress: { completedContents: percent, totalContents: 100, percent } });
  assert.equal(journeyStudyStatus(summary(false, 0)), "NEW");
  assert.equal(journeyStudyStatus(summary(true, 0)), "ACTIVE");
  assert.equal(journeyStudyStatus(summary(true, 43)), "ACTIVE");
  assert.equal(journeyStudyStatus(summary(false, 43)), "ACTIVE");
  assert.equal(journeyStudyStatus(summary(true, 100)), "DONE");
  assert.equal(journeyStudyStatus(summary(false, 100)), "DONE");
});

test("I4.R3: shared recovery distinguishes unavailable account from transport errors", () => {
  for (const error of [new StudentAccountSessionUnavailable(), new AccountJourneysUnavailable(),
    new VerifiedStudyCatalogError("Conta não autorizada",403), new StudyApiError("Vínculo inválido",401)]) {
    assert.deepEqual(studyCatalogRecovery(error), {accountRequired:true,message:error.message});
  }
  for (const error of [new Error("technical detail"),new VerifiedStudyCatalogError("Falha",503),new StudyApiError("Falha",429)]) {
    assert.deepEqual(studyCatalogRecovery(error),{accountRequired:false,message:"Confira sua conexão e tente novamente."});
  }
});
test("I4.R3: shared journey display preserves real status and suppresses import residues", () => {
  const item = {id:"j",title:"Git",description:"Git !972efa96-1a1a-4c99-bc3e-108135b83103.webp <aside>Consulta rápida.</aside>",progress:{completedContents:0,totalContents:2,percent:0},currentContentId:null,currentContentTitle:null,started:true,lastStudiedAt:null};
  assert.equal(journeyDescription(item),"Consulta rápida.");
  assert.equal(journeyDescription({...item,description:"Estrutura preservada a partir do Notion fornecido."}),"");
  assert.equal(journeyCardDescription(item),"Consulta rápida.");
  assert.equal(journeyCardDescription({...item,currentContentId:"c",currentContentTitle:"Commits"}),"Continuar: Commits");
  assert.equal(journeyCardDescription({...item,progress:{completedContents:2,totalContents:2,percent:100}}),"");
  assert.equal(JOURNEY_STATUS_LABELS[journeyStudyStatus(item)],"Em andamento");
});
