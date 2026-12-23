#!/usr/bin/env node
/**
 * Publishes the registry catalogue (every primitive and example under apps/docs/registry) as the
 * static tree the docs app serves at /api/registry/v1 and the hosted MCP reads directly:
 *
 *   generated/registry-api/index.json
 *   generated/registry-api/<kind>/<slug>/manifest.json
 *   generated/registry-api/<kind>/<slug>/files/<path>.raw
 *
 * Membership and metadata come from the registry checker's loader (`loadItems`), the file inventory
 * from its install rule (`isInstalled`) and the import graph, and `uses` from `meta.uses`, which the
 * checker proves equal to the code imports. Nothing is copied by directory: a file ships because a
 * role or an import names it, or `lib/registry-api/authored.mjs` reviews it. An item whose tree is
 * incomplete is still published for reading, with `canPull: false` and the reason.
 *
 * What only the site needs is written beside it, in generated/registry-site/<kind>/<slug>.json: the API
 * reference it prints (`registry-reference.mjs`) and the files behind a live page
 * (`registry-page-files.mjs`). It is not part of the public tree.
 *
 *   node scripts/generate-registry-api.mjs            write the tree
 *   node scripts/generate-registry-api.mjs --check    build it in memory and report, write nothing
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, rename, rm, writeFile, lstat, readFile } from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

import { checkDependencies, checkItemImports, isInstalled, loadItems } from "../../../scripts/check-registry.mjs";
import { isActiveRegistryItem } from "../lib/retired-examples.mjs";
import { authoredItems, reviewedFiles } from "../lib/registry-api/authored.mjs";
import { pageFiles } from "./registry-page-files.mjs";
import { buildReferences } from "./registry-reference.mjs";

const docsRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(docsRoot, "../..");

/** The limits the registry client enforces; an artifact over one could never be read. */
export const REGISTRY_LIMITS = { index: 1024 * 1024, manifest: 256 * 1024, file: 4 * 1024 * 1024, files: 1024 };
export const REGISTRY_ROLES = ["wgsl", "typescript", "pass", "readme", "asset", "source", "notice"];

const sourceExtensions = new Set([".ts", ".tsx", ".mts", ".mjs", ".js", ".wgsl"]);
const scriptExtensions = new Set([".ts", ".tsx", ".mts", ".mjs", ".js"]);
const safePath = /^[a-zA-Z0-9_./-]+$/;
const noticeName = /^(?:ofl|licen[cs]e|notice|copying)(?:\.[a-z]+)?$/i;
// Site-absolute URLs under apps/docs/public (or staged there at build time), never item files.
const publicAsset = /(["'`])(\/(?:examples|models|ort|registry|hero)\/[^"'`\s?#]*)/g;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const qualified = (item) => `${item.kind}:${item.slug}`;
const posix = (path) => path.split(sep).join("/");

function walk(dir, prefix = "") {
  const files = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...walk(dir, path));
    else if (entry.isFile()) files.push(path);
    else throw new Error(`Expected regular registry file: ${path}`);
  }
  return files.sort();
}

function resolveImport(base) {
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

/** The package an import names (`vgpu/scene` -> `vgpu`), or undefined for a Node builtin. */
function packageName(specifier) {
  if (specifier.startsWith("node:")) return undefined;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** Static and dynamic import specifiers of a TypeScript or WGSL file, without executing it. */
function importsOf(source) {
  return ts.preProcessFile(source, true, true).importedFiles.map(({ fileName }) => fileName.replace(/\?.*$/, ""));
}

/** Names a TypeScript module exports at run time: no types, no default. */
function typescriptExports(path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = [];
  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) ?? [] : [];
    const has = (kind) => modifiers.some((modifier) => modifier.kind === kind);
    if (has(ts.SyntaxKind.ExportKeyword) && !has(ts.SyntaxKind.DefaultKeyword) && !has(ts.SyntaxKind.DeclareKeyword)) {
      if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) {
        if (statement.name) names.push(statement.name.text);
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text);
        }
      }
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) {
        if (!element.isTypeOnly) names.push(element.name.text);
      }
    }
  }
  return names;
}

function wgslExports(text) {
  const source = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  return [...source.matchAll(/^\s*export\s+(?:fn|struct|const|alias|override)\s+([A-Za-z_][A-Za-z0-9_]*)/gm)].map((match) => match[1]);
}

/** The first sentence of a description, capped: the index stays compact, the manifest has it all. */
export function summarize(description) {
  const text = description.replace(/\s+/g, " ").trim();
  let summary = /^(.{40,}?[.!?])(?=\s+[A-Z`]|$)/.exec(text)?.[1] ?? text;
  if (summary.length > 180) summary = `${summary.slice(0, 177).replace(/\s+\S*$/, "")}…`;
  return summary;
}

function repositoryLicence() {
  const lines = readFileSync(join(repoRoot, "LICENSE"), "utf8").split("\n").map((line) => line.trim()).filter(Boolean);
  const copyright = lines.find((line) => line.startsWith("Copyright"));
  if (!copyright) throw new Error("LICENSE has no copyright line");
  return `${lines[0]}, ${copyright}`;
}

/** Every designated header or licence file must carry its own notice. Demo credits stay local. */
export function hasRequiredNotices(copy, files, published, read) {
  if (!copy.notice || !copy.noticeFiles?.length) return false;
  // Keep initials and punctuation inside a credit (e.g. Frances Y. Kuo).
  const credit = copy.notice.startsWith("Copyright")
    ? copy.notice.split(/\. (?:All rights reserved|Full MIT|The MIT License)| \((?:full|MIT text)/i)[0]
    : undefined;
  const licence = /\bOFL\b/i.test(copy.licence) ? /open font license/i
    : /\bBSD\b/i.test(copy.licence) ? /redistribution and use/i
    : /\bMIT\b/i.test(copy.licence) ? /permission is hereby granted/i : undefined;
  if (!licence) return false;
  return copy.noticeFiles.every((path) => {
    const demo = path.startsWith("demo/") && (files.page?.includes(path) || files.demo?.includes(path));
    if (!demo && !published.includes(path)) return false;
    const text = read(path);
    return !!text && (credit ? text.includes(credit) : /copyright/i.test(text)) &&
      licence.test(text);
  });
}

/**
 * The published files of one item, in order, with what blocks pulling it.
 *
 * An example with an ordered `files` list publishes exactly that list. An item with files by role
 * publishes its primary files, the reviewed auxiliary modules and everything they import inside the
 * folder. Either way a published file may import only published files, primitives in `uses` and
 * packages; anything else is a blocker, not a silent omission.
 */
function inventory(item, items) {
  const id = qualified(item);
  const files = item.meta.files ?? {};
  const ordered = Array.isArray(files);
  const all = walk(item.dir);
  const present = new Set(all);
  const review = reviewedFiles[id] ?? {};
  const blockers = [];
  const packages = new Set();
  const inputs = [];
  let importsWgsl = false;

  for (const path of [...(review.include ?? []), ...Object.keys(review.exclude ?? {})]) {
    if (ordered || !present.has(path) || !isInstalled(item, path)) {
      throw new Error(`lib/registry-api/authored.mjs reviews ${id} ${path}, which is not an installed file of a role-based item`);
    }
  }

  const passes = ordered ? [] : [files.passes ?? []].flat();
  const roots = ordered ? [...files] : [files.typescript, files.wgsl, ...passes, ...(review.include ?? [])].filter(Boolean);
  const published = [];
  const seen = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    if (!present.has(path)) throw new Error(`${id}: meta.ts lists ${path}, which does not exist`);
    published.push(path);
    if (!sourceExtensions.has(extname(path))) continue;
    const source = readFileSync(join(item.dir, path), "utf8");
    for (const match of source.matchAll(publicAsset)) {
      const line = `Runtime asset ${match[2]} (a site-absolute URL in ${path}): not among these files, the host app must serve it.`;
      if (!inputs.includes(line)) inputs.push(line);
    }
    for (const specifier of importsOf(source)) {
      if (!specifier.startsWith(".")) {
        if (specifier.startsWith("@/") || specifier.startsWith("/")) blockers.push(`${path} imports ${specifier}, an app path outside the item`);
        else if (packageName(specifier)) packages.add(packageName(specifier));
        continue;
      }
      if (specifier.endsWith(".wgsl") && scriptExtensions.has(extname(path))) importsWgsl = true;
      const target = resolveImport(resolve(item.dir, dirname(path), specifier));
      if (!target) {
        blockers.push(`${path} imports ${specifier}, which does not resolve`);
        continue;
      }
      const owner = items.find((other) => target.startsWith(`${other.dir}${sep}`));
      if (owner === item) {
        const local = posix(relative(item.dir, target));
        if (ordered && !files.includes(local)) blockers.push(`${path} imports ${specifier}, which is not in the published file list`);
        else if (!ordered && !isInstalled(item, local)) blockers.push(`${path} imports ${specifier}, which is not an installed file`);
        else queue.push(local);
      } else if (!owner) {
        blockers.push(`${path} imports ${specifier}, outside every registry item`);
      } else if (owner.kind !== "primitive" || !(item.meta.uses ?? []).includes(owner.slug)) {
        blockers.push(`${path} imports ${qualified(owner)}, which is not in uses`);
      }
    }
  }

  // The checker proves `uses` and `dependencies` equal the imports of the installed files.
  const checks = [checkItemImports(item, items), ...(typeof item.apiOrder === "number" ? [] : [checkDependencies(item, items)])];
  for (const result of checks) {
    if (!result.ok) blockers.push(`registry check fails: ${result.detail}`);
  }

  // Licence files ship alongside the code they cover. Source headers keep their normal roles.
  const attribution = item.meta.attribution ?? [];
  const isNotice = (path) => noticeName.test(basename(path));
  if (!ordered) {
    for (const path of all) {
      if (seen.has(path) || path === "README.md" || !isInstalled(item, path)) continue;
      if (isNotice(path)) published.push(path);
      else if (!(path in (review.exclude ?? {}))) blockers.push(`${path} is installed by the checker's rule but nothing imports it and it is not reviewed`);
    }
  }
  if (present.has("README.md") && !seen.has("README.md")) published.push("README.md");
  if (id === "example:typegpu-liquid-glass") {
    inputs.push("The renderer requires the unplugin-typegpu/babel transform for use gpu functions.");
    blockers.push("Requires the site’s TypeGPU build transform; inspect the source instead");
  }
  const readNotice = (path) => present.has(path) ? readFileSync(join(item.dir, path), "utf8") : undefined;
  for (const copy of attribution) {
    if (!hasRequiredNotices(copy, files, published, readNotice)) blockers.push(`Required notice not located for ${copy.what}`);
  }

  const role = (path, index) => {
    if (path === "README.md") return "readme";
    if (isNotice(path)) return "notice";
    if (!ordered && path === files.wgsl) return "wgsl";
    if (!ordered && path === files.typescript) return "typescript";
    if (passes.includes(path)) return "pass";
    if (ordered && index === 0 && scriptExtensions.has(extname(path))) return "typescript";
    if (ordered && path.endsWith(".wgsl")) return "wgsl";
    return sourceExtensions.has(extname(path)) ? "source" : "asset";
  };

  const entries = [];
  const folded = new Set();
  for (const [index, path] of published.entries()) {
    const bytes = readFileSync(join(item.dir, path));
    const fold = path.normalize("NFC").toLowerCase();
    if (!safePath.test(path)) blockers.push(`${path} has characters the registry does not publish`);
    else if (bytes.byteLength > REGISTRY_LIMITS.file) blockers.push(`${path} is ${bytes.byteLength} bytes, over the ${REGISTRY_LIMITS.file}-byte file limit`);
    else if (folded.has(fold)) blockers.push(`${path} collides with another file on a case-insensitive disk`);
    else {
      folded.add(fold);
      entries.push({ path, role: role(path, index), bytes });
    }
  }
  if (folded.has("license")) throw new Error(`${id}: reserved path LICENSE`);
  entries.push({ path: "LICENSE", role: "notice", bytes: readFileSync(join(repoRoot, "LICENSE")) });
  if (entries.length > REGISTRY_LIMITS.files) throw new Error(`${id} publishes ${entries.length} files, over the limit`);

  const exports = [];
  const modules = ordered ? [] : [files.typescript, ...(review.include ?? []), files.wgsl].filter(Boolean);
  if (!ordered) {
    for (const path of modules) {
      const text = readFileSync(join(item.dir, path), "utf8");
      const names = path.endsWith(".wgsl") ? wgslExports(text) : scriptExtensions.has(extname(path)) ? typescriptExports(path, text) : [];
      for (const name of names) if (!exports.includes(name)) exports.push(name);
    }
  }
  return { entries, blockers, packages: [...packages].sort(), inputs, exports, modules, importsWgsl };
}

function notices(item, licence) {
  const { meta } = item;
  const lines = [
    meta.licence ? `Item licence: ${meta.licence}` : "Item licence: not recorded in its metadata.",
    `Repository licence: ${licence}`,
  ];
  for (const copied of meta.attribution ?? []) {
    lines.push(`Copied material: ${copied.what} Licence: ${copied.licence}. Source: ${copied.url}${copied.notice ? ` Notice: ${copied.notice}` : ""}`);
  }
  return lines;
}

function checkAuthored(built) {
  const byId = new Map(built.map((entry) => [entry.id, entry]));
  for (const [id, authored] of Object.entries(authoredItems)) {
    const entry = byId.get(id);
    if (!entry) throw new Error(`lib/registry-api/authored.mjs describes ${id}, which is no registry item`);
    for (const name of authored.names ?? []) {
      if (!entry.exports.includes(name)) throw new Error(`authored.mjs: ${id} does not export ${name}`);
    }
    for (const alias of authored.aliases ?? []) {
      const avoided = (entry.item.meta.avoidNames ?? []).some((name) => name.toLowerCase().includes(alias.toLowerCase()));
      if (avoided) throw new Error(`authored.mjs: alias '${alias}' of ${id} is excluded by avoidNames`);
    }
    for (const site of authored.callSites ?? []) {
      const file = byId.get(site.id)?.entries.find((candidate) => candidate.path === site.path);
      if (!file || !new TextDecoder().decode(file.bytes).includes(site.match)) {
        throw new Error(`authored.mjs: ${site.id} ${site.path} does not publish '${site.match}', the call site ${id} cites`);
      }
    }
  }
  for (const id of Object.keys(reviewedFiles)) {
    if (!byId.has(id)) throw new Error(`lib/registry-api/authored.mjs reviews files of ${id}, which is no registry item`);
  }
}

/**
 * Builds the whole tree in memory: `index` (the parsed index document), `artifacts`, a map from each
 * path relative to generated/registry-api to its bytes, and `site`, the site's own data per item.
 */
export async function buildRegistryApi({ root = docsRoot } = {}) {
  const items = (await loadItems(root)).filter(isActiveRegistryItem);
  const licence = repositoryLicence();
  const vgpuVersion = JSON.parse(readFileSync(join(repoRoot, "packages/vgpu-api/package.json"), "utf8")).version;
  const built = items.map((item) => ({ id: qualified(item), item, ...inventory(item, items) }));
  checkAuthored(built);

  // `canPull` covers the whole closure: a blocked primitive blocks everything that uses it.
  const byId = new Map(built.map((entry) => [entry.id, entry]));
  const blocked = new Map();
  const reason = (entry, path = []) => {
    if (blocked.has(entry.id)) return blocked.get(entry.id);
    if (path.includes(entry.id)) throw new Error(`uses has a cycle through ${entry.id}`);
    let result = entry.blockers.length > 0
      ? `${entry.blockers[0]}${entry.blockers.length > 1 ? ` (and ${entry.blockers.length - 1} more)` : ""}`
      : undefined;
    for (const slug of entry.item.meta.uses ?? []) {
      const dependency = byId.get(`primitive:${slug}`);
      if (!dependency) throw new Error(`${entry.id} uses '${slug}', which is no primitive`);
      const inherited = reason(dependency, [...path, entry.id]);
      if (inherited && !result) result = `Dependency ${dependency.id} cannot be pulled: ${inherited.replace(/^Dependency \S+ cannot be pulled: /, "")}`;
    }
    blocked.set(entry.id, result);
    return result;
  };

  const encoder = new TextEncoder();
  const artifacts = new Map();
  const summaries = [];
  for (const entry of built) {
    const { id, item } = entry;
    const { meta } = item;
    const authored = authoredItems[id] ?? {};
    const integration = [...(authored.integration ?? [])];
    if (entry.importsWgsl) {
      integration.push("Its TypeScript imports .wgsl files as modules: the bundler needs a WGSL loader (@vgpu/wgsl provides them).");
    }
    const manifest = {
      schemaVersion: 1,
      id,
      description: meta.description,
      packages: entry.packages,
      inputs: [...(authored.inputs ?? []), ...entry.inputs],
      integration,
      notices: notices(item, licence),
      files: entry.entries.map(({ path, role, bytes }) => ({ path, role, size: bytes.byteLength, sha256: sha256(bytes) })),
    };
    const manifestBytes = encoder.encode(`${JSON.stringify(manifest)}\n`);
    if (manifestBytes.byteLength > REGISTRY_LIMITS.manifest) throw new Error(`${id}: manifest is ${manifestBytes.byteLength} bytes, over the limit`);
    const base = `${item.kind}/${item.slug}`;
    artifacts.set(`${base}/manifest.json`, manifestBytes);
    for (const { path, bytes } of entry.entries) artifacts.set(`${base}/files/${path}.raw`, new Uint8Array(bytes));
    const blockedReason = reason(entry);
    summaries.push({
      id,
      kind: item.kind,
      slug: item.slug,
      title: meta.title,
      summary: summarize(meta.description),
      category: meta.category ?? "",
      aliases: [...(authored.aliases ?? [])],
      tags: [...(meta.tags ?? []), ...(meta.capabilities ?? [])],
      exports: entry.exports,
      uses: (meta.uses ?? []).map((slug) => `primitive:${slug}`),
      canPull: blockedReason === undefined,
      ...(blockedReason !== undefined && { blockedReason }),
      manifestSha256: sha256(manifestBytes),
    });
  }
  summaries.sort((a, b) => (a.id < b.id ? -1 : 1));
  const index = { schemaVersion: 1, vgpuVersion, items: summaries };
  const indexBytes = encoder.encode(`${JSON.stringify(index)}\n`);
  if (indexBytes.byteLength > REGISTRY_LIMITS.index) throw new Error(`index.json is ${indexBytes.byteLength} bytes, over the limit`);
  artifacts.set("index.json", indexBytes);
  // A downloadable example is a page with an ordered file list: it exports nothing and ships its page.
  const described = built.filter(({ item }) => typeof item.apiOrder !== "number");
  const references = buildReferences(described.map(({ item, modules }) => ({ kind: item.kind, slug: item.slug, dir: item.dir, modules })));
  const site = new Map(described.map(({ item }) => {
    const path = `${item.kind}/${item.slug}`;
    return [path, { api: references.get(path), ...(item.kind === "example" && { page: pageFiles(item.dir) }) }];
  }));
  return { index, artifacts, site };
}

// Replace only a tree written by this generator. Never remove a caller-supplied directory.
const marker = ".vgpu-registry";
const signature = "generated registry v1\n";
export async function writeRegistryApi(artifacts, output) {
  if (!output || basename(output) !== "registry-api") throw new Error("Invalid registry output directory");
  const staging = `${output}.${randomUUID()}.tmp`;
  const previous = `${output}.${randomUUID()}.old`;
  const exists = await lstat(output).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (exists && (!exists.isDirectory() || (await readFile(join(output, marker), "utf8").catch(() => null)) !== signature)) {
    throw new Error(`Refusing to replace an unrecognized directory: ${output}`);
  }
  await mkdir(dirname(output), { recursive: true });
  await mkdir(staging);
  try {
    await writeFile(join(staging, marker), signature);
    for (const [path, bytes] of artifacts) {
      if (!safePath.test(path) || path.split("/").some(part => !part || part === "." || part === "..")) throw new Error("Invalid registry artifact path");
      const file = join(staging, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, bytes);
    }
    if (exists) await rename(output, previous);
    try { await rename(staging, output); }
    catch (error) {
      if (exists) await rename(previous, output);
      throw error;
    }
    if (exists) await rm(previous, { recursive: true });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

/** Replaces `generated/registry-site`: one `<kind>/<slug>.json` per item but the downloadable examples. */
async function writeSiteData(site, output) {
  await rm(output, { recursive: true, force: true });
  for (const [path, data] of site) {
    const file = join(output, `${path}.json`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(data)}\n`);
  }
}

async function main(argv) {
  const check = argv.includes("--check");
  const unknown = argv.find((arg) => arg !== "--check");
  if (unknown) {
    console.error(`FAIL unknown argument ${unknown}`);
    return 1;
  }
  const output = resolve(docsRoot, "generated/registry-api");
  const { index, artifacts, site } = await buildRegistryApi();
  if (!check) {
    await writeRegistryApi(artifacts, output);
    await writeSiteData(site, resolve(docsRoot, "generated/registry-site"));
  }
  const inspectOnly = index.items.filter((item) => !item.canPull);
  for (const item of inspectOnly) console.error(`inspect-only ${item.id}: ${item.blockedReason}`);
  console.log(JSON.stringify({
    items: index.items.length,
    pullable: index.items.length - inspectOnly.length,
    inspectOnly: inspectOnly.length,
    artifacts: artifacts.size,
    bytes: [...artifacts.values()].reduce((total, bytes) => total + bytes.byteLength, 0),
    indexBytes: artifacts.get("index.json").byteLength,
    written: !check,
    output,
  }));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
