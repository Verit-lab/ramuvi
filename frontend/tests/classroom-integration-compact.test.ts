import assert from "node:assert/strict";
import test from "node:test";
import { classroomIntegrationCompactState, type ClassroomIntegrationSummaryItem } from "../lib/classroom-integrations";

test("compact integration attention outranks healthy connections, empty and errors stay distinct", () => {
  const healthy: ClassroomIntegrationSummaryItem = { classroomLinkId:"a", connectionId:"a", provider:"MICROSOFT_TEAMS", connectionName:"Teams", connectionStatus:"ACTIVE", externalClassroomId:"a", externalWebUrl:null, linkedStudents:0, mappedActivities:0 };
  const summary = { classroomId:"c", integrations:[healthy] };
  assert.equal(classroomIntegrationCompactState(true, null), "loading");
  assert.equal(classroomIntegrationCompactState(false, null), "unverified");
  assert.equal(classroomIntegrationCompactState(false, {...summary, integrations:[]}), "empty");
  assert.equal(classroomIntegrationCompactState(false, summary), "linked");
  for(const status of ["EXPIRED", "ERROR", null]) {
    const bad = {...healthy, connectionStatus:status};
    assert.equal(classroomIntegrationCompactState(false, {...summary, integrations:[healthy,bad]}), "attention");
    assert.equal(classroomIntegrationCompactState(false, {...summary, integrations:[bad,healthy]}), "attention");
  }
});
