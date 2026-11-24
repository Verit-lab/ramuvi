/**
 * Presentation-only title deduplication. Nothing here edits the stored
 * Markdown, the outline or the anchors: the caller just decides whether to
 * render its own external title when the body already opens with it.
 */

/** Case/accent/markup-insensitive comparison key for a title. */
export function normalizeMaterialTitle(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_`~\\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.:;!?·–—-]+$/u, "")
    .toLocaleLowerCase("pt-BR");
}

/**
 * Text of the heading that opens a Markdown body (ATX `# Title` of any level
 * or a setext `Title\n===` / `---`), or null when the body opens with
 * anything else.
 */
export function leadingMarkdownHeading(body: string): string | null {
  const lines = body.replace(/^﻿/, "").split(/\r?\n/);
  let index = 0;
  while (index < lines.length && lines[index].trim() === "") index += 1;
  const first = lines[index];
  if (first === undefined) return null;
  const atx = /^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(first);
  if (atx) return atx[1];
  const underline = lines[index + 1];
  if (first.trim() && !/^ {0,3}[>\-*+|`]/.test(first) && underline !== undefined
      && /^ {0,3}(=+|-{2,})[ \t]*$/.test(underline)) return first.trim();
  return null;
}

/** True when the body's opening heading already says the material title. */
export function materialBodyRepeatsTitle(title: string, body: string, format: string): boolean {
  if (format !== "MARKDOWN") return false;
  const heading = leadingMarkdownHeading(body);
  if (heading === null) return false;
  const key = normalizeMaterialTitle(title);
  return key.length > 0 && key === normalizeMaterialTitle(heading);
}
