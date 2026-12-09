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
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const registryRoot = join(repoRoot, "apps/docs/registry");
const previewRoot = join(repoRoot, "apps/docs/public/registry");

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

function main(argv) {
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
    report(item, checkTests(item));
    if (args.demo) {
      const demo = checkDemo(item, args.demo);
      if (demo) report(item, demo);
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
