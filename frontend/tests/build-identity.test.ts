import assert from "node:assert/strict";
import test from "node:test";
import { buildIdentity } from "../lib/build-identity";

test("build identity is version plus short SHA", () => {
  assert.equal(buildIdentity("0.12.7", "E770EC6BFC49623BD650E437A1902BD81D700E63"), "0.12.7+e770ec6bfc49");
  assert.equal(buildIdentity("0.12.7", "e770ec6"), "0.12.7+e770ec6");
});

test("anything that is not a version or a hex SHA never reaches the public meta tag", () => {
  assert.equal(buildIdentity(undefined, undefined), "unknown+unknown");
  assert.equal(buildIdentity("0.12.7", "unknown"), "0.12.7+unknown");
  assert.equal(buildIdentity("0.12.7", "ghp_secretTokenValue123"), "0.12.7+unknown");
  assert.equal(buildIdentity("0.12.7\"><script>", "e770ec6"), "unknown+e770ec6");
});
