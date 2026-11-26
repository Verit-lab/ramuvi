import assert from "node:assert/strict";
import test from "node:test";
import { isNotionUrl } from "../lib/notion-url";

test("Notion links include modern app URLs but not lookalike hosts or arbitrary strings", () => {
  for (const url of ["https://app.notion.com/p/workspace/page", "https://workspace.notion.site/page", "https://www.notion.so/page"]) assert.equal(isNotionUrl(url), true);
  for (const url of ["https://app.notion.com.evil.test", "https://example.com/notion", "javascript:alert(1)", "https://user@app.notion.com"]) assert.equal(isNotionUrl(url), false);
});
