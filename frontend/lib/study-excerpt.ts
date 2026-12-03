// Only known HTML names are removed, so "List<String>", "<nome>" or "a < b" stay as written.
const BLOCK_TAGS = "address|article|aside|blockquote|br|caption|dd|details|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|iframe|img|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul|video";
const INLINE_TAGS = "a|abbr|b|big|cite|code|del|em|font|i|ins|kbd|mark|q|s|small|source|span|strike|strong|sub|sup|u";
// Quoted attribute values may contain ">".
const TAG_REST = `(?=[\\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>`;
const blockTag = new RegExp(`</?(?:${BLOCK_TAGS})${TAG_REST}`, "gi");
const inlineTag = new RegExp(`</?(?:${INLINE_TAGS})${TAG_REST}`, "gi");
// A tag cut in half by an import that truncated the description.
const cutTag = new RegExp(`<(?:${BLOCK_TAGS}|${INLINE_TAGS})\\s+[\\w:-]+=[^<>]*$`, "i");

/** Text-only cleanup: nothing is parsed as DOM or executed. Inline code is kept as written. */
function withoutHtml(value: string) {
  const code: string[] = [];
  return value
    .replace(/`[^`\n]+`/g, (span) => `\u0000${code.push(span) - 1}\u0000`)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(blockTag, " ")
    .replace(inlineTag, "")
    .replace(cutTag, " ")
    .replace(/\u0000(\d+)\u0000/g, (_, index) => code[Number(index)] ?? "");
}

export function studyExcerpt(value: string | null | undefined, max = 150) {
  if (!value) return "";
  const withoutFencedCode = value.replace(/```[\s\S]*?```/g, " ");
  // Table rows and rules never read as prose ("| Capítulo | Tema | --- |").
  const withoutTables = withoutHtml(withoutFencedCode).replace(/^\s*\|.*\|\s*$/gm, " ").replace(/^\s*[-*_]{3,}\s*$/gm, " ");
  const withoutMarkup = withoutTables
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, " ")
    .replace(/!\[[^\]]*(?:\]\([^)]*)?$/g, " ")
    // Notion exports leave "!<file>" behind: an image file name, or a (possibly cut) UUID.
    .replace(/(^|\s)!(?:[^\s!()[\]<>]+\.(?:png|jpe?g|gif|webp|svg|avif|bmp|heic)(?![\w-])|[0-9a-f]{8}-[0-9a-f]{4}-[^\s!()[\]<>]*)/gi, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!withoutMarkup) return "";
  return withoutMarkup.length <= max ? withoutMarkup : withoutMarkup.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}

/** Remove a duplicated heading only when the raw source has structural evidence.
 * Keep prose that merely begins with the same title (including subject nouns).
 */
export function contentStudyExcerpt(value: string | null | undefined, title: string | null | undefined, max = 150) {
  if (!value) return "";
  const name = title?.trim();
  const raw = value.trim().replace(/^#{1,6}\s+/, "");
  if (name && raw.slice(0, name.length).toLowerCase() === name.toLowerCase()) {
    const rest = raw.slice(name.length);
    if (!rest.trim() || rest.trim() === "…") return "";
    const separator = rest.match(/^(?:[ \t]*[:|–—][ \t]*|[ \t]+-[ \t]+|\r?\n+|[ \t]+(?=!(?:\[|[0-9a-f]{8}-[0-9a-f]{4}-)|<(?:aside|div|p|figure|img)\b))/i);
    if (separator) return studyExcerpt(rest.slice(separator[0].length), max);
  }
  return studyExcerpt(value, max);
}

const comparable = (value: string) => value.toLowerCase().replace(/[|*_`~#>…:–—-]/g, " ").replace(/\s+/g, " ").trim();

/**
 * True when a description is only the opening of the body (imports derive it
 * from the first characters). Showing it above the body repeats the text, and
 * older imports even kept raw table syntax in it.
 */
export function isExcerptOfBody(description: string | null | undefined, body: string | null | undefined): boolean {
  if (!description || !body) return false;
  const opening = comparable(description).slice(0, 60);
  return opening.length >= 20 && comparable(body).startsWith(opening);
}
