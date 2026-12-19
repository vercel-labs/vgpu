#!/usr/bin/env node
/**
 * Checks the shader registry items under apps/docs/registry.
 *
 *   pnpm registry:check                 every folder with a meta.ts
 *   pnpm registry:check <item>          matching slug(s) or registry-relative folder
 *   pnpm registry:check --demo <dir>    also run each item's demo/render.ts into <dir>
 *   pnpm registry:check --examples      only the README of each example in apps/docs/registry/examples
 *
 * The example READMEs are also checked by a test in check-registry.test.ts, which `pnpm test:fast`
 * and CI's test-fast job run.
 *
 * It does not render the previews: it only checks that each item has its `render-thumbnail.ts` and the
 * committed pictures (`pnpm --filter docs registry:thumbs` renders them).
 *
 * It also checks the catalogue of examples and primitives
 * (`apps/docs/lib/catalogue.ts`): the generated index of the registry folders is fresh
 * (`pnpm registry:index --check`, see `apps/docs/scripts/generate-registry-index.mjs`), every
 * slug in `uses` names a primitive, `uses` has no cycle, and imports between item folders follow
 * `uses` (see `checkItemImports`).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

import { readRegistryItems, registryIndexStatus } from "../apps/docs/scripts/generate-registry-index.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docsRoot = join(repoRoot, "apps/docs");
const forbiddenInSharedWgsl = [
  "@group",
  "@binding",
  "var<uniform>",
  "var<storage",
  "@vertex",
  "@fragment",
  "@compute",
];
const requiredHeadings = ["## Use", "## Keep in mind", "## Check"];
const maxReadmeLines = 40;

const isDownload = (item) => item.kind === "example" && typeof item.apiOrder === "number";
const ok = (detail) => ({ ok: true, detail });
const fail = (detail) => ({ ok: false, detail });

/** Check 1: a .wgsl file at the item root that exports declares no resources or entry points. */
export function checkSharedWgsl(itemDir) {
  const problems = [];
  const files = readdirSync(itemDir).filter((name) => name.endsWith(".wgsl")).sort();
  for (const name of files) {
    const source = readFileSync(join(itemDir, name), "utf8").replace(/\/\/.*$/gm, "");
    if (!/^\s*export\s/m.test(source)) continue;
    for (const token of forbiddenInSharedWgsl) {
      if (source.includes(token)) problems.push(`${name} exports and contains ${token}`);
    }
  }
  return problems.length === 0
    ? ok("shared WGSL declares no resources or entry points")
    : fail(problems.join("; "));
}

/** The lines of `<dir>/README.md` without the final newline, or undefined when there is no file. */
function readmeLines(dir) {
  const file = join(dir, "README.md");
  if (!existsSync(file)) return undefined;
  return readFileSync(file, "utf8").replace(/\n$/, "").split("\n");
}

/** The `## ` headings of a README in order, ignoring lines inside fenced code blocks. */
function readmeHeadings(lines) {
  const headings = [];
  let fenced = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && line.startsWith("## ")) headings.push(line.trimEnd());
  }
  return headings;
}

/** What every README must satisfy, item or example: at most 40 lines and the required headings. */
function commonReadmeProblems(lines, required) {
  const problems = [];
  if (lines.length > maxReadmeLines) {
    problems.push(`README.md has ${lines.length} lines, at most ${maxReadmeLines}`);
  }
  const headings = readmeHeadings(lines);
  const missing = required.filter((heading) => !headings.includes(heading));
  if (missing.length > 0) problems.push(`README.md lacks ${missing.join(", ")}`);
  return problems;
}

/** Check 2: README.md exists, is short, and has the required headings. */
export function checkReadme(itemDir) {
  const lines = readmeLines(itemDir);
  if (lines === undefined) return fail("README.md is missing");
  // Registry examples can use the gallery format. Keep the older Use format for
  // existing items, but validate the complete example contract when Run is present.
  const meta = join(itemDir, "meta.ts");
  if (readmeHeadings(lines).includes("## Run") && existsSync(meta) && metaField(readFileSync(meta, "utf8"), "kind") === "example") {
    return checkExampleReadme(itemDir, { gallery: false });
  }
  const problems = commonReadmeProblems(lines, requiredHeadings);
  return problems.length === 0 ? ok("README.md") : fail(problems.join("; "));
}

/**
 * The sections of an example's README, in the order they must appear. `## Controls` is left out
 * when the example has no controls, and `## Uses` when it uses no registry primitive.
 */
export const exampleReadmeSections = [
  { heading: "## Run", required: true },
  { heading: "## Controls", required: false },
  { heading: "## How it works", required: true },
  { heading: "## Uses", required: false },
  { heading: "## Keep in mind", required: true },
  { heading: "## Check", required: true },
];

/** The lines under `heading` up to the next `## ` heading outside a code fence. */
function sectionBody(lines, heading) {
  const body = [];
  let inside = false;
  let fenced = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && line.startsWith("## ")) {
      if (inside) break;
      inside = line.trimEnd() === heading;
      continue;
    }
    if (inside) body.push(line);
  }
  return body;
}

/**
 * The README of one gallery example (`apps/docs/registry/examples/<slug>`): at most 40 lines, `# <meta.title>`
 * followed by a short description, then the sections of `exampleReadmeSections` in that order and no
 * others. `## Run` names the pull command and the live page (a page-only example, `gallery: false`,
 * names the live page and must not offer the pull command, which does not serve it yet), `## How it works` has three to six
 * bullets and `## Check` has its command in a code block.
 */
export function checkExampleReadme(exampleDir, { gallery = true } = {}) {
  const lines = readmeLines(exampleDir);
  if (lines === undefined) return fail("README.md is missing");
  const slug = basename(exampleDir);
  const required = exampleReadmeSections.filter((section) => section.required).map((section) => section.heading);
  const problems = commonReadmeProblems(lines, required);

  const metaFile = join(exampleDir, "meta.ts");
  const title = existsSync(metaFile) ? metaField(readFileSync(metaFile, "utf8"), "title") : undefined;
  if (title !== undefined && lines[0] !== `# ${title}`) {
    problems.push(`README.md must start with '# ${title}', the title in meta.ts`);
  }
  const firstSection = lines.findIndex((line) => line.startsWith("## "));
  const intro = lines.slice(1, firstSection === -1 ? lines.length : firstSection);
  if (!intro.some((line) => line.trim() !== "")) {
    problems.push("README.md needs a description between the title and the first section");
  }

  const known = exampleReadmeSections.map((section) => section.heading);
  const headings = readmeHeadings(lines);
  const unknown = headings.filter((heading) => !known.includes(heading));
  if (unknown.length > 0) {
    problems.push(`README.md has sections outside the example shape: ${unknown.join(", ")}`);
  }
  const ordered = headings.filter((heading) => known.includes(heading));
  const expected = known.filter((heading) => ordered.includes(heading));
  if (ordered.join("\n") !== expected.join("\n")) {
    problems.push(`README.md sections must be in the order ${known.join(", ")}`);
  }

  const run = sectionBody(lines, "## Run").join("\n");
  if (headings.includes("## Run")) {
    if (gallery && !run.includes(`npx vgpu examples pull ${slug}`)) problems.push(`## Run lacks \`npx vgpu examples pull ${slug}\``);
    // The examples API serves the gallery examples only: page-only examples cannot be pulled.
    if (!gallery && run.split("\n").some((line) => line.trim().startsWith("npx vgpu examples pull"))) {
      problems.push("## Run offers `npx vgpu examples pull`, which does not serve page-only examples: say so instead");
    }
    if (!run.includes(`/examples/${slug}`)) problems.push(`## Run lacks the live page /examples/${slug}`);
  }
  const bullets = sectionBody(lines, "## How it works").filter((line) => /^[-*] /.test(line)).length;
  if (headings.includes("## How it works") && (bullets < 3 || bullets > 6)) {
    problems.push(`## How it works has ${bullets} bullets, it needs three to six`);
  }
  const check = sectionBody(lines, "## Check");
  if (headings.includes("## Check") && !check.some((line) => /^\s*(```|~~~)/.test(line))) {
    problems.push("## Check needs its command in a code block");
  }
  return problems.length === 0 ? ok("README.md") : fail(problems.join("; "));
}

/**
 * Gallery examples that do not have a README.md of the example shape yet. The list only shrinks:
 * an example that is not listed must have a README that passes, so a new example cannot be added
 * without one, and a listed example whose README passes must leave the list in the same change.
 */
export const examplesWithoutReadme = [];

/**
 * Checks the README of every example folder (a folder with a meta.ts) under `root`, skipping the
 * slugs in `pending`. A pending slug whose README already passes, that is listed twice, or that
 * names no example fails, so the list cannot hold stale entries. Returns one `{ name, result }` per
 * example and entry.
 */
export function checkExampleReadmes(root = docsRoot, pending = examplesWithoutReadme) {
  const examples = readRegistryItems(root).filter((item) => item.kind === "example");
  const results = [];
  for (const item of examples) {
    const { slug, folder } = item;
    const result = checkExampleReadme(join(root, folder), { gallery: isDownload(item) });
    if (!pending.includes(slug)) {
      results.push({ name: slug, result });
    } else if (result.ok) {
      results.push({ name: slug, result: fail("has a README.md of the example shape: remove it from examplesWithoutReadme in scripts/check-registry.mjs") });
    } else {
      results.push({ name: slug, result: ok("no README.md of the example shape yet (listed in examplesWithoutReadme)") });
    }
  }
  const seen = new Set();
  for (const slug of pending) {
    if (seen.has(slug)) results.push({ name: slug, result: fail("is listed twice in examplesWithoutReadme") });
    else if (!examples.some((item) => item.slug === slug)) results.push({ name: slug, result: fail("is listed in examplesWithoutReadme but is not an example") });
    seen.add(slug);
  }
  return results;
}

const kinds = ["example", "primitive"];

/** The string value of `key: "..."` in the source of a meta.ts, or undefined when there is none. */
function metaField(meta, key) {
  return new RegExp(`\\b${key}:\\s*(["'])((?:(?!\\1).)*)\\1`).exec(meta)?.[2];
}

/** Check 3: meta.ts exists, its `slug` is the folder name and its `kind` is example or primitive. */
export function checkMeta(itemDir) {
  const file = join(itemDir, "meta.ts");
  if (!existsSync(file)) return fail("meta.ts is missing");
  const item = basename(itemDir);
  const meta = readFileSync(file, "utf8");
  const slug = metaField(meta, "slug");
  const kind = metaField(meta, "kind");
  const problems = [];
  if (slug === undefined) problems.push(`${item}/meta.ts has no slug`);
  else if (slug !== item) problems.push(`${item}/meta.ts has slug '${slug}', which must equal the folder name '${item}'`);
  if (kind === undefined) problems.push(`${item}/meta.ts has no kind`);
  else if (!kinds.includes(kind)) problems.push(`${item}/meta.ts has kind '${kind}', expected ${kinds.slice(0, -1).join(", ")} or ${kinds.at(-1)}`);
  return problems.length === 0 ? ok(`meta.ts (slug '${slug}', kind '${kind}')`) : fail(problems.join("; "));
}

/**
 * Check 4: the item has a `render-thumbnail.ts` and its committed previews in `previewDir`:
 * `<item>.card.png` for every item and `<item>.hero.png` for `kind: 'example'`. Nothing is rendered.
 */
export function checkThumbnail(itemDir, previewDir, download = false) {
  const collection = download ? "examples" : "registry";
  previewDir ??= join(docsRoot, "public", collection);
  const item = basename(itemDir);
  const problems = [];
  if (!existsSync(join(itemDir, "render-thumbnail.ts"))) problems.push("render-thumbnail.ts is missing");
  const meta = existsSync(join(itemDir, "meta.ts")) ? readFileSync(join(itemDir, "meta.ts"), "utf8") : "";
  const kind = metaField(meta, "kind");
  const sizes = kind === "example" ? ["card", "hero"] : ["card"];
  for (const size of sizes) {
    if (!existsSync(join(previewDir, `${item}.${size}.png`))) problems.push(`public/${collection}/${item}.${size}.png is missing`);
  }
  return problems.length === 0
    ? ok(`render-thumbnail.ts and ${sizes.map((size) => `${item}.${size}.png`).join(", ")}`)
    : fail(`${problems.join("; ")} (pnpm --filter docs ${download ? "thumbs" : "registry:thumbs"} -- --only ${item})`);
}

/** Import the metadata for the same items as the generated catalogue. */
export async function loadItems(root = docsRoot) {
  const items = [];
  for (const item of readRegistryItems(root)) {
    const dir = join(root, item.folder);
    const { meta } = await import(pathToFileURL(join(dir, "meta.ts")).href);
    if (isDownload(item) && !Array.isArray(meta.files)) {
      throw new Error(`${item.folder}/meta.ts must pair apiOrder with an ordered files array`);
    }
    items.push({ ...item, dir, meta });
  }
  return items;
}

const label = (item) => `${item.folder} (${item.kind})`;

/**
 * Check 6: the generated index (including both download adapters)
 * matches a fresh run of `pnpm registry:index` over the registry folders under `root`.
 */
export function checkRegistryIndex(root = docsRoot) {
  let status;
  try {
    status = registryIndexStatus(root);
  } catch (error) {
    return fail(error.message);
  }
  const stale = status.filter((entry) => !entry.fresh).map((entry) => entry.path);
  return stale.length === 0
    ? ok(`${status.map((entry) => entry.path).join(" and ")} are fresh`)
    : fail(`${stale.join(" and ")} ${stale.length === 1 ? "is" : "are"} stale: run pnpm registry:index`);
}

/** Check 7: every slug in an item's `uses` names a primitive. */
export function checkUses(items) {
  const problems = [];
  const primitives = new Set(items.filter((item) => item.kind === "primitive").map((item) => item.slug));
  for (const item of items) {
    const uses = item.meta.uses ?? [];
    if (!Array.isArray(uses)) {
      problems.push(`${label(item)} has a uses that is not a list`);
      continue;
    }
    for (const slug of uses) {
      if (primitives.has(slug)) continue;
      const other = items.find((candidate) => candidate.slug === slug);
      problems.push(other
        ? `${label(item)} uses '${slug}', which is an ${other.kind}, not a primitive`
        : `${label(item)} uses '${slug}', which is no item`);
    }
  }
  return problems.length === 0 ? ok("every slug in uses names a primitive") : fail(problems.join("; "));
}

/** Check 8: no primitive reaches itself through `uses`. */
export function checkUsesAcyclic(items) {
  const uses = new Map(items.filter((item) => item.kind === "primitive").map((item) => [item.slug, item.meta.uses ?? []]));
  const cycles = [];
  const done = new Set();
  const visit = (slug, path) => {
    if (path.includes(slug)) {
      cycles.push([...path.slice(path.indexOf(slug)), slug].join(" -> "));
      return;
    }
    if (done.has(slug) || !uses.has(slug)) return;
    for (const next of uses.get(slug)) visit(next, [...path, slug]);
    done.add(slug);
  };
  for (const slug of [...uses.keys()].sort()) visit(slug, []);
  return cycles.length === 0 ? ok("uses has no cycle among primitives") : fail(`uses has a cycle: ${cycles.join("; ")}`);
}

const sourceExtensions = new Set([".ts", ".tsx", ".mts", ".mjs", ".js", ".wgsl"]);
const notInstalledRoles = ["demo", "page", "tests"];

function sourceFiles(dir, prefix = "") {
  const files = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...sourceFiles(dir, path));
    else if (sourceExtensions.has(extname(entry.name))) files.push(path);
  }
  return files.sort();
}

/**
 * Whether a file of the item is installed with it. A gallery example installs the ordered `files` it
 * lists (what the examples API serves). A registry item installs its `wgsl`, `passes` and `typescript`
 * files and any file it gives no role, except `meta.ts`, `render-thumbnail.ts`, `page.tsx`, `demo/**` and
 * `*.test.ts`.
 */
export function isInstalled(item, path) {
  const files = item.meta.files ?? {};
  if (Array.isArray(files)) return files.includes(path);
  const listed = (roles) => roles.some((role) => [files[role] ?? []].flat().includes(path));
  if (listed(["wgsl", "passes", "typescript"])) return true;
  if (listed(notInstalledRoles)) return false;
  return !(
    ["meta.ts", "render-thumbnail.ts", "page.tsx"].includes(path) ||
    path.startsWith("demo/") ||
    path.endsWith(".test.ts")
  );
}

/** The package an import names (`vgpu/node` -> `vgpu`, `@vgpu/wgsl/runtime` -> `@vgpu/wgsl`), or undefined for a builtin. */
function packageName(specifier) {
  if (specifier.startsWith("node:")) return undefined;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** Every import of the item's source files (TypeScript and WGSL), with the item it lands in, if any. */
function scanImports(item, items) {
  const owner = (path) => items.find((other) => path === other.dir || path.startsWith(`${other.dir}${sep}`));
  const imports = [];
  for (const path of sourceFiles(item.dir)) {
    const source = readFileSync(join(item.dir, path), "utf8");
    const installed = isInstalled(item, path);
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      const specifier = fileName.replace(/\?.*$/, "");
      if (specifier.startsWith(".")) {
        const target = owner(resolve(item.dir, dirname(path), specifier));
        if (target !== item) imports.push({ path, installed, specifier, target: target ?? null });
      } else if (specifier.startsWith("@/") || specifier.startsWith("/")) {
        imports.push({ path, installed, specifier, target: null });
      } else {
        imports.push({ path, installed, specifier, package: packageName(specifier) ?? null });
      }
    }
  }
  return imports;
}

/** Include transitive preview consumers, even demo-only imports absent from meta.uses. */
export function affectedPreviews(items, changed) {
  const affected = new Set(changed);
  // A deleted/renamed item or a shared folder is not in the current catalogue.
  const consumers = new Map(items.map((item) => [item.folder, new Set()]));
  if (!affected.size || changed.some((folder) => !consumers.has(folder))) return items;
  for (const item of items) {
    for (const { target, specifier } of scanImports(item, items)) {
      if (target) consumers.get(target.folder).add(item.folder);
      // Aliases bypass the relative-path resolver. Don't guess their target.
      else if (specifier.startsWith("@/") || specifier.startsWith("/")) return items;
    }
  }
  // Set iteration visits newly added consumers once, including in cycles.
  for (const folder of affected) {
    for (const consumer of consumers.get(folder)) affected.add(consumer);
  }
  return items.filter((item) => affected.has(item.folder));
}

/**
 * Check 9: imports between item folders follow `uses`.
 *  - An installed file may import packages, its own folder and the folders of the primitives in `uses`.
 *  - A file that is not installed (demo, page, tests, `render-thumbnail.ts`) may also import any other
 *    primitive, and the folder named in `derivation.extractedFrom`; never another example.
 *  - Every primitive in `uses` is imported by at least one installed file.
 * Imports of non-item paths by files that are not installed are left to other checks
 * (`apps/docs/scripts/check-example-imports.mjs` for gallery examples).
 */
export function checkItemImports(item, items) {
  const uses = item.meta.uses ?? [];
  const extractedFrom = item.meta.derivation?.extractedFrom;
  const problems = [];
  const imported = new Set();
  for (const entry of scanImports(item, items)) {
    if (entry.package !== undefined) continue;
    const where = `${item.folder}/${entry.path}`;
    const { target } = entry;
    if (target === null) {
      if (entry.installed) problems.push(`${where} is installed and imports ${entry.specifier}, outside every item folder`);
      continue;
    }
    if (target.kind === "primitive" && uses.includes(target.slug)) {
      if (entry.installed) imported.add(target.slug);
      continue;
    }
    if (entry.installed) {
      problems.push(target.kind === "primitive"
        ? `${where} imports ${target.folder} without declaring '${target.slug}' in uses`
        : `${where} is installed and imports ${label(target)}, which is not a primitive`);
    } else if (target.kind !== "primitive" && extractedFrom !== `apps/docs/${target.folder}`) {
      problems.push(`${where} imports ${label(target)}; only primitives, or the folder named in derivation.extractedFrom, may be imported`);
    }
  }
  for (const slug of uses) {
    if (!imported.has(slug)) problems.push(`${label(item)} declares '${slug}' in uses, but no installed file imports it`);
  }
  return problems.length === 0
    ? ok(uses.length === 0 ? "imports no other item from installed files" : `installed files import exactly uses: ${uses.join(", ")}`)
    : fail(problems.join("; "));
}

/** Check 10: a registry item's `dependencies` are exactly the packages its installed files import. */
export function checkDependencies(item, items) {
  const declared = item.meta.dependencies ?? [];
  const used = new Set();
  for (const entry of scanImports(item, items)) {
    if (entry.installed && entry.package) used.add(entry.package);
  }
  const missing = [...used].filter((name) => !declared.includes(name)).sort();
  const extra = declared.filter((name) => !used.has(name));
  const problems = [];
  if (missing.length > 0) problems.push(`installed files import ${missing.join(", ")}, missing from dependencies`);
  if (extra.length > 0) problems.push(`dependencies lists ${extra.join(", ")}, which no installed file imports`);
  return problems.length === 0
    ? ok(`dependencies: ${declared.length === 0 ? "none" : declared.join(", ")}`)
    : fail(`${item.folder}/meta.ts: ${problems.join("; ")}`);
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: "inherit" });
  if (result.error) return fail(result.error.message);
  return result.status === 0
    ? ok(`${command === process.execPath ? "node" : command} exited 0`)
    : fail(`exited with ${result.status ?? result.signal}`);
}

/** Check 5: the item's tests pass. */
function checkTests(item) {
  // These downloads use the separate thumbnail comparison lane instead of Vitest.
  if (isDownload(item) && ["three-tsl", "typegpu-liquid-glass"].includes(item.slug) &&
      !sourceFiles(item.dir).some((path) => path.endsWith(".test.ts"))) {
    return ok("thumbnail-only example (checked by thumbs:check)");
  }
  const vitest = join(repoRoot, "node_modules/vitest/vitest.mjs");
  const result = run(process.execPath, [vitest, "run", `apps/docs/${item.folder}/`]);
  return result.ok ? ok("vitest run") : fail(`vitest run ${result.detail}`);
}

/** Check 6: the item's demo renders into <dir>. */
function checkDemo(item, dir) {
  const render = `apps/docs/${item.folder}/demo/render.ts`;
  if (!existsSync(join(repoRoot, render))) return null;
  const result = run(process.execPath, [
    "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
    render,
    resolve(dir),
  ]);
  return result.ok ? ok(`demo/render.ts into ${dir}`) : fail(`demo/render.ts ${result.detail}`);
}

function parseArgs(argv) {
  let demo;
  let examples = false;
  let item;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--demo") {
      demo = argv[(i += 1)];
      if (!demo) throw new Error("--demo needs a directory");
    } else if (arg === "--examples") {
      examples = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown flag ${arg}`);
    } else if (item === undefined) {
      item = arg;
    } else {
      throw new Error(`unexpected argument ${arg}`);
    }
  }
  if (examples && (demo || item)) throw new Error("--examples takes no item and no --demo");
  return { demo, examples, item };
}

async function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(`FAIL ${error.message}`);
    return 1;
  }

  if (args.examples) {
    let results;
    try {
      results = checkExampleReadmes();
    } catch (error) {
      console.error(`FAIL ${error.message}`);
      return 1;
    }
    for (const { name, result } of results) console.log(`${result.ok ? "ok  " : "FAIL"} ${name}: ${result.detail}`);
    return results.every(({ result }) => result.ok) ? 0 : 1;
  }

  let failed = false;
  const report = (item, result) => {
    if (!result.ok) failed = true;
    console.log(`${result.ok ? "ok  " : "FAIL"} ${item}: ${result.detail}`);
  };

  let catalogue;
  try {
    catalogue = await loadItems();
  } catch (error) {
    report("catalogue", fail(`cannot load registry: ${error.message}`));
    return 1;
  }
  report("catalogue", checkRegistryIndex());
  report("catalogue", checkUses(catalogue));
  report("catalogue", checkUsesAcyclic(catalogue));
  const items = args.item
    ? catalogue.filter((item) => item.slug === args.item || item.folder === args.item || item.folder === `registry/${args.item}`)
    : catalogue;
  if (args.item && !items.length) report(args.item, fail("no such item in apps/docs/registry"));

  for (const item of items) {
    const { dir, folder } = item;
    const download = isDownload(item);
    if (!item.hasPage) report(folder, fail(`${download ? "index.tsx" : "page.tsx"} is missing`));
    report(folder, checkSharedWgsl(dir));
    report(folder, item.kind === "example" ? checkExampleReadme(dir, { gallery: download }) : checkReadme(dir));
    report(folder, checkMeta(dir));
    report(folder, checkThumbnail(dir, undefined, download));
    report(folder, checkItemImports(item, catalogue));
    // Downloads enumerate files, not the registry dependency manifest.
    if (!download) report(folder, checkDependencies(item, catalogue));
    report(folder, checkTests(item));
    if (args.demo) {
      const demo = checkDemo(item, args.demo);
      if (demo) report(folder, demo);
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
