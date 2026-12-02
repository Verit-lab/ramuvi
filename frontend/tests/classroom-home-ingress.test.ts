import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { homeIngressView, pendingRequestsLabel, type HomeIngressLoad } from "../lib/classroom-home-ingress";
import type { JoinLinkStatus } from "../lib/classroom-join-link-api";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const EXPIRES = "2026-12-09T12:00:00Z";

function status(patch: Partial<JoinLinkStatus> = {}): HomeIngressLoad {
  return {
    kind: "ready",
    status: {
      active: true, createdAt: "2026-12-02T12:00:00Z", expiresAt: EXPIRES, expired: false,
      requiresApproval: true, acceptedCount: 0, lastAcceptedAt: null, pendingRequests: 0, ...patch,
    },
  };
}

const view = (load: HomeIngressLoad, shareLink: { url: string; expiresAt: string } | null = null, classroomActive = true) =>
  homeIngressView({ classroomActive, load, shareLink });

test("convite ativo e não recuperável: link segue válido para quem recebeu, sem sugerir substituição", () => {
  const result = view(status({ recoverable: false }));
  assert.equal(result.message, "Convite ativo.");
  assert.match(result.detail ?? "", /continua válido para quem já o recebeu/);
  assert.doesNotMatch(`${result.message} ${result.detail}`, /gere|gerar|novo link|substitu/i);
  assert.equal(result.canShare, false);
  assert.equal(result.primaryAction, "manage");
});

test("ativo é diferente de recuperável: recuperação só é citada quando a API informa recoverable", () => {
  assert.match(view(status({ recoverable: true })).detail ?? "", /exibido novamente em Gerenciar convite/);
  assert.doesNotMatch(view(status()).detail ?? "", /Gerenciar convite/);
});

test("recém-criado: copiar e QR apenas com segredo efêmero da mesma vigência", () => {
  const share = { url: "https://example.test/learn?account=1#ingresso=X", expiresAt: EXPIRES };
  assert.equal(view(status(), share).canShare, true);
  assert.equal(view(status(), { ...share, expiresAt: "2026-12-10T12:00:00Z" }).canShare, false);
  assert.equal(view(status({ expiresAt: null }), share).canShare, false);
  assert.equal(view(status({ expired: true }), share).canShare, false);
  assert.equal(view(status(), share, false).canShare, false);
});

test("sem convite ou expirado: CTA de criação na gestão, matrículas preservadas", () => {
  for (const load of [status({ active: false, expiresAt: null }), status({ expired: true })]) {
    const result = view(load);
    assert.equal(result.primaryAction, "create");
    assert.match(result.detail ?? "", /Alunos já vinculados não são afetados/);
    assert.equal(result.canShare, false);
  }
  assert.equal(view(status({ active: false, expiresAt: null })).message, "Nenhum convite ativo.");
  assert.equal(view(status({ expired: true })).message, "Convite expirado.");
});

test("erro e carregamento não inventam pedidos; erro oferece nova tentativa", () => {
  const error = view({ kind: "error" });
  assert.equal(error.tone, "danger");
  assert.equal(error.retry, true);
  assert.equal(error.pendingRequests, null);
  assert.equal(view({ kind: "loading" }).pendingRequests, null);
  assert.equal(view(status({ pendingRequests: 3 })).pendingRequests, 3);
});

test("rótulos de pedidos vêm da contagem real", () => {
  assert.equal(pendingRequestsLabel(0), "Nenhum pedido aguardando.");
  assert.equal(pendingRequestsLabel(1), "1 pedido aguardando aprovação");
  assert.equal(pendingRequestsLabel(4), "4 pedidos aguardando aprovação");
});

test("Home reutiliza API e fila existentes, não revela nem emite link", () => {
  const ingress = read("components/teacher/ClassroomHomeIngress.tsx");
  const model = read("lib/classroom-home-ingress.ts");
  assert.match(ingress, /homeIngressView\(/);
  assert.match(ingress, /fetchJoinLinkStatus\(classroomId\)/);
  assert.match(ingress, /<ClassroomJoinRequestQueue/);
  assert.match(ingress, />Criar convite</);
  for (const source of [ingress, model]) {
    assert.doesNotMatch(source, /issueJoinLink|revokeJoinLink|revealJoinLink|localStorage|sessionStorage/);
  }
});

// ---- C4.3: pares semânticos aditivos com contraste medido nos dois temas ----

type Rgb = [number, number, number];
const theme = read("styles/theme.css");

function block(selector: string): Map<string, string> {
  const start = theme.indexOf(selector);
  assert.ok(start >= 0, selector);
  const body = theme.slice(theme.indexOf("{", start) + 1, theme.indexOf("}", start));
  return new Map([...body.matchAll(/(--theme-[\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]));
}

function rgb(hex: string): Rgb {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;
}

function contrast(a: string, b: string): number {
  const lum = (color: string) => {
    const [r, g, bl] = rgb(color).map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const [name, selector] of [["escuro", 'html[data-theme="dark"],\n[data-projector-theme="dark"] {'], ["claro", 'html[data-theme="light"],\n[data-projector-theme="light"] {']] as const) {
  test(`C4.3 (${name}): texto de status >= 4.5:1 na própria superfície e na superfície padrão`, () => {
    const tokens = block(selector);
    const get = (key: string) => { const value = tokens.get(`--theme-${key}`); assert.ok(value, `${key} em ${name}`); return value; };
    const pairs: Array<[string, string]> = [
      ["live", "live-surface"], ["success", "success-surface"], ["info", "info-surface"],
      ["warning-text", "warning-surface"], ["danger-text", "danger-surface"],
    ];
    for (const [text, surface] of pairs) {
      for (const background of [get(surface), get("surface")]) {
        const ratio = contrast(get(text), background);
        assert.ok(ratio >= 4.5, `${text} sobre ${background}: ${ratio.toFixed(2)}:1`);
      }
    }
    const focus = contrast(get("focus"), get("surface"));
    assert.ok(focus >= 3, `foco: ${focus.toFixed(2)}:1`);
  });
}

test("C4.3: live é par próprio (não alias de danger) e a Home consome os aliases", () => {
  const tokens = read("styles/tokens.css");
  const css = read("components/ClassroomHome.module.css");
  assert.match(tokens, /--ds-live:\s*var\(--theme-live\)/);
  assert.match(tokens, /--ds-live-surface:\s*var\(--theme-live-surface\)/);
  assert.doesNotMatch(tokens, /--ds-live:\s*var\(--theme-danger/);
  assert.match(css, /\.liveDot\s*\{[^}]*background:\s*var\(--ds-live\)/);
  assert.match(css, /\.sessionKickerLive\s*\{[^}]*color:\s*var\(--ds-live\)/);
  assert.match(css, /\.sessionAction\s*\{[^}]*color:\s*var\(--ds-accent-contrast\)/);
  assert.doesNotMatch(css, /#07110d|rgba\(102, 255, 184/);
});
