/**
 * Every file the live page of a registry example runs on: `page.tsx`, what it imports and what those
 * import, across the registry and the docs app. `Open in v0` sends these files, because the scene alone
 * has nothing that mounts it. Type-only imports are left out: they disappear when the code is compiled,
 * and following them would pull in the site's own metadata.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const docsRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scripts = new Set([".ts", ".tsx", ".mts", ".mjs", ".js"]);

function resolveModule(base) {
  for (const path of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(path) && statSync(path).isFile()) return path;
  }
  return undefined;
}

/** `import`, `export … from`, `import()` and `new URL(…, import.meta.url)`, without type-only ones. */
function scriptSpecifiers(path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const onlyTypes = (elements) => elements?.length > 0 && elements.every(({ isTypeOnly }) => isTypeOnly);
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const named = clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : undefined;
      if (!clause?.isTypeOnly && !(onlyTypes(named) && !clause.name)) found.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const named = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements : undefined;
      if (!node.isTypeOnly && !onlyTypes(named)) found.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteralLike(node.arguments[0])) {
      found.push(node.arguments[0].text);
    } else if (ts.isNewExpression(node) && node.expression.getText() === "URL" && node.arguments?.length === 2 && node.arguments[1].getText() === "import.meta.url" && ts.isStringLiteralLike(node.arguments[0])) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function specifiers(path, text) {
  if (scripts.has(extname(path))) return scriptSpecifiers(path, text);
  if (!path.endsWith(".wgsl")) return [];
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  return [...code.matchAll(/(?:\bfrom|\bimport)\s*["']([^"']+)["']/g)].map((match) => match[1]);
}

/** The page's files, relative to `apps/docs`, and the npm packages they import. */
export function pageFiles(itemDir) {
  const entry = join(itemDir, "page.tsx");
  if (!existsSync(entry)) return undefined;
  const files = new Set();
  const packages = new Set();
  const queue = [entry];
  while (queue.length > 0) {
    const path = queue.pop();
    if (files.has(path)) continue;
    files.add(path);
    for (const specifier of specifiers(path, readFileSync(path, "utf8"))) {
      const name = specifier.replace(/\?.*$/, "");
      if (!name.startsWith(".") && !name.startsWith("@/")) {
        const parts = name.split("/");
        packages.add(name.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]);
        continue;
      }
      const target = resolveModule(name.startsWith("@/") ? join(docsRoot, name.slice(2)) : resolve(dirname(path), name));
      if (!target) throw new Error(`${relative(docsRoot, path)} imports ${specifier}, which does not resolve`);
      queue.push(target);
    }
  }
  return {
    files: [...files].map((path) => relative(docsRoot, path).split(sep).join(posix.sep)).sort(),
    packages: [...packages].sort(),
  };
}
