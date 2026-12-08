import { test } from "node:test";
import assert from "node:assert/strict";
import { availabilityInstant } from "../lib/activity-availability-api";

test("R5d: optional local dates become explicit UTC instants",()=>{
  assert.equal(availabilityInstant(""),null);
  assert.equal(availabilityInstant("2026-12-10T18:00"),new Date(2026,11,10,18,0).toISOString());
  for(const bad of ["not-a-date","2026-02-30T18:00","2026-12-10T25:00","2026-12-10T18:00Z"]){
    assert.throws(()=>availabilityInstant(bad));
  }
});
