import type { ContentDraft, ContentDraftItem, LibraryOrganization } from "./content-ingestion-api";
import type { LearningResource } from "./learning-resource-api";

/** v0.13.1 Library → Journey helpers (pure; covered by tests/library-journey.test.ts). */

export function draftWasEdited(original: ContentDraft | null, current: ContentDraft | null): boolean {
  if (!original || !current) return false;
  return JSON.stringify(original) !== JSON.stringify(current);
}

/** Explains, before the preview, what the backend will do with this material. */
export function organizationHint(resource: Pick<LearningResource, "format" | "outline">, organization: LibraryOrganization): string | null {
  if (organization === "WHOLE") return null;
  if (resource.format === "LINK") return "Links externos continuam como referência e são usados integralmente.";
  if (resource.format === "PLAIN_TEXT") return "Texto simples não tem títulos para dividir; ele será usado integralmente.";
  const headings = (resource.outline ?? []).flatMap(function walk(node): number[] {
    return [node.level, ...node.children.flatMap(walk)];
  });
  if (!headings.some((level) => level === 2 || level === 3)) {
    return "O material não tem títulos H2/H3; ele será mantido integral. Adicione títulos na Biblioteca para dividir em etapas.";
  }
  return null;
}

/** A Library-linked item shows the material itself: its body is read-only in the review. */
export function isLibraryLinked(item: Pick<ContentDraftItem, "libraryResourceId">): boolean {
  return Boolean(item.libraryResourceId);
}

/** Moves one content to another module (grouping), appending it at the end. */
export function moveItemToSection(draft: ContentDraft, from: number, item: number, to: number): ContentDraft {
  if (from === to) return draft;
  const moved = draft.sections[from]?.items[item];
  if (!moved || !draft.sections[to]) return draft;
  return {
    ...draft,
    sections: draft.sections.map((section, index) => {
      if (index === from) return { ...section, items: section.items.filter((_, position) => position !== item) };
      if (index === to) return { ...section, items: [...section.items, moved] };
      return section;
    }),
  };
}

/**
 * Groups a content with the next one of the same module without losing anything: the next
 * title becomes a heading inside the merged body. Library-linked items are never merged
 * (their content is a snapshot of the material, not editable text).
 */
export function mergeWithNext(draft: ContentDraft, sectionIndex: number, itemIndex: number): ContentDraft {
  const section = draft.sections[sectionIndex];
  const first = section?.items[itemIndex];
  const second = section?.items[itemIndex + 1];
  if (!section || !first || !second || isLibraryLinked(first) || isLibraryLinked(second)) return draft;
  const parts = [first.body?.trim(), `### ${second.title.trim()}`, second.body?.trim(), second.sourceUrl ? `[${second.title.trim()}](${second.sourceUrl})` : null]
    .filter((part): part is string => Boolean(part));
  const merged: ContentDraftItem = {
    ...first,
    type: first.type === "EXTERNAL_RESOURCE" && !first.body ? "CONTENT" : first.type,
    body: parts.join("\n\n"),
    sourceUrl: first.body ? first.sourceUrl : null,
  };
  if (!first.body && first.sourceUrl) merged.body = [`[${first.title.trim()}](${first.sourceUrl})`, ...parts].join("\n\n");
  const items = [...section.items];
  items.splice(itemIndex, 2, merged);
  return { ...draft, sections: draft.sections.map((current, index) => (index === sectionIndex ? { ...section, items } : current)) };
}

/** Teacher-readable summary of a Library import media report (never URLs). */
export function mediaImportSummary(media: readonly { status: "IMPORTED" | "REVIEW" | "SKIPPED" }[] | undefined): string {
  if (!media?.length) return "Nenhuma imagem na página.";
  const count = (status: string) => media.filter((item) => item.status === status).length;
  const parts = [
    `${count("IMPORTED")} ${count("IMPORTED") === 1 ? "imagem importada" : "imagens importadas"}`,
    count("REVIEW") ? `${count("REVIEW")} para revisar a descrição` : null,
    count("SKIPPED") ? `${count("SKIPPED")} não ${count("SKIPPED") === 1 ? "importada" : "importadas"} (envie pelo editor da Biblioteca)` : null,
  ].filter(Boolean);
  return parts.join(" · ") + ".";
}

/** Split at an explicit cursor position. Preserve every character and refuse linked snapshots. */
export function splitContentAt(draft: ContentDraft, sectionIndex: number, itemIndex: number, offset: number): ContentDraft {
  const section = draft.sections[sectionIndex];
  const item = section?.items[itemIndex];
  const body = item?.body;
  if (!section || !item || !body || isLibraryLinked(item) || !Number.isInteger(offset) || offset <= 0 || offset >= body.length) return draft;
  const before = body.slice(0, offset);
  const after = body.slice(offset);
  if (!before.trim() || !after.trim()) return draft;
  const title = Array.from(item.title.trim()).slice(0, 160).join("") + " · continuação";
  const items = [...section.items];
  items.splice(itemIndex, 1, { ...item, body: before }, { ...item, title, description: null, body: after });
  return { ...draft, sections: draft.sections.map((current, index) => index === sectionIndex ? { ...current, items } : current) };
}
