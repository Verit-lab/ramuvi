import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { apiRequest } from "../lib/http/client";
import { HttpApiError } from "../lib/http/errors";
import { fetchClassroomIntegrationSummary } from "../lib/classroom-integrations";

const originalFetch = globalThis.fetch;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

test("HTTP error boundary preserves structured errors and rejects malformed fields", async () => {
  globalThis.fetch = async () => new Response('{"message":"Dados inválidos","detail":"Detalhe","fields":{"title":"Obrigatório","count":42,"nested":{},"__proto__":"invalid","constructor":"invalid"}}', { status: 422 });
  await assert.rejects(apiRequest("/api/test"), (error: unknown) => {
    assert.ok(error instanceof HttpApiError);
    assert.equal(error.status, 422);
    assert.equal(error.message, "Dados inválidos");
    assert.deepEqual(error.fields, { title: "Obrigatório" });
    return true;
  });
});

test("invalid, blank and non-object error bodies preserve status and fallback", async () => {
  for (const body of [null, [], 123, { message: {}, detail: [] }, { message: "  ", detail: null }, { fields: ["not a map"] }]) {
    globalThis.fetch = async () => json(body, 503);
    await assert.rejects(apiRequest("/api/test", undefined, { errorMessage: status => `Falha (${status})` }), { name: "HttpApiError", status: 503, message: "Falha (503)" });
  }
  globalThis.fetch = async () => new Response("<html>proxy error</html>", { status: 502 });
  await assert.rejects(apiRequest("/api/test"), { name: "HttpApiError", status: 502, message: "Falha na API (502)." });
});

test("valid detail and typed error factory remain supported", async () => {
  class DomainError extends HttpApiError {}
  globalThis.fetch = async () => json({ message: 12, detail: "Conflito", fields: { name: "Duplicado" } }, 409);
  await assert.rejects(apiRequest("/api/test", undefined, { errorFactory: (message, status, fields) => new DomainError(message, status, fields) }), (error: unknown) => {
    assert.ok(error instanceof DomainError);
    assert.equal(error.message, "Conflito");
    assert.equal(error.status, 409);
    assert.deepEqual(error.fields, { name: "Duplicado" });
    return true;
  });
});

test("204 and network failure retain their original semantics without retry", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(null, { status: 204 }); };
  assert.equal(await apiRequest<void>("/api/test"), undefined);
  const failure = new TypeError("offline");
  globalThis.fetch = async () => { calls++; throw failure; };
  await assert.rejects(apiRequest("/api/test", { method: "POST" }, { credentials: "omit" }), error => error === failure);
  assert.equal(calls, 2);
});

test("classroom summary uses configured HTTP transport, credentials and encoded segment", async () => {
  const browser = Object.assign(new EventTarget(), { location: { origin: "https://ramuvi.example.test" } });
  Object.defineProperty(globalThis, "window", { configurable: true, value: browser });
  let expired = 0;
  browser.addEventListener("arena-auth-required", () => { expired++; });
  const requested: Array<{ url: string; credentials: RequestCredentials | undefined }> = [];
  let response = json({ classroomId: "a/b?x", integrations: [] });
  globalThis.fetch = async (url, init) => { requested.push({ url: String(url), credentials: init?.credentials }); return response; };
  assert.deepEqual(await fetchClassroomIntegrationSummary("a/b?x"), { classroomId: "a/b?x", integrations: [] });
  assert.equal(requested[0].url, "https://ramuvi.example.test/api/integrations/classrooms/a%2Fb%3Fx/summary");
  assert.equal(requested[0].credentials, "include");
  response = new Response(null, { status: 401 });
  await assert.rejects(fetchClassroomIntegrationSummary("class-a"), { name: "HttpApiError", status: 401 });
  assert.equal(expired, 1);
  assert.equal(requested.length, 2);
});
