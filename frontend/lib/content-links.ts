/**
 * v0.12.7 (I3): the single URL policy of the content readers. Markdown links
 * (SafeMarkdown) and the "source" link of Library/Journey readers used three
 * private copies of the same rule; they now share these functions.
 *
 * Allowed: absolute http(s) URLs; in Markdown bodies also in-page anchors
 * (#slug) and same-site paths (/path, never protocol-relative //host).
 * Everything else (javascript:, data:, vbscript:, mailto:, relative paths,
 * malformed URLs) is rejected, and the caller renders plain text instead.
 */
export function safeExternalUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function safeContentHref(href: string | null | undefined): string | null {
  if (!href) return null;
  if (/^#[a-z0-9_-]+$/i.test(href) || /^\/(?!\/)/.test(href)) return href;
  return safeExternalUrl(href);
}
