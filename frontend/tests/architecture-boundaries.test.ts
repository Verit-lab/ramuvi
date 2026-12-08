import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import test from "node:test";
import ts from "typescript";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Guard the existing dependency direction and single transport seam, not arbitrary domain cycles. */
function violations(file: string, text: string): string[] {
  file = file.replaceAll("\\", "/");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  function checkImport(module: ts.Expression | undefined) {
    if (!module || !ts.isStringLiteralLike(module)) return;
    const target = module.text.startsWith("@/") ? module.text.slice(2)
      : module.text.startsWith(".") ? posix.normalize(posix.join(posix.dirname(file), module.text)) : "";
    if (/^(app|components)(\/|$)/.test(target)) found.push(`UI dependency: ${module.text}`);
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) checkImport(node.moduleSpecifier);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) checkImport(node.argument.literal);
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === "require")) checkImport(node.arguments[0]);
      const rawFetch = ts.isIdentifier(callee) && callee.text === "fetch"
        || ts.isPropertyAccessExpression(callee) && callee.name.text === "fetch"
          && ts.isIdentifier(callee.expression) && ["window", "globalThis", "self"].includes(callee.expression.text);
      if (rawFetch && file !== "lib/auth-api.ts") found.push("direct fetch outside transport");
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

test("architectural guard recognizes boundary violations and legal dependencies", () => {
  const bad = `import { Widget } from "@/components/Widget"; export * from "../../app/foo"; type T = import("@/components/T").T; import("../../components/Lazy"); require("@/app/foo"); fetch("/api/x"); globalThis.fetch("/api/y");`;
  assert.equal(violations("lib/domain/client.ts", bad).length, 7);
  assert.deepEqual(violations("lib/domain/client.ts", 'import { apiRequest } from "../http/client"; import type { State } from "../types"; apiRequest("/api/x");'), []);
  assert.deepEqual(violations("lib/auth-api.ts", 'fetch("/api/auth/csrf");'), []);
});

test("frontend lib never imports presentation or bypasses the HTTP transport", () => {
  const errors = sourceFiles("lib").flatMap(file => violations(file, readFileSync(file, "utf8")).map(error => `${file}: ${error}`));
  assert.deepEqual(errors, [], "Move UI dependencies outward; use apiFetch/apiRequest for HTTP instead of direct fetch.");
});
