/**
 * The API reference of every registry item, read from its code: the signatures, types and comments of
 * what its published entry files export. The item pages (`/primitives/<slug>`, `/examples/<slug>`) and
 * their Markdown both print this data, so neither can drift from the code or from each other.
 *
 * `generate-registry-api.mjs` writes it to `generated/registry-site/<kind>/<slug>.json`. It is site data,
 * not part of the public `/api/registry/v1` contract. The shape is `ApiReference` in `lib/registry-site.ts`.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const docsRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const registryRoot = join(docsRoot, "registry") + sep;

/** A signature longer than this gets one parameter per line. */
const LINE = 48;
/** An inferred type longer than this says nothing in one line; `…` stands for it. */
const LONGEST_TYPE = 90;

const typeFlags =
  ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

const oneLine = (text) => text.replace(/\s+/g, " ").trim();
const legal = /copyright|licen[cs]e|SPDX/i;

/** Joins comment lines into paragraphs; a legal header is not a description. */
function description(text) {
  const clean = text
    .split(/\n\s*\n/)
    .map(oneLine)
    .filter(Boolean)
    .join("\n\n");
  return clean && !legal.test(clean) ? clean : undefined;
}

function jsDoc(node) {
  // The comment of `export const x = …` belongs to the statement around the declaration.
  const owner = ts.isVariableDeclaration(node) ? node.parent.parent : node;
  const last = ts.getJSDocCommentsAndTags(owner).filter(ts.isJSDoc).at(-1);
  if (!last?.comment) return undefined;
  // A blank line after it means it describes the file, not the first export.
  const between = owner.getSourceFile().text.slice(last.end, owner.getStart());
  return /\n\s*\n/.test(between) ? undefined : description(ts.getTextOfJSDocComment(last.comment) ?? "");
}

/** `name(a, b): R`, on one line when it fits and one parameter per line otherwise. */
function callText(name, parameters, tail) {
  const line = `${name}(${parameters.join(", ")})${tail}`;
  if (line.length <= LINE || parameters.length === 0) return line;
  return `${name}(\n${parameters.map((parameter) => `  ${parameter},`).join("\n")}\n)${tail}`;
}

/** A type over several lines, as its author laid it out, with every comment as `//` lines. */
function laidOut(text) {
  return text.replace(/^([ \t]*)\/\*\*?([\s\S]*?)\*\//gm, (_, indent, comment) =>
    comment
      .split("\n")
      .map((line) => line.replace(/^\s*\*? ?/, "").trim())
      .filter(Boolean)
      .map((line) => `${indent}// ${line}`)
      .join("\n"));
}

function typescriptReader(files) {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(docsRoot, "tsconfig.json"),
    { noEmit: true },
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic() {} },
  );
  const program = ts.createProgram(
    [join(docsRoot, "wgsl.d.ts"), join(docsRoot, "webgpu-types.d.ts"), ...files],
    { ...config.options, incremental: false, plugins: undefined, types: [] },
  );
  const checker = program.getTypeChecker();

  const printed = (type) => {
    const text = oneLine(checker.typeToString(type, undefined, typeFlags));
    return text.length > LONGEST_TYPE ? "…" : text;
  };
  /** Short aliases a file keeps to itself, such as `type Vec3 = …`: a reader cannot look them up. */
  const privateAliases = new Map();
  function aliasesOf(source) {
    if (!privateAliases.has(source)) {
      const aliases = source.statements.filter(
        (statement) => ts.isTypeAliasDeclaration(statement) && !statement.typeParameters && !statement.modifiers?.length && statement.type.getText().length <= 40,
      );
      privateAliases.set(source, new Map(aliases.map((alias) => [alias.name.text, oneLine(alias.type.getText())])));
    }
    return privateAliases.get(source);
  }
  /** A type as the code writes it, without comments and with private aliases spelled out. */
  function typeText(node) {
    const aliases = aliasesOf(node.getSourceFile());
    const text = oneLine(node.getText().replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""));
    return aliases.size === 0 ? text : text.replace(/\b[A-Z]\w*\b/gi, (word) => aliases.get(word) ?? word);
  }
  const written = (node, fallback) => (node ? typeText(node) : printed(fallback()));

  function parameterText(parameter, index) {
    const named = ts.isIdentifier(parameter.name);
    const name = named ? parameter.name.text : index === 0 ? "options" : `options${index + 1}`;
    const optional = parameter.questionToken || parameter.initializer ? "?" : "";
    const rest = parameter.dotDotDotToken ? "..." : "";
    return `${rest}${name}${optional}: ${written(parameter.type, () => checker.getTypeAtLocation(parameter))}`;
  }

  /** The members a reader can use, from an interface or from the object a function returns. */
  function membersOf(type) {
    return checker.getPropertiesOfType(type).flatMap((property) => {
      const declaration = property.declarations?.[0];
      // Members the item inherits from a library type are that library's documentation.
      if (!declaration?.getSourceFile().fileName.startsWith(registryRoot)) return [];
      const optional = property.flags & ts.SymbolFlags.Optional ? "?" : "";
      const memberType = checker.getTypeOfSymbolAtLocation(property, declaration);
      const node =
        ts.isMethodSignature(declaration) || ts.isMethodDeclaration(declaration)
          ? declaration
          : ts.isPropertyAssignment(declaration) && (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer))
            ? declaration.initializer
            : undefined;
      const text = description(ts.displayPartsToString(property.getDocumentationComment(checker)));
      if (node) {
        const result = written(node.type, () => checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(node)));
        return [{ signature: callText(`${property.name}${optional}`, node.parameters.map(parameterText), `: ${result}`), description: text }];
      }
      const annotation = ts.isPropertySignature(declaration) ? declaration.type : undefined;
      const value = annotation ? written(annotation) : printed(memberType);
      return [{ signature: `${property.name}${optional}: ${value}`, description: text }];
    });
  }

  /** The exported types of the item that `node` names, in reading order. */
  function typeNamesIn(nodes, exported) {
    const names = [];
    const visit = (node) => {
      if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && exported.has(node.typeName.text)) {
        if (!names.includes(node.typeName.text)) names.push(node.typeName.text);
      }
      ts.forEachChild(node, visit);
    };
    for (const node of nodes) if (node) visit(node);
    return names;
  }

  function functionEntry(name, node, exported) {
    const entry = { name, kind: "function", description: undefined, returns: [], accepts: [] };
    let result;
    if (node.type) result = typeText(node.type);
    else {
      const type = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(node));
      const awaited = checker.getAwaitedType(type) ?? type;
      const anonymous = awaited.symbol?.name === "__object" || awaited.symbol?.name === "__type";
      if (anonymous && !awaited.aliasSymbol && checker.getPropertiesOfType(awaited).length > 0) {
        entry.members = membersOf(awaited);
        result = awaited === type ? "{ … }" : "Promise<{ … }>";
      } else result = printed(type);
    }
    entry.signature = callText(name, node.parameters.map(parameterText), `: ${result}`);
    entry.returns = typeNamesIn([node.type], exported);
    entry.accepts = typeNamesIn(node.parameters.map((parameter) => parameter.type), exported);
    return entry;
  }

  return function read(path) {
    const source = program.getSourceFile(path);
    const symbol = source && checker.getSymbolAtLocation(source);
    if (!symbol) return [];
    const exports = checker
      .getExportsOfModule(symbol)
      .map((entry) => (entry.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(entry) : entry))
      .flatMap((entry) => {
        const declaration = entry.declarations?.find((node) => node.getSourceFile().fileName.startsWith(registryRoot));
        return declaration && entry.name !== "default" ? [{ name: entry.name, declaration }] : [];
      });
    const isType = ({ declaration }) => ts.isInterfaceDeclaration(declaration) || ts.isTypeAliasDeclaration(declaration);
    const exported = new Set(exports.filter(isType).map(({ name }) => name));

    return exports.map(({ name, declaration }) => {
      const text = jsDoc(declaration);
      if (ts.isFunctionDeclaration(declaration)) return { ...functionEntry(name, declaration, exported), description: text };
      if (ts.isVariableDeclaration(declaration)) {
        const value = declaration.initializer;
        if (value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) {
          return { ...functionEntry(name, value, exported), description: text };
        }
        const literal = value && oneLine(value.getText()).replace(/ as const$/, "");
        const short = literal && literal.length <= LINE - name.length && !literal.includes("=>");
        return {
          name,
          kind: "value",
          signature: short ? `${name} = ${literal}` : `${name}: ${printed(checker.getTypeAtLocation(declaration))}`,
          description: text,
        };
      }
      if (isType({ declaration })) {
        const type = checker.getTypeAtLocation(declaration);
        // One list of fields cannot say "either this or that", so a type with alternatives stays as written.
        const either = !ts.isInterfaceDeclaration(declaration) && type.isUnion() && declaration.type.getText().includes("{");
        const object = !either && (ts.isInterfaceDeclaration(declaration) || ts.isTypeLiteralNode(declaration.type) || ts.isIntersectionTypeNode(declaration.type));
        const members = object ? membersOf(type) : [];
        const value = either ? laidOut(declaration.type.getText()) : !object && typeText(declaration.type);
        return {
          name,
          kind: "type",
          signature: members.length > 0 || !value ? name : `${name} = ${value}`,
          description: text,
          ...(members.length > 0 && { members }),
        };
      }
      return { name, kind: "value", signature: name, description: text };
    });
  };
}

/** The comment lines that end right above `index`, without their slashes. */
function wgslComment(text, index) {
  const lines = text.slice(0, index).split("\n").slice(0, -1);
  const found = [];
  for (let line = lines.pop(); line !== undefined && /^\s*\/\//.test(line); line = lines.pop()) {
    found.unshift(line.replace(/^\s*\/\/+ ?/, ""));
  }
  return description(found.join("\n"));
}

/** The text up to the bracket that closes the one at `open`. */
function balanced(text, open, close) {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === text[open]) depth++;
    else if (text[index] === close && --depth === 0) return text.slice(open + 1, index);
  }
  return text.slice(open + 1);
}

/** Splits on commas outside `<…>` and `(…)`. */
function commaParts(text) {
  const parts = [];
  let depth = 0;
  let part = "";
  for (const character of text) {
    if ("<([".includes(character)) depth++;
    else if (">)]".includes(character)) depth--;
    if (character === "," && depth === 0) {
      parts.push(part);
      part = "";
    } else part += character;
  }
  return [...parts, part].map(oneLine).filter(Boolean);
}

const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const withoutAttributes = (text) => oneLine(text.replace(/@\w+(?:\([^)]*\))?/g, ""));

function structMembers(body) {
  const members = [];
  let comment = [];
  for (const line of body.split("\n")) {
    const [code, ...rest] = line.split("//");
    const note = rest.join("//").trim();
    if (!code.trim()) {
      comment = note ? [...comment, note] : [];
      continue;
    }
    for (const part of commaParts(withoutAttributes(code))) {
      members.push({ signature: part, description: description([...comment, note].join("\n")) });
    }
    comment = [];
  }
  return members;
}

/** What a WGSL module exports: its functions, structs and constants with the comments above them. */
export function readWgsl(text) {
  const entries = [];
  for (const match of text.matchAll(/^[ \t]*export\s+(fn|struct|const|alias|override)\s+([A-Za-z_]\w*)/gm)) {
    const [head, keyword, name] = match;
    const after = match.index + head.length;
    const base = { name, description: wgslComment(text, match.index) };
    if (keyword === "fn") {
      const open = text.indexOf("(", after);
      const parameters = balanced(text, open, ")");
      const tail = withoutAttributes(withoutComments(text.slice(open + parameters.length + 2, text.indexOf("{", open + parameters.length + 2))));
      const list = commaParts(withoutAttributes(withoutComments(parameters)));
      entries.push({ ...base, kind: "function", signature: callText(name, list, tail ? ` ${tail}` : "") });
    } else if (keyword === "struct") {
      entries.push({ ...base, kind: "type", signature: name, members: structMembers(balanced(text, text.indexOf("{", after), "}")) });
    } else {
      const value = oneLine(withoutComments(text.slice(after, text.indexOf(";", after))));
      entries.push({ ...base, kind: keyword === "alias" ? "type" : "value", signature: `${name}${value.startsWith(":") ? "" : " "}${value}`.slice(0, 200) });
    }
  }
  return entries;
}

/** The body of a README's `## Use` section, which shows the exports a reader needs first. */
function useSection(readme) {
  return /^## Use[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(readme)?.[1] ?? "";
}

/** The code of the `## Use` fences in one language: what a reader needs first, in order. */
function usedCode(use, language) {
  return [...use.matchAll(/^```(\w+)\n([\s\S]*?)^```/gm)]
    .filter((fence) => fence[1] === language)
    .map((fence) => fence[2])
    .join("\n");
}

/**
 * Reading order: the functions the README calls, in its order, each followed by the types it returns
 * and accepts; then the other functions, types and constants in the order of the code.
 */
function inReadingOrder(entries, use) {
  const place = new Map(entries.map((entry) => {
    const index = entry.kind === "function" ? use.search(new RegExp(`\\b${entry.name}\\b`)) : -1;
    return [entry, index < 0 ? Number.POSITIVE_INFINITY : index];
  }));
  const functions = entries
    .filter(({ kind }) => kind === "function")
    .sort((a, b) => (place.get(a) === place.get(b) ? 0 : place.get(a) - place.get(b)));
  const types = new Map(entries.filter(({ kind }) => kind === "type").map((entry) => [entry.name, entry]));
  const ordered = [];
  const take = (names, role) => {
    for (const name of names ?? []) {
      const type = types.get(name);
      if (!type) continue;
      types.delete(name);
      ordered.push({ ...type, role });
    }
  };
  for (const { returns, accepts, ...entry } of functions) {
    ordered.push(entry);
    if (place.get(functions.find(({ name }) => name === entry.name)) === Number.POSITIVE_INFINITY) continue;
    take(returns, "returns");
    take(accepts, "accepts");
  }
  return [...ordered, ...types.values(), ...entries.filter(({ kind }) => kind === "value")];
}

const compact = (value) => JSON.parse(JSON.stringify(value));

/**
 * The reference of each item, keyed by `<kind>/<slug>`. `items` are `{ kind, slug, dir, modules }`,
 * where `modules` are the entry files whose exports the registry index publishes. An example's shaders
 * are its own passes, so only its TypeScript counts as API.
 */
export function buildReferences(items) {
  const isScript = (path) => [".ts", ".tsx"].includes(extname(path));
  const read = typescriptReader(items.flatMap(({ dir, modules }) => modules.filter(isScript).map((path) => join(dir, path))));
  const references = new Map();
  for (const { kind, slug, dir, modules } of items) {
    const readme = join(dir, "README.md");
    const use = existsSync(readme) ? useSection(readFileSync(readme, "utf8")) : "";
    const typescript = [];
    const wgsl = [];
    const seen = new Set();
    for (const path of modules) {
      if (isScript(path)) {
        for (const entry of read(join(dir, path))) {
          if (seen.has(entry.name)) continue;
          seen.add(entry.name);
          typescript.push({ ...entry, module: `./${path.replace(/\.tsx?$/, "")}` });
        }
      } else if (path.endsWith(".wgsl") && kind === "primitive") {
        wgsl.push(...readWgsl(readFileSync(join(dir, path), "utf8")).map((entry) => ({ ...entry, module: `./${path}` })));
      }
    }
    const shaderFirst = use.indexOf("```wgsl") >= 0 && (use.indexOf("```ts") < 0 || use.indexOf("```wgsl") < use.indexOf("```ts"));
    references.set(`${kind}/${slug}`, compact({
      shaderFirst: shaderFirst || typescript.length === 0,
      typescript: inReadingOrder(typescript, usedCode(use, "ts")),
      wgsl: inReadingOrder(wgsl, usedCode(use, "wgsl")),
    }));
  }
  return references;
}
