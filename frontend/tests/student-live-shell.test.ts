import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const live = readFileSync(resolve(process.cwd(), "app/learn/live/page.tsx"), "utf8");
const home = readFileSync(resolve(process.cwd(), "app/learn/page.tsx"), "utf8");
const join = readFileSync(resolve(process.cwd(), "components/StudentJoinFlow.tsx"), "utf8");
const studyApi = readFileSync(resolve(process.cwd(), "lib/study-api.ts"), "utf8");

test("student live shell discovers sessions but keeps the public join runtime shared", () => {
  assert.match(studyApi, /\/api\/learn\/live/);
  assert.match(live, /fetchAllStudyLiveSessions/); // Guest mode only.
  assert.match(live, /fetchStudentOidcSession/);
  assert.match(live, /if \(access === "guest"\) return <GuestLivePage \/>/);
  assert.match(live, /<StudentJoinFlow embedded/);
  assert.match(join, /initialCode/);
  assert.match(join, /!embedded && !access && <div className="student-brand"/);
});

test("study home surfaces live context without turning journeys into live access", () => {
  assert.doesNotMatch(home, /fetchAllStudyLiveSessions/);
  assert.match(home, /<MemberLiveClasses \/>/);
  assert.match(home, /<MemberLiveClasses \/>/);
  assert.match(home, /Seu espaço de estudo/);
});
