import { test } from "node:test";
import assert from "node:assert/strict";
import { matchingTeam, TEAM_COLORS, TEAM_SHAPES, type SessionTeam } from "../lib/session-teams-api";
const team: SessionTeam = {id:"t1",name:"Cometas",colorKey:"petroleo",shapeKey:"circulo",position:0,studentIds:["a","b"]};
test("identidade é vinculada à composição persistida, não ao índice",()=>{
  assert.equal(matchingTeam([team],["b","a"])?.id,"t1");
  assert.equal(matchingTeam([team],["a"]),undefined);
  assert.equal(matchingTeam([team],["a","c"]),undefined);
  assert.equal(matchingTeam([team],["a","a"]),undefined);
  assert.equal(matchingTeam([],["a","b"]),undefined);
});
test("vocabulário fechado de cor e forma",()=>{
  assert.equal(TEAM_COLORS.length,6);assert.equal(TEAM_SHAPES.length,6);
});
