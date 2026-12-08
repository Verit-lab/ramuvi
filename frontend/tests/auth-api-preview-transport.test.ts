import assert from "node:assert/strict";
import test from "node:test";
import { apiFetch, resolveApiTransport } from "../lib/auth-api";

const ORIGIN = "https://preview.example.test";

test("default omit is unchanged when preview flag is off", () => {
  assert.deepEqual(resolveApiTransport(ORIGIN, "/api/join/abc", "omit", false, ORIGIN), {
    url: `${ORIGIN}/api/join/abc`,
    credentials: "omit",
  });
});

test("include is never rewritten even with preview enabled", () => {
  assert.deepEqual(resolveApiTransport(ORIGIN, "/api/learn/x", "include", true, ORIGIN), {
    url: `${ORIGIN}/api/learn/x`,
    credentials: "include",
  });
});

test("same-origin opt-in rewrites allowed prefixes to preview-anonymous with same-origin", () => {
  for (const prefix of ["join", "learn", "projector"]) {
    assert.deepEqual(resolveApiTransport(ORIGIN, `/api/${prefix}/s-1/state`, "omit", true, ORIGIN), {
      url: `${ORIGIN}/api/preview-anonymous/${prefix}/s-1/state`,
      credentials: "same-origin",
    });
  }
});

test("query string is preserved", () => {
  assert.equal(
    resolveApiTransport(ORIGIN, "/api/learn/units?lesson=a%2Fb&x=1", "omit", true, ORIGIN).url,
    `${ORIGIN}/api/preview-anonymous/learn/units?lesson=a%2Fb&x=1`,
  );
});

test("cross-origin API base is not rewritten", () => {
  assert.deepEqual(resolveApiTransport("https://api.other.test", "/api/join/abc", "omit", true, ORIGIN), {
    url: "https://api.other.test/api/join/abc",
    credentials: "omit",
  });
});

test("unknown routes and unsafe paths are not rewritten", () => {
  for (const path of [
    "/api/auth/me",
    "/api/joinx/abc",
    "/api/join",
    "/api/join/../auth/me",
    "/api/join/./x",
    "/api/join/%2e%2e/auth",
    "/api/join/a%2Fb",
    "/api/join/a%5Cb",
    "/api/join/a\\b",
    "/api/join//x",
  ]) {
    assert.deepEqual(resolveApiTransport(ORIGIN, path, "omit", true, ORIGIN), {
      url: `${ORIGIN}${path}`,
      credentials: "omit",
    }, path);
  }
});

test("apiFetch with omit skips CSRF and auth-required side effects", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response("{}", { status: 401, headers: { "Content-Type": "application/json" } });
  };
  const response = await apiFetch("/api/join/abc", { method: "POST", body: "{}" }, "omit");
  assert.equal(response.status, 401);
  assert.equal(calls.length, 1);
  assert.ok(!calls[0].url.endsWith("/api/auth/csrf"));
  assert.equal(calls[0].init?.credentials, "omit");
  assert.equal(new Headers(calls[0].init?.headers).has("X-XSRF-TOKEN"), false);
});
