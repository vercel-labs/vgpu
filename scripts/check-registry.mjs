#!/usr/bin/env node
/**
 * Checks the shader registry items under apps/docs/registry.
 *
 *   pnpm registry:check                 every folder with a meta.ts
 *   pnpm registry:check <item>          one item
 *   pnpm registry:check --demo <dir>    also run each item's demo/render.ts into <dir>
 *
 * It does not render the previews: it only checks that each item has its `render-thumbnail.ts` and the
 * committed pictures (`pnpm --filter docs registry:thumbs` renders them).
 *
 * It also checks the catalogue of both item folders, `apps/docs/examples/` and `apps/docs/registry/`
 * (`apps/docs/lib/catalogue.ts`): the registry folders are listed in `lib/registry-slugs.ts`, every
 * slug in `uses` names a primitive, `uses` has no cycle, and imports between item folders follow
 * `uses` (see `checkItemImports`).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docsRoot = join(repoRoot, "apps/docs");
const registryRoot = join(docsRoot, "registry");
const previewRoot = join(docsRoot, "public/registry");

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

const ok = (detail) => ({ ok: true, detail });
const fail = (detail) => ({ ok: false, detail });

/** Check 1: a .wgsl file at the item root that exports declares no resources or entry points. */
export function checkSharedWgsl(itemDir) {
  const problems = [];
  const files = readdirSync(itemDir).filter((name) => name.endsWith(".wgsl")).sort();
  for (const name of files) {
    const source = readFileSync(join(itemDir, name), "utf8");
    if (!/^\s*export\s/m.test(source)) continue;
    for (const token of forbiddenInSharedWgsl) {
      if (source.includes(token)) problems.push(`${name} exports and contains ${token}`);
    }
  }
  return problems.length === 0
    ? ok("shared WGSL declares no resources or entry points")
    : fail(problems.join("; "));
}

/** Check 2: README.md exists, is short, and has the required headings. */
export function checkReadme(itemDir) {
  const file = join(itemDir, "README.md");
  if (!existsSync(file)) return fail("README.md is missing");
  const lines = readFileSync(file, "utf8").replace(/\n$/, "").split("\n");
  const problems = [];
  if (lines.length > maxReadmeLines) {
    problems.push(`README.md has ${lines.length} lines, at most ${maxReadmeLines}`);
  }
  const missing = requiredHeadings.filter((heading) => !lines.includes(heading));
  if (missing.length > 0) problems.push(`README.md lacks ${missing.join(", ")}`);
  return problems.length === 0 ? ok("README.md") : fail(problems.join("; "));
}

const kinds = ["example", "primitive", "material"];

/** The string value of `key: "..."` in the source of a meta.ts, or undefined when there is none. */
function metaField(meta, key) {
  return new RegExp(`\\b${key}:\\s*["']([^"']*)["']`).exec(meta)?.[1];
}

/** Check 3: meta.ts exists, its `slug` is the folder name and its `kind` is example, primitive or material. */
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
export function checkThumbnail(itemDir, previewDir = previewRoot) {
  const item = basename(itemDir);
  const problems = [];
  if (!existsSync(join(itemDir, "render-thumbnail.ts"))) problems.push("render-thumbnail.ts is missing");
  const meta = existsSync(join(itemDir, "meta.ts")) ? readFileSync(join(itemDir, "meta.ts"), "utf8") : "";
  const kind = metaField(meta, "kind");
  const sizes = kind === "example" ? ["card", "hero"] : ["card"];
  for (const size of sizes) {
    if (!existsSync(join(previewDir, `${item}.${size}.png`))) problems.push(`public/registry/${item}.${size}.png is missing`);
  }
  return problems.length === 0
    ? ok(`render-thumbnail.ts and ${sizes.map((size) => `${item}.${size}.png`).join(", ")}`)
    : fail(`${problems.join("; ")} (pnpm --filter docs registry:thumbs -- --only ${item})`);
}

/**
 * Every item of `<docs>/examples` and `<docs>/registry`: `{ folder, slug, kind, dir, meta }`, sorted by
 * folder then slug. A gallery example's `meta.ts` has no `kind`; its folder makes it an example. Each
 * `meta.ts` is imported as it is (Node strips its types), so it must import nothing but types.
 */
export async function loadItems(root = docsRoot) {
  const items = [];
  for (const [folder, folderKind] of [["examples", "example"], ["registry", undefined]]) {
    const parent = join(root, folder);
    if (!existsSync(parent)) continue;
    const slugs = readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(parent, entry.name, "meta.ts")))
      .map((entry) => entry.name)
      .sort();
    for (const slug of slugs) {
      const dir = join(parent, slug);
      const { meta } = await import(pathToFileURL(join(dir, "meta.ts")).href);
      items.push({ folder: `${folder}/${slug}`, slug, kind: folderKind ?? meta?.kind, dir, meta: meta ?? {} });
    }
  }
  return items;
}

const label = (item) => `${item.folder} (${item.kind})`;

/** Check 6: each registry folder is listed in `lib/registry-slugs.ts` under its kind, and nothing else is. */
export function checkRegistryList(items, lists) {
  const problems = [];
  const registry = items.filter((item) => item.folder.startsWith("registry/"));
  for (const [kind, slugs] of Object.entries(lists)) {
    for (const slug of slugs) {
      const item = registry.find((candidate) => candidate.slug === slug);
      if (!item) problems.push(`lib/registry-slugs.ts lists ${kind} '${slug}', which has no registry folder with a meta.ts`);
      else if (item.kind !== kind) problems.push(`lib/registry-slugs.ts lists '${slug}' as ${kind}, but its meta.ts says ${item.kind}`);
    }
  }
  for (const item of registry) {
    if (!(lists[item.kind] ?? []).includes(item.slug)) {
      problems.push(`${label(item)} is not listed in lib/registry-slugs.ts`);
    }
  }
  return problems.length === 0
    ? ok(`lib/registry-slugs.ts lists the ${registry.length} registry items`)
    : fail(problems.join("; "));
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
  const vitest = join(repoRoot, "node_modules/vitest/vitest.mjs");
  const result = run(process.execPath, [vitest, "run", `apps/docs/registry/${item}`]);
  return result.ok ? ok("vitest run") : fail(`vitest run ${result.detail}`);
}

/** Check 6: the item's demo renders into <dir>. */
function checkDemo(item, dir) {
  const render = `apps/docs/registry/${item}/demo/render.ts`;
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
  let item;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--demo") {
      demo = argv[(i += 1)];
      if (!demo) throw new Error("--demo needs a directory");
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown flag ${arg}`);
    } else if (item === undefined) {
      item = arg;
    } else {
      throw new Error(`unexpected argument ${arg}`);
    }
  }
  return { demo, item };
}

async function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(`FAIL ${error.message}`);
    return 1;
  }

  const items = args.item
    ? [args.item]
    : readdirSync(registryRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(registryRoot, entry.name, "meta.ts")))
      .map((entry) => entry.name)
      .sort();

  let failed = false;
  const report = (item, result) => {
    if (!result.ok) failed = true;
    console.log(`${result.ok ? "ok  " : "FAIL"} ${item}: ${result.detail}`);
  };

  let catalogue;
  try {
    catalogue = await loadItems();
  } catch (error) {
    report("catalogue", fail(`a meta.ts could not be imported: ${error.message}`));
    return 1;
  }
  const lists = await import(pathToFileURL(join(docsRoot, "lib/registry-slugs.ts")).href);
  report("catalogue", checkRegistryList(catalogue, {
    primitive: lists.registryPrimitiveSlugs,
    example: lists.registryExampleSlugs,
  }));
  report("catalogue", checkUses(catalogue));
  report("catalogue", checkUsesAcyclic(catalogue));
  if (!args.item) {
    const examples = catalogue.filter((entry) => entry.folder.startsWith("examples/"));
    const problems = examples.map((entry) => checkItemImports(entry, catalogue)).filter((result) => !result.ok);
    report("examples", problems.length === 0
      ? ok(`the ${examples.length} gallery examples import no other item from installed files`)
      : fail(problems.map((result) => result.detail).join("; ")));
  }

  for (const item of items) {
    const itemDir = join(registryRoot, item);
    if (!existsSync(itemDir)) {
      report(item, fail("no such folder in apps/docs/registry"));
      continue;
    }
    report(item, checkSharedWgsl(itemDir));
    report(item, checkReadme(itemDir));
    report(item, checkMeta(itemDir));
    report(item, checkThumbnail(itemDir));
    const entry = catalogue.find((candidate) => candidate.folder === `registry/${item}`);
    if (entry) {
      report(item, checkItemImports(entry, catalogue));
      report(item, checkDependencies(entry, catalogue));
    }
    report(item, checkTests(item));
    if (args.demo) {
      const demo = checkDemo(item, args.demo);
      if (demo) report(item, demo);
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
