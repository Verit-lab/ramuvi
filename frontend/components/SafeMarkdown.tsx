import type { ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components, type UrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeContentHref } from "@/lib/content-links";
import { remarkHeadingIds, type HeadingIds } from "@/lib/content-anchors";
import { ASSET_SCHEME, assetIdFromSrc, type AssetResolver } from "@/lib/content-media";
import { ContentImage } from "@/components/ContentImage";

/** Keep managed image references for the img override; everything else uses the default policy. */
const urlTransform: UrlTransform = (url, key) =>
  key === "src" && url.startsWith(ASSET_SCHEME) ? url : defaultUrlTransform(url);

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
    img: ({ src, alt, title }: { src?: string | Blob; alt?: string; title?: string }) => {
      const assetId = typeof src === "string" ? assetIdFromSrc(src) : null;
      return assetId && resolveAsset
        ? <ContentImage key={assetId} assetId={assetId} alt={alt ?? ""} caption={title || undefined} resolve={resolveAsset} />
        : null;
    },
    input: () => null,
  };
  return (
    <ReactMarkdown skipHtml components={secureComponents} urlTransform={urlTransform}
      remarkPlugins={headingIds ? [remarkGfm, remarkHeadingIds(headingIds)] : [remarkGfm]}>
      {children}
    </ReactMarkdown>
  );
}
