import assert from "node:assert/strict";
import test from "node:test";
import { approvedEmbeddingOrigin, buildExperimentalShell, interactiveShellHeaders } from "../lib/interactive-sandbox-profile";

test("profile denies network framing and rejects ambiguous or non-HTTPS embedding origins", () => {
  const headers = interactiveShellHeaders("https://ramuvi.example");
  assert.match(headers["Content-Security-Policy"], /frame-src 'none'/);
  assert.match(headers["Content-Security-Policy"], /connect-src 'none'/);
  assert.match(headers["Content-Security-Policy"], /frame-ancestors https:\/\/ramuvi\.example$/);
  assert.doesNotMatch(headers["Content-Security-Policy"], /allow-same-origin|unsafe-eval/);
  for (const origin of ["http://ramuvi.example", "https://example.test/path", "https://a:b@example.test", "https://example.test; script-src *", "https://example.test\n", "null", "*", "http://localhost:1234"])
    assert.throws(() => approvedEmbeddingOrigin(origin));
  assert.equal(approvedEmbeddingOrigin("http://localhost:1234", true), "http://localhost:1234");
});

test("shell builder encodes untrusted text within the attribute without emitting executable outer markup", () => {
  const output = buildExperimentalShell('"><script>alert("synthetic")</script><p>&lt;</p>');
  assert.equal((output.match(/<iframe/g) ?? []).length, 1);
  assert.doesNotMatch(output, /<script>/);
  assert.match(output, /&quot;&gt;&lt;script&gt;/);
  assert.match(output, /&amp;lt;/);
  assert.throws(() => buildExperimentalShell(" "));
  assert.throws(() => buildExperimentalShell("x".repeat(512 * 1024 + 1)));
  assert.throws(() => buildExperimentalShell("a\0b"));
});
