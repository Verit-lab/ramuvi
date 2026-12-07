import { isNotionUrl } from "./notion-url";

export type PastedMaterialKind = "AUTO" | "TEXT" | "MARKDOWN" | "URL";

/** A URL must be the whole input. Never fetch a URL mentioned inside material. */
export function detectJourneyImportSource(value: string, kind: PastedMaterialKind = "AUTO"): "TEXT" | "MARKDOWN" | "URL" | "NOTION" {
  if (kind === "TEXT" || kind === "MARKDOWN") return kind;
  const text = value.trim();
  if (kind === "URL" || /^https?:\/\/\S+$/i.test(text)) {
    try {
      const url = new URL(text);
      if (/^https?:$/.test(url.protocol) && !url.username && !url.password && !/\s/.test(text)) return isNotionUrl(text) ? "NOTION" : "URL";
    } catch { /* Preserve invalid input as text; explicit link mode is validated by the caller. */ }
  }
  // Conservative recognition, with an explicit override for unusual documents.
  if (/^ {0,3}(?:#{1,6}[ \t]+\S|~{3,}|\x60{3,})/m.test(value)
    || /^ {0,3}[^\n]+\n {0,3}(?:={3,}|-{3,})\s*$/m.test(value)
    || /!\[[^\]]*\]\([^)]+\)/.test(value)
    || /^\s*\|.+\|\s*$/m.test(value)) return "MARKDOWN";
  return "TEXT";
}
