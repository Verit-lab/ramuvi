import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { fetchParticipantActivities, startParticipantActivity } from "../lib/participant-submission-api";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test("student activities use the opaque participant token without teacher csrf", async () => {
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "http://localhost:8080/api/join/ABC123/activities");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("X-Participant-Token"), "participant-token");
    assert.equal(init?.credentials, "omit");
    return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  };
  assert.deepEqual(await fetchParticipantActivities("ABC123", "participant-token"), []);
});

test("student can start one activity through the participant route", async () => {
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "http://localhost:8080/api/join/ABC123/activities/act-1/start");
    assert.equal(init?.method, "POST");
    return new Response(JSON.stringify({ id: "act-1", title: "Projeto", questions: [], submissionId: "sub-1", submissionStatus: "IN_PROGRESS", items: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const activity = await startParticipantActivity("ABC123", "participant-token", "act-1");
  assert.equal(activity.submissionStatus, "IN_PROGRESS");
});

test("Arena runner adapter preserves every existing transport operation and scope", async () => {
  const { arenaActivityRunnerClient } = await import("../lib/activity-runner-client");
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  globalThis.fetch = async (input, init) => {
    assert.equal(init?.credentials, "omit");
    assert.equal(new Headers(init?.headers).get("X-Participant-Token"),"opaque");
    calls.push({path:new URL(String(input)).pathname,method:init?.method??"GET",body:init?.body?JSON.parse(String(init.body)):null});
    return calls.length===5?new Response(null,{status:204}):Response.json(calls.length===1?[]:{id:"activity"});
  };
  const runner=arenaActivityRunnerClient("AB/C","opaque");
  await runner.list();
  await runner.start("a");
  const answer={kind:"QUESTION_RESPONSE" as const,questionId:"q",position:0,content:{value:"resposta"}};
  await runner.saveItem("a","s","i",answer);
  await runner.submit("a","s");
  await runner.recordPaste("a","s","i",12);
  const base="/api/join/AB%2FC/activities";
  assert.deepEqual(calls,[
    {path:base,method:"GET",body:null},
    {path:base+"/a/start",method:"POST",body:null},
    {path:base+"/a/submissions/s/items/i",method:"PUT",body:answer},
    {path:base+"/a/submissions/s/submit",method:"POST",body:null},
    {path:base+"/a/submissions/s/evidence/paste",method:"POST",body:{itemId:"i",characterCount:12}},
  ]);
});
