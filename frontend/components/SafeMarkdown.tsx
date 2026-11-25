import { createContext, useContext, type ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components, type UrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeContentHref } from "@/lib/content-links";
import { remarkHeadingIds, type HeadingIds } from "@/lib/content-anchors";
import { ASSET_SCHEME, assetIdFromSrc, type AssetResolver } from "@/lib/content-media";
import { ContentImage } from "@/components/ContentImage";
import { MermaidFigure } from "@/components/MermaidFigure";
import { StaticHtml } from "@/components/StaticHtml";
import { HTML_STATIC_FENCE } from "@/lib/html-static-policy";

type HastNode = { type: string; tagName?: string; value?: string; properties?: { className?: unknown }; children?: HastNode[] };

function hastText(node: HastNode | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(hastText).join("");
}

function fencedCode(pre: HastNode | undefined): HastNode | null {
  return pre?.children?.find((child) => child.type === "element" && child.tagName === "code") ?? null;
}

function blockLanguage(code: HastNode): string | null {
  const classes = code.properties?.className;
  const language = Array.isArray(classes) ? classes.find((name) => String(name).startsWith("language-")) : null;
  return language ? String(language).slice("language-".length) : null;
}

/** Keep managed image references for the img override; everything else uses the default policy. */
const urlTransform: UrlTransform = (url, key) =>
  key === "src" && url.startsWith(ASSET_SCHEME) ? url : defaultUrlTransform(url);

/** Per-reader media resolver; read by stable module-level overrides (no remount on re-render). */
const AssetResolverContext = createContext<AssetResolver | undefined>(undefined);

/** Managed images only, through the reader's resolver; anything else renders nothing. */
function MarkdownImage({ src, alt, title }: { src?: string | Blob; alt?: string; title?: string }) {
  const resolveAsset = useContext(AssetResolverContext);
  const assetId = typeof src === "string" ? assetIdFromSrc(src) : null;
  return assetId && resolveAsset
    ? <ContentImage key={assetId} assetId={assetId} alt={alt ?? ""} caption={title || undefined} resolve={resolveAsset} />
    : null;
}

/**
 * Fenced blocks with a content role: ```mermaid becomes a sandboxed diagram image (I6) and
 * ```html-static is rebuilt from the allowlist (I7, ADR-0082). Other code is untouched.
 */
function MarkdownPre({ node, children }: { node?: unknown; children?: ReactNode }) {
  const resolveAsset = useContext(AssetResolverContext);
  const code = fencedCode(node as HastNode | undefined);
  const language = code ? blockLanguage(code) : null;
  if (code && language === "mermaid") return <MermaidFigure source={hastText(code).replace(/\n$/, "")} />;
  if (code && language === HTML_STATIC_FENCE) return <StaticHtml html={hastText(code)} resolveAsset={resolveAsset} />;
  return <pre>{children}</pre>;
}

/**
 * Shared content policy for untrusted Library, Notion, Journey, draft and
 * projector Markdown. Raw HTML never becomes DOM. No inline remote resource,
 * automatic external navigation or checkbox may act on behalf of the viewer.
 * Safe HTTP(S)/internal links need explicit interaction and open securely.
 *
 * Canonical external source links are rendered separately after URL validation.
 * Heading ids come only from the canonical outline (`headingIds`, planned by
 * lib/content-anchors.ts); custom components cannot relax the security overrides.
 * Images: only managed media (`ramuvi-asset:<uuid>`) and only when the reader passes the
 * resolver of its authorization context (ADR-0081); any other image renders nothing.
 */
export function SafeMarkdown({
  children, components, linkMode = "safe", headingIds, resolveAsset,
}: {
  children: string;
  components?: Components;
  linkMode?: "safe" | "disabled";
  headingIds?: HeadingIds;
  resolveAsset?: AssetResolver;
}) {
  const secureComponents: Components = {
    ...components,
    a: ({ href, children: label }: { href?: string; children?: ReactNode }) => {
      const destination = linkMode === "safe" ? safeContentHref(href) : null;
      return destination
        ? <a href={destination} target="_blank" rel="noopener noreferrer">{label}</a>
        : <span>{label}</span>;
    },
    img: MarkdownImage,
    input: () => null,
    // v0.13.0 I6: ```mermaid renders as a local, sandboxed diagram image; other code is untouched.
    pre: MarkdownPre,
  };
  return (
    <AssetResolverContext.Provider value={resolveAsset}>
      <ReactMarkdown skipHtml components={secureComponents} urlTransform={urlTransform}
        remarkPlugins={headingIds ? [remarkGfm, remarkHeadingIds(headingIds)] : [remarkGfm]}>
        {children}
      </ReactMarkdown>
    </AssetResolverContext.Provider>
  );
}
