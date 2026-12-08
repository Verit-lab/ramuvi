import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hasUnconfirmedDrafts, RUNNER_FOCUSABLE, runnerKeyAction, type RunnerKeyContext } from "../lib/activity-runner-modal";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const key = (name: string, extra: Partial<{ shiftKey: boolean; repeat: boolean; isComposing: boolean; defaultPrevented: boolean }> = {}) =>
  ({ key: name, shiftKey: false, repeat: false, isComposing: false, defaultPrevented: false, ...extra });
const inside = (index: number, count = 4): RunnerKeyContext => ({ menuOpen: false, count, index, focusInside: true });

test("Escape requests the shared exit contract, never while the accessibility menu or an IME owns it", () => {
  assert.equal(runnerKeyAction(key("Escape"), inside(1)), "close");
  // Focus lost to the document (a control disabled while saving) must not disable Escape.
  assert.equal(runnerKeyAction(key("Escape"), { menuOpen: false, count: 4, index: -1, focusInside: false }), "close");
  assert.equal(runnerKeyAction(key("Escape"), { ...inside(0), menuOpen: true }), null);
  assert.equal(runnerKeyAction(key("Escape", { defaultPrevented: true }), inside(0)), null);
  assert.equal(runnerKeyAction(key("Escape", { isComposing: true }), inside(2)), null);
  assert.equal(runnerKeyAction(key("Escape", { repeat: true }), inside(2)), null);
});

test("Tab is contained in both directions and recovers focus that left the runner", () => {
  assert.equal(runnerKeyAction(key("Tab"), inside(3)), "first");
  assert.equal(runnerKeyAction(key("Tab", { shiftKey: true }), inside(0)), "last");
  assert.equal(runnerKeyAction(key("Tab"), inside(1)), null);
  assert.equal(runnerKeyAction(key("Tab", { shiftKey: true }), inside(2)), null);
  // Container focused (initial focus) or focus outside: enter at the matching edge.
  assert.equal(runnerKeyAction(key("Tab"), inside(-1)), "first");
  assert.equal(runnerKeyAction(key("Tab", { shiftKey: true }), inside(-1)), "last");
  assert.equal(runnerKeyAction(key("Tab"), { menuOpen: false, count: 4, index: -1, focusInside: false }), "first");
  assert.equal(runnerKeyAction(key("Tab"), { menuOpen: false, count: 0, index: -1, focusInside: true }), "contain");
  assert.equal(runnerKeyAction(key("Enter"), inside(1)), null);
  assert.equal(runnerKeyAction(key("Tab", { defaultPrevented: true }), inside(3)), null);
});

test("the native accessibility summary is part of the runner's keyboard cycle", () => {
  assert.match(RUNNER_FOCUSABLE, /(^|,)summary(,|$)/);
  assert.match(RUNNER_FOCUSABLE, /button:not\(\[disabled\]\)/);
  assert.match(RUNNER_FOCUSABLE, /textarea:not\(\[disabled\]\)/);
});

test("unconfirmed drafts compare every on-screen answer with the server", () => {
  const server = { "q:a": "x", "q:b": "", generic: "" };
  assert.equal(hasUnconfirmedDrafts({ "q:a": "x", "q:b": "", generic: "" }, server), false);
  assert.equal(hasUnconfirmedDrafts({ "q:a": "x", "q:b": "novo", generic: "" }, server), true);
  assert.equal(hasUnconfirmedDrafts({ "q:a": "", "q:b": "", generic: "" }, { "q:b": "" }), false);
  assert.equal(hasUnconfirmedDrafts({}, server), false);
});

test("every runner exit goes through one draft-protection contract", () => {
  const panel = read("components/StudentActivitiesPanel.tsx");
  // Close button, catalog, read-only "Fechar entrega" and Escape all call closeActivity.
  assert.match(panel, /onClick=\{\(\) => void closeActivity\(\)\}>Voltar ao catálogo<\/button>/);
  assert.match(panel, /<DialogCloseButton className=\{styles\.runnerClose\} onClick=\{\(\) => void closeActivity\(\)\} label="Fechar atividade" \/>/);
  assert.match(panel, /onClick=\{\(\) => void closeActivity\(\)\}>Fechar entrega<\/button>/);
  assert.match(panel, /onEscape: \(\) => \{ void closeActivity\(\); \}/);
  // Dismissal happens only through the contract (or the identity-loss path that explains it).
  assert.equal(panel.match(/account\?\.onClose\(\)|account\.onClose\(\)/g)?.length, 1);
  assert.equal(panel.match(/dismissActivity\(\);/g)?.length, 2);
  const contract = panel.match(/async function closeActivity\(\) \{[\s\S]*?\n  \}\n/)?.[0] ?? "";
  assert.match(contract, /await persistCurrentQuestion\(\);/);
  assert.match(contract, /hasUnconfirmedDrafts\(drafts, draftsOf\(current\)\)\s*&& !window\.confirm\("Há rascunhos não salvos\. Fechar e descartá-los\?"\)\) return;/);
  assert.match(contract, /if \(window\.confirm\("Não foi possível salvar\. Fechar e descartar os rascunhos não salvos\?"\)\)/);
  // The same contract applies to the Arena and the account runner.
  assert.doesNotMatch(contract, /account &&/);
  assert.doesNotMatch(contract, /client\.submit/);
});

test("the runner is a focusable modal wired to the shared modal behavior", () => {
  const panel = read("components/StudentActivitiesPanel.tsx");
  assert.match(panel, /<div ref=\{runnerDialogRef\} tabIndex=\{-1\} className=\{styles\.runner\} role="dialog" aria-modal="true" aria-label=\{`Atividade \$\{open\.title\}`\}>/);
  assert.match(panel, /active: !!open && visible,/);
  assert.match(panel, /runnerOpenerRef\.current = event\.currentTarget; void openActivity\(activity\);/);
  // The accessibility menu consumes its own Escape so the runner does not also close.
  assert.match(panel, /menu\.open = false;[\s\S]{0,200}event\.preventDefault\(\);/);
  const modal = read("lib/activity-runner-modal.ts");
  assert.match(modal, /sibling\.setAttribute\("inert", ""\)/);
  assert.match(modal, /node\.removeAttribute\("inert"\)/);
  assert.match(modal, /sibling\.hasAttribute\("inert"\)\) continue;/);
  assert.match(read("components/StudentActivitiesPanel.module.css"), /\.runner:focus-visible\{outline:2px solid var\(--accent\)/);
  // The verified-account catalog returns focus to the activity after the runner unmounts.
  assert.match(read("app/learn/activities/page.tsx"), /returnFocusId\.current===item\.id\)\{returnFocusId\.current=null;element\.focus\(\);\}/);
});
