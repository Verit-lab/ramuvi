import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

/**
 * Guard against bypassing the shared renderer as new Notion/AI/Library
 * integrations arrive. Browser E2E separately verifies actual DOM safety.
 */
test("11.4 all content preview surfaces use the same safe Markdown renderer", () => {
  for (const path of [
    "components/LibraryContentViews.tsx",
    "components/SegmentedMarkdown.tsx",
    "components/DraftReviewWorkspace.tsx",
    "components/ProjectedMaterialReader.tsx",
  ]) {
    const source = readFileSync(resolve(process.cwd(), path), "utf8");
    assert.match(source, /<SafeMarkdown\b/, path);
    assert.doesNotMatch(source, /from ["']react-markdown["']/, path);
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|rehypeRaw|srcDoc=/, path);
  }
  // v0.13.1: Learn and offline segment Notion callouts exactly like the Library and projector.
  assert.match(readFileSync(resolve(process.cwd(), "components/study/JourneyContentReader.tsx"), "utf8"), /<SegmentedMarkdown\b/);
  const offline = readFileSync(resolve(process.cwd(), "components/offline/OfflineJourneys.tsx"), "utf8");
  assert.match(offline, /splitNotionAsides\(content\.body/);
  assert.match(offline, /<SafeMarkdown\b/);
  const policy = readFileSync(resolve(process.cwd(), "components/SafeMarkdown.tsx"), "utf8");
  assert.match(policy, /skipHtml/);
  // v0.13.0 (ADR-0081): only managed media, only through the reader's resolver.
  assert.match(policy, /if \(assetId && resolveAsset\) \{\s*return <ContentImage/);
  // v0.13.1: anything else is never fetched — no <img> element exists in the policy — and
  // is reported as a text note instead of disappearing silently.
  assert.doesNotMatch(policy, /<img\b/);
  assert.match(policy, /Imagem externa não importada/);
  // Overrides keep a stable identity: inline functions would remount images on every render.
  assert.match(policy, /img: MarkdownImage,/);
  assert.match(policy, /pre: MarkdownPre,/);
  assert.match(policy, /key === "src" && url\.startsWith\(ASSET_SCHEME\) \? url : defaultUrlTransform\(url\)/);
  assert.match(policy, /input:\s*\(\)\s*=>\s*null/);
  assert.match(policy, /a:\s*\(\{/);
  assert.match(policy, /noopener noreferrer/);
  assert.match(policy, /linkMode/);
  assert.doesNotMatch(policy, /rehypeRaw|dangerouslySetInnerHTML/);
});

test("11.4 theme bootstrap is static code, not a Markdown HTML sink", () => {
  const layout = readFileSync(resolve(process.cwd(), "app/layout.tsx"), "utf8");
  assert.match(layout, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(layout, /content\.body|markdown|resource\.body/i);
});
