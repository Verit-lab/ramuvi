import test from "node:test";
import assert from "node:assert/strict";
import {
  createJoinRequestPoller,
  hasPendingJoinRequest,
  joinRequestTransitions,
  JOIN_REQUEST_POLL_INTERVAL_MS,
  type PollTimers,
  type VisibilitySource,
} from "../lib/join-request-polling";
import { joinApprovalDecision } from "../lib/classroom-join-link-api";
import type { OwnJoinRequest } from "../lib/student-oidc-api";

const request = (requestId: string, status: OwnJoinRequest["status"], classroomName = "Turma A"): OwnJoinRequest => ({
  requestId, status, classroomName, createdAt: "2026-11-23T10:00:00Z", decidedAt: status === "PENDING" ? null : "2026-11-23T10:05:00Z",
});

/** Manual clock: only the latest scheduled callback matters (the poller keeps at most one). */
function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; callback: () => void }>();
  const timers: PollTimers = {
    setTimeout(callback, ms) { const id = nextId++; pending.set(id, { at: now + ms, callback }); return id; },
    clearTimeout(handle) { pending.delete(handle as number); },
    now: () => now,
  };
  return {
    timers,
    scheduled: () => pending.size,
    async advance(ms: number) {
      now += ms;
      for (const [id, entry] of [...pending]) {
        if (entry.at <= now) { pending.delete(id); entry.callback(); }
      }
      await flush();
    },
  };
}

function fakeVisibility(initial = true) {
  let visible = initial;
  const listeners = new Set<() => void>();
  const source: VisibilitySource = {
    isVisible: () => visible,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
  return {
    source,
    listeners: () => listeners.size,
    set(value: boolean) { visible = value; for (const listener of [...listeners]) listener(); },
    /** focus + visibilitychange arriving together. */
    fireTwice() { for (const listener of [...listeners]) { listener(); listener(); } },
  };
}

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

test("hasPendingJoinRequest e transições só por requestId que estava PENDING", () => {
  assert.equal(hasPendingJoinRequest([request("r1", "REJECTED")]), false);
  assert.equal(hasPendingJoinRequest([request("r1", "PENDING")]), true);
  assert.equal(hasPendingJoinRequest(null), false);
  const previous = [request("r1", "PENDING"), request("r2", "PENDING"), request("old", "REJECTED")];
  const next = [request("r1", "APPROVED"), request("r2", "REJECTED"), request("old", "REJECTED"), request("new", "APPROVED")];
  const { approved, rejected } = joinRequestTransitions(previous, next);
  assert.deepEqual(approved.map((item) => item.requestId), ["r1"]);
  assert.deepEqual(rejected.map((item) => item.requestId), ["r2"]);
  // A request missing from the answer is not a decision.
  assert.deepEqual(joinRequestTransitions(previous, []), { approved: [], rejected: [] });
});

test("poller consulta no intervalo enquanto visível e nunca em aba oculta", async () => {
  const clock = fakeTimers();
  const page = fakeVisibility(true);
  let loads = 0;
  const results: OwnJoinRequest[][] = [];
  const poller = createJoinRequestPoller({
    load: async () => { loads++; return [request("r1", "PENDING")]; },
    onResult: (items) => results.push(items),
    visibility: page.source, timers: clock.timers,
  });
  poller.start();
  assert.equal(loads, 0, "start does not duplicate the initial load done by the page");
  await clock.advance(JOIN_REQUEST_POLL_INTERVAL_MS);
  assert.equal(loads, 1);
  assert.ok(JOIN_REQUEST_POLL_INTERVAL_MS >= 20_000 && JOIN_REQUEST_POLL_INTERVAL_MS <= 30_000);

  page.set(false);
  assert.equal(clock.scheduled(), 0, "hidden tab keeps no timer");
  await clock.advance(JOIN_REQUEST_POLL_INTERVAL_MS * 5);
  assert.equal(loads, 1);

  page.set(true); // returning to the tab refreshes immediately
  await flush();
  assert.equal(loads, 2);
  assert.equal(results.length, 2);
  poller.stop();
});

test("foco + visibilitychange juntos e consulta em andamento não duplicam rede", async () => {
  const clock = fakeTimers();
  const page = fakeVisibility(true);
  const inFlight = deferred<OwnJoinRequest[]>();
  let loads = 0;
  const poller = createJoinRequestPoller({
    load: () => { loads++; return inFlight.promise; },
    onResult: () => {}, visibility: page.source, timers: clock.timers,
  });
  poller.start();
  page.fireTwice();
  await flush();
  assert.equal(loads, 1);
  poller.refreshNow();
  page.fireTwice();
  assert.equal(clock.scheduled(), 0, "no timer runs in parallel with the in-flight request");
  assert.equal(loads, 1, "no second request while the first is pending");
  inFlight.resolve([request("r1", "PENDING")]);
  await flush();
  assert.equal(clock.scheduled(), 1, "next tick is scheduled only after completion");
  poller.refreshNow(); // within the min gap after the last request started
  await flush();
  assert.equal(loads, 1);
  await clock.advance(JOIN_REQUEST_POLL_INTERVAL_MS);
  assert.equal(loads, 2, "regular interval resumes");
  poller.stop();
});

test("falha de rede não é decisão e o polling continua; stop ignora resposta tardia", async () => {
  const clock = fakeTimers();
  const page = fakeVisibility(true);
  const results: OwnJoinRequest[][] = [];
  const errors: unknown[] = [];
  let fail = true;
  const late = deferred<OwnJoinRequest[]>();
  let useLate = false;
  const poller = createJoinRequestPoller({
    load: async () => {
      if (useLate) return late.promise;
      if (fail) throw new TypeError("Failed to fetch");
      return [request("r1", "APPROVED")];
    },
    onResult: (items) => results.push(items),
    onError: (error) => errors.push(error),
    visibility: page.source, timers: clock.timers,
  });
  poller.start();
  await clock.advance(JOIN_REQUEST_POLL_INTERVAL_MS);
  assert.equal(results.length, 0, "a failure produces no result");
  assert.equal(errors.length, 1);
  assert.equal(clock.scheduled(), 1, "still polling after a transient failure");
  fail = false;
  await clock.advance(JOIN_REQUEST_POLL_INTERVAL_MS);
  assert.equal(results.length, 1);

  useLate = true;
  await clock.advance(JOIN_REQUEST_POLL_INTERVAL_MS);
  poller.stop(); // logout / unmount / account switch
  late.resolve([request("r1", "REJECTED")]);
  await flush();
  assert.equal(results.length, 1, "late answer after stop is ignored");
  assert.equal(clock.scheduled(), 0);
  assert.equal(page.listeners(), 0, "listeners removed on stop");
});

test("decisão de aprovação: escolha explícita > e-mail do backend > cadastro novo; nunca por nome", () => {
  assert.deepEqual(joinApprovalDecision({ emailMatchStudentId: null }, undefined), { mode: "CREATE_NEW" });
  assert.deepEqual(joinApprovalDecision({ emailMatchStudentId: "s-mail" }, undefined), { mode: "LINK_EXISTING", studentId: "s-mail" });
  assert.deepEqual(joinApprovalDecision({ emailMatchStudentId: "s-mail" }, ""), { mode: "CREATE_NEW" });
  assert.deepEqual(joinApprovalDecision({ emailMatchStudentId: null }, "s-chosen"), { mode: "LINK_EXISTING", studentId: "s-chosen" });
});
