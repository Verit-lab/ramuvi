import { createContext, useContext, type ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components, type UrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeContentHref } from "@/lib/content-links";
import { remarkHeadingIds, type HeadingIds } from "@/lib/content-anchors";
import { ASSET_SCHEME, assetIdFromSrc, type AssetResolver } from "@/lib/content-media";
import { ContentImage } from "@/components/ContentImage";
import { MermaidFigure } from "@/components/MermaidFigure";
import DeclarativeInteractiveRenderer from "./DeclarativeInteractiveRenderer";
import { StaticHtml } from "@/components/StaticHtml";
import { HTML_STATIC_FENCE } from "@/lib/html-static-policy";
import styles from "./ContentImage.module.css";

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
const InteractiveContext = createContext<ReadonlyMap<string, string> | undefined>(undefined);
const AssetResolverContext = createContext<AssetResolver | undefined>(undefined);
const FocusCodeBlocksContext = createContext(false);
const DiagramSourceContext = createContext(true);

/** Managed images only, through the reader's resolver; anything else renders nothing. */
function MarkdownImage({ src, alt, title }: { src?: string | Blob; alt?: string; title?: string }) {
  const resolveAsset = useContext(AssetResolverContext);
  const assetId = typeof src === "string" ? assetIdFromSrc(src) : null;
  if (assetId && resolveAsset) {
    return <ContentImage key={assetId} assetId={assetId} alt={alt ?? ""} caption={title || undefined} resolve={resolveAsset} />;
  }
  // v0.13.1: an external (or unknown) image is never fetched by the browser, but it no longer
  // disappears silently either: the reader shows that an image was not imported.
  if (typeof src === "string" && src && !assetId) {
    return <span className={styles.externalImage} role="note">Imagem externa não importada{alt ? `: ${alt}` : ""}</span>;
  }
  return null;
}

/**
 * Fenced blocks with a content role: ```mermaid becomes a sandboxed diagram image (I6) and
 * ```html-static is rebuilt from the allowlist (I7, ADR-0082). Other code is untouched.
 */
function MarkdownPre({ node, children }: { node?: unknown; children?: ReactNode }) {
  const resolveAsset = useContext(AssetResolverContext);
  const interactive = useContext(InteractiveContext);
  const focusCodeBlocks = useContext(FocusCodeBlocksContext);
  const showDiagramSource = useContext(DiagramSourceContext);
  const code = fencedCode(node as HastNode | undefined);
  const language = code ? blockLanguage(code) : null;
  if (code && language === "ramuvi-interactive" && interactive) {
    const slot = hastText(code).trim();
    const documentJson = interactive.get(slot);
    return documentJson === undefined ? <p role="note">Recurso interativo indisponível.</p> : <DeclarativeInteractiveRenderer documentJson={documentJson} instanceKey={slot}/>;
  }
  if (code && language === "mermaid") return <MermaidFigure source={hastText(code).replace(/\n$/, "")} showSource={showDiagramSource} />;
  if (code && language === HTML_STATIC_FENCE) return <StaticHtml html={hastText(code)} resolveAsset={resolveAsset} />;
  return <pre role={focusCodeBlocks ? "region" : undefined} tabIndex={focusCodeBlocks ? 0 : undefined} aria-label={focusCodeBlocks ? "Bloco de código" : undefined}>{children}</pre>;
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
 * resolver of its authorization context (ADR-0081); an external image is never loaded and is
 * shown as a short "not imported" note (v0.13.1).
 */
export function SafeMarkdown({
  children, components, linkMode = "safe", headingIds, resolveAsset, interactive, focusCodeBlocks = false, showDiagramSource = true,
}: {
  children: string;
  components?: Components;
  linkMode?: "safe" | "disabled";
  headingIds?: HeadingIds;
  resolveAsset?: AssetResolver;
  interactive?: ReadonlyMap<string, string>;
  /** Opt in to keyboard-accessible horizontal scrolling of ordinary code blocks. */
  focusCodeBlocks?: boolean;
  /** Presentation only. Never treat hiding diagram source as a security boundary. */
  showDiagramSource?: boolean;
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
    <InteractiveContext.Provider value={interactive}>
    <AssetResolverContext.Provider value={resolveAsset}>
      <FocusCodeBlocksContext.Provider value={focusCodeBlocks}>
      <DiagramSourceContext.Provider value={showDiagramSource}>
        <ReactMarkdown skipHtml components={secureComponents} urlTransform={urlTransform}
        remarkPlugins={headingIds ? [remarkGfm, remarkHeadingIds(headingIds)] : [remarkGfm]}>
          {children}
        </ReactMarkdown>
      </DiagramSourceContext.Provider>
      </FocusCodeBlocksContext.Provider>
    </AssetResolverContext.Provider>
    </InteractiveContext.Provider>
  );
}
