import { createContext, useContext, type ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components, type UrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeContentHref } from "@/lib/content-links";
import { remarkHeadingIds, type HeadingIds } from "@/lib/content-anchors";
import { ASSET_SCHEME, assetIdFromSrc, type AssetResolver } from "@/lib/content-media";
import { ContentImage } from "@/components/ContentImage";
import { MermaidFigure } from "@/components/MermaidFigure";

type HastNode = { type: string; tagName?: string; value?: string; properties?: { className?: unknown }; children?: HastNode[] };

function hastText(node: HastNode | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(hastText).join("");
}

/** The fenced block's code element when it is ```mermaid, else null. */
function mermaidCode(pre: HastNode | undefined): HastNode | null {
  const code = pre?.children?.find((child) => child.type === "element" && child.tagName === "code");
  const classes = code?.properties?.className;
  return Array.isArray(classes) && classes.includes("language-mermaid") ? code ?? null : null;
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

/** ```mermaid becomes a local, sandboxed diagram image; other code blocks are untouched. */
function MarkdownPre({ node, children }: { node?: unknown; children?: ReactNode }) {
  const code = mermaidCode(node as HastNode | undefined);
  return code ? <MermaidFigure source={hastText(code).replace(/\n$/, "")} /> : <pre>{children}</pre>;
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
