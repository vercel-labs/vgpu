#!/usr/bin/env node
/**
 * Checks the shader registry items under apps/docs/registry.
 *
 *   pnpm registry:check                 every folder with a meta.ts
 *   pnpm registry:check <item>          one item
 *   pnpm registry:check --demo <dir>    also run each item's demo/render.ts into <dir>
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const registryRoot = join(repoRoot, "apps/docs/registry");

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

/** Check 3: meta.ts exists. */
export function checkMeta(itemDir) {
  return existsSync(join(itemDir, "meta.ts")) ? ok("meta.ts") : fail("meta.ts is missing");
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: "inherit" });
  if (result.error) return fail(result.error.message);
  return result.status === 0
    ? ok(`${command === process.execPath ? "node" : command} exited 0`)
    : fail(`exited with ${result.status ?? result.signal}`);
}

/** Check 4: the item's tests pass. */
function checkTests(item) {
  const vitest = join(repoRoot, "node_modules/vitest/vitest.mjs");
  const result = run(process.execPath, [vitest, "run", `apps/docs/registry/${item}`]);
  return result.ok ? ok("vitest run") : fail(`vitest run ${result.detail}`);
}

/** Check 5: the item's demo renders into <dir>. */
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
