import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ContentDraft } from "../lib/content-ingestion-api";
import { draftWasEdited, isLibraryLinked, mergeWithNext, moveItemToSection, organizationHint } from "../lib/library-journey";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const builder = read("components/LibraryJourneyBuilder.tsx");
const wizard = read("components/JourneyCreationWizard.tsx");
const workspace = read("components/LibraryWorkspace.tsx");
const review = read("components/DraftReviewWorkspace.tsx");

const draft = (): ContentDraft => ({
  title: "Git", description: "", source: "LIBRARY", sourceLabel: "Git",
  origin: { resourceId: "r1", revision: 3, title: "Git" },
  sections: [
    { title: "Fundamentos", description: null, items: [
      { title: "O que é Git", description: null, type: "CONTENT", body: "Texto ![x](ramuvi-asset:a)", sourceUrl: null },
      { title: "Repositórios", description: null, type: "CONTENT", body: "| a |\n|---|", sourceUrl: null },
    ] },
    { title: "Prática", description: null, items: [] },
  ],
});

test("grouping merges a content with the next one without losing title, body or media", () => {
  const merged = mergeWithNext(draft(), 0, 0);
  assert.equal(merged.sections[0].items.length, 1);
  assert.equal(merged.sections[0].items[0].body, "Texto ![x](ramuvi-asset:a)\n\n### Repositórios\n\n| a |\n|---|");
  const last = draft();
  assert.equal(mergeWithNext(last, 0, 1), last, "the last content has nothing to merge");
  const linked = draft();
  linked.sections[0].items[0].libraryResourceId = "r1";
  assert.equal(mergeWithNext(linked, 0, 0), linked, "library-linked items are never merged");
});

test("moving a content to another module appends it there", () => {
  const moved = moveItemToSection(draft(), 0, 1, 1);
  assert.deepEqual(moved.sections.map((section) => section.items.map((item) => item.title)), [["O que é Git"], ["Repositórios"]]);
  const same = draft();
  assert.equal(moveItemToSection(same, 0, 0, 0), same);
});

test("edits are detected before a new preview discards them", () => {
  const original = draft();
  assert.equal(draftWasEdited(original, structuredClone(original)), false);
  const edited = structuredClone(original);
  edited.title = "Git avançado";
  assert.equal(draftWasEdited(original, edited), true);
  assert.equal(draftWasEdited(null, edited), false);
});

test("organization hints explain when a material stays whole", () => {
  assert.match(organizationHint({ format: "LINK", outline: [] }, "STRUCTURED") ?? "", /referência/);
  assert.match(organizationHint({ format: "PLAIN_TEXT", outline: [] }, "STRUCTURED") ?? "", /integralmente/);
  assert.match(organizationHint({ format: "MARKDOWN", outline: [{ level: 1, title: "A", anchor: "a", sectionPath: [], children: [] }] }, "STRUCTURED") ?? "", /H2\/H3/);
  assert.equal(organizationHint({ format: "MARKDOWN", outline: [{ level: 2, title: "A", anchor: "a", sectionPath: [], children: [] }] }, "STRUCTURED"), null);
  assert.equal(organizationHint({ format: "LINK", outline: [] }, "WHOLE"), null);
  assert.equal(isLibraryLinked({ libraryResourceId: "x" }), true);
  assert.equal(isLibraryLinked({}), false);
});

test("both entry points share one flow and one materialization endpoint", () => {
  assert.match(wizard, /Da Biblioteca/);
  assert.match(wizard, /<LibraryJourneyBuilder/);
  assert.match(workspace, /Criar Jornada/);
  assert.match(workspace, /Adicionar a uma Jornada/);
  assert.match(workspace, /<LibraryJourneyBuilder/);
  assert.match(workspace, /materializeContentDraft/);
  assert.match(builder, /source: "LIBRARY"/);
  assert.match(builder, /libraryResourceId: resource\.id/);
  assert.match(builder, /Material integral/);
  assert.match(builder, /Estruturar em etapas/);
  assert.match(builder, /<DraftReviewWorkspace/);
  // The builder never sends material content: the backend resolves it.
  assert.doesNotMatch(builder, /content: resource\.body/);
  assert.match(review, /Agrupar com o próximo/);
  assert.match(review, /isLibraryLinked\(selectedItem\)/);
});

test("v0.13.1 I7 Notion import with images reuses the Library ingestion and the LIBRARY flow", async () => {
  const { mediaImportSummary } = await import("../lib/library-journey");
  assert.equal(mediaImportSummary(undefined), "Nenhuma imagem na página.");
  assert.equal(mediaImportSummary([{ status: "IMPORTED" }, { status: "IMPORTED" }, { status: "REVIEW" }, { status: "SKIPPED" }]),
    "2 imagens importadas · 1 para revisar a descrição · 1 não importada (envie pelo editor da Biblioteca).");
  assert.match(wizard, /previewLibraryImport\(\{ source: "NOTION"/);
  assert.match(wizard, /materializeLibraryImport\(imported\)/);
  assert.match(wizard, /source: "LIBRARY", libraryResourceId: material\.id/);
  assert.match(wizard, /window\.confirm\(/);
  assert.match(wizard, /Importar só o texto/);
});

test("manual split preserves the complete body and refuses linked snapshots", async () => {
  const { splitContentAt } = await import("../lib/library-journey");
  const body = "Primeiro parágrafo.\n\nSegundo parágrafo.";
  const draft = {
    title: "Material", description: "", source: "MARKDOWN" as const, sourceLabel: null,
    sections: [{ title: "Conteúdo", description: null, items: [
      { title: "Etapa", description: null, type: "CONTENT" as const, body, sourceUrl: null },
    ] }],
  };
  const next = splitContentAt(draft, 0, 0, body.indexOf("Segundo"));
  assert.equal(next.sections[0].items.length, 2);
  assert.equal(next.sections[0].items.map(item => item.body).join(""), body);
  assert.equal(splitContentAt(draft, 0, 0, 0), draft);
  const linked = { ...draft, sections: [{ ...draft.sections[0], items: [{ ...draft.sections[0].items[0], libraryResourceId: "resource-id" }] }] };
  assert.equal(splitContentAt(linked, 0, 0, 10), linked);
});
