import assert from "node:assert/strict";
import test from "node:test";
import { fetchStudentCapabilities, STUDENT_CAPABILITIES_OFF } from "../lib/student-capabilities-api";

function respondWith(bodies: Array<{ liveMemberJoin: boolean; personalLibrary: boolean } | number>) {
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    const next = bodies[Math.min(calls.length - 1, bodies.length - 1)];
    if (typeof next === "number") return new Response(null, { status: next });
    return new Response(JSON.stringify(next), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return calls;
}

test("concurrent mounts share one capabilities request", async () => {
  const calls = respondWith([{ liveMemberJoin: true, personalLibrary: false }]);
  const [shell, live] = await Promise.all([fetchStudentCapabilities(), fetchStudentCapabilities()]);
  assert.equal(calls.length, 1);
  assert.deepEqual(shell, { liveMemberJoin: true, personalLibrary: false, submissionHistory: false, asyncActivityCatalog: false });
  assert.deepEqual(live, shell);
});

test("nothing is cached after the request settles (account switch / sign-out ask again)", async () => {
  const calls = respondWith([{ liveMemberJoin: true, personalLibrary: true }, 401]);
  assert.deepEqual(await fetchStudentCapabilities(), { liveMemberJoin: true, personalLibrary: true, submissionHistory: false, asyncActivityCatalog: false });
  assert.deepEqual(await fetchStudentCapabilities(), STUDENT_CAPABILITIES_OFF);
  assert.equal(calls.length, 2);
});

test("network failure means OFF and does not poison the next request", async () => {
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  assert.deepEqual(await fetchStudentCapabilities(), STUDENT_CAPABILITIES_OFF);
  respondWith([{ liveMemberJoin: false, personalLibrary: true }]);
  assert.deepEqual(await fetchStudentCapabilities(), { liveMemberJoin: false, personalLibrary: true, submissionHistory: false, asyncActivityCatalog: false });
});
