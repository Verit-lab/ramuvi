/**
 * Experimental nested iframe profile. NOT registered as a production route.
 * The outer shell must be delivered with these HTTP headers from a dedicated,
 * credential-free origin. It must never share the application's cookies.
 */
export const INTERACTIVE_HTML_MAX_BYTES = 512 * 1024;
export const INTERACTIVE_SANDBOX = "allow-scripts";

/** Exact origins only; loopback HTTP is for the explicit laboratory profile. */
export function approvedEmbeddingOrigin(value: string, laboratory = false): string {
  const url = new URL(value);
  const loopback = laboratory && url.protocol === "http:" &&
    (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  if ((url.protocol !== "https:" && !loopback) || url.origin !== value ||
    url.username || url.password) {
    throw new Error("Origem de incorporação inválida.");
  }
  return url.origin;
}

export function interactiveShellHeaders(parentOrigin: string, laboratory = false): Record<string, string> {
  const origin = approvedEmbeddingOrigin(parentOrigin, laboratory);
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": [
      "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
      "img-src data:", "connect-src 'none'", "frame-src 'none'", "worker-src 'none'",
      "object-src 'none'", "base-uri 'none'", "form-action 'none'",
      "sandbox " + INTERACTIVE_SANDBOX, "frame-ancestors " + origin,
    ].join("; "),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-DNS-Prefetch-Control": "off",
    "Permissions-Policy": [
      "camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()",
      "clipboard-read=()", "clipboard-write=()", "display-capture=()", "serial=()",
      "hid=()", "bluetooth=()", "fullscreen=()", "publickey-credentials-get=()",
    ].join(", "),
  };
}

/**
 * Attribute escaping prevents document markup from becoming shell markup.
 * This is an inert builder, not a sanitizer. Use only with the HTTP policy
 * above and an already sandboxed outer frame, never as application innerHTML.
 */
export function buildExperimentalShell(html: string): string {
  if (!html.trim() || html.includes("\0") || new TextEncoder().encode(html).length > INTERACTIVE_HTML_MAX_BYTES)
    throw new Error("HTML vazio, inválido ou acima de 512 KiB.");
  const escaped = html.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Simulador isolado</title></head>' +
    '<body><iframe title="Conteúdo isolado" sandbox="' + INTERACTIVE_SANDBOX +
    '" referrerpolicy="no-referrer" srcdoc="' + escaped + '"></iframe></body></html>';
}
