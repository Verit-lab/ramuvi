/** Recognize the same Notion hosts accepted by the ingestion backend. */
export function isNotionUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    return (url.protocol === "https:" || url.protocol === "http:")
      && !url.username && !url.password && (!url.port || url.port === "443" || url.port === "80")
      && (host === "notion.so" || host.endsWith(".notion.so")
        || host === "notion.site" || host.endsWith(".notion.site")
        || host === "app.notion.com" || host === "www.notion.com" || host === "notion.com");
  } catch {
    return false;
  }
}
