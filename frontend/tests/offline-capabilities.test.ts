import assert from "node:assert/strict";
import test from "node:test";
import { supportsOfflineV3 } from "../lib/offline-capabilities";

test("offline capability requires explicit enablement and revision-bound v3 support", () => {
  assert.equal(supportsOfflineV3({enabled:true,schemaVersions:[2,3]}),true);
  for (const input of [null,{},false,{enabled:false,schemaVersions:[3]},{enabled:true,schemaVersions:[2]},{enabled:true,schemaVersions:["3"]},{enabled:true,schemaVersions:"3"},{enabled:"true",schemaVersions:[3]}]) {
    assert.equal(supportsOfflineV3(input),false);
  }
});
