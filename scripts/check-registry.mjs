#!/usr/bin/env node
/**
 * Checks the shader registry items under apps/docs/registry.
 *
 *   pnpm registry:check                 every folder with a meta.ts
 *   pnpm registry:check <item>          one item
 *   pnpm registry:check --demo <dir>    also run each item's demo/render.ts into <dir>
 *   pnpm registry:check --examples      only the README of each gallery example in apps/docs/examples
 *
 * The example READMEs are also checked by a test in check-registry.test.ts, which `pnpm test:fast`
 * and CI's test-fast job run.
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
const examplesRoot = join(repoRoot, "apps/docs/examples");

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
 * The README of one gallery example (`apps/docs/examples/<slug>`): at most 40 lines, `# <meta.title>`
 * followed by a short description, then the sections of `exampleReadmeSections` in that order and no
 * others. `## Run` names the pull command and the live page, `## How it works` has three to six
 * bullets and `## Check` has its command in a code block.
 */
export function checkExampleReadme(exampleDir) {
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
    if (!run.includes(`npx vgpu examples pull ${slug}`)) problems.push(`## Run lacks \`npx vgpu examples pull ${slug}\``);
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
 * Gallery examples that do not have a README.md of the example shape yet. Most have no README;
 * `physical-ui` has an older, longer one that predates the shape. The list only shrinks: an example
 * that is not listed must have a README that passes, so a new example cannot be added without one,
 * and a listed example whose README passes must leave the list in the same change.
 */
export const examplesWithoutReadme = [
  "adaptive-quality",
  "agent-radiance-cascades",
  "air-painting",
  "anti-aliasing",
  "batch-rendering",
  "clipping",
  "depth-estimation",
  "earth",
  "environment-map",
  "fft-ocean",
  "glass-fractal",
  "glass-sculpture",
  "gradient",
  "holographic-card",
  "instanced-rendering",
  "kinetic-sculpture",
  "liquid-layout",
  "marble-machine",
  "matcap",
  "mechanical-garden",
  "mnist-classifier",
  "modular-city",
  "nextjs-flare",
  "optimized-black-hole",
  "particle-orbit",
  "physical-ui",
  "raymarched-fractal",
  "spiral-galaxy",
  "spring-choreography",
  "three-tsl",
  "transmission",
  "triangle-led-front",
  "tsl-exports",
  "typegpu-liquid-glass",
  "video-to-texture",
];

/**
 * Checks the README of every example folder (a folder with a meta.ts) under `root`, skipping the
 * slugs in `pending`. A pending slug whose README already passes, that is listed twice, or that
 * names no example fails, so the list cannot hold stale entries. Returns one `{ name, result }` per
 * example and entry.
 */
export function checkExampleReadmes(root = examplesRoot, pending = examplesWithoutReadme) {
  const examples = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, "meta.ts")))
    .map((entry) => entry.name)
    .sort();
  const results = [];
  for (const slug of examples) {
    const dir = join(root, slug);
    if (!pending.includes(slug)) {
      results.push({ name: slug, result: checkExampleReadme(dir) });
    } else if (checkExampleReadme(dir).ok) {
      results.push({ name: slug, result: fail("has a README.md of the example shape: remove it from examplesWithoutReadme in scripts/check-registry.mjs") });
    } else {
      results.push({ name: slug, result: ok("no README.md of the example shape yet (listed in examplesWithoutReadme)") });
    }
  }
  const seen = new Set();
  for (const slug of pending) {
    if (seen.has(slug)) results.push({ name: slug, result: fail("is listed twice in examplesWithoutReadme") });
    else if (!examples.includes(slug)) results.push({ name: slug, result: fail("is listed in examplesWithoutReadme but is not an example") });
    seen.add(slug);
  }
  return results;
}

const kinds = ["example", "primitive", "material"];

/** The string value of `key: "..."` in the source of a meta.ts, or undefined when there is none. */
function metaField(meta, key) {
  return new RegExp(`\\b${key}:\\s*(["'])((?:(?!\\1).)*)\\1`).exec(meta)?.[2];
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

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(`FAIL ${error.message}`);
    return 1;
  }

  if (args.examples) {
    const results = checkExampleReadmes();
    for (const { name, result } of results) console.log(`${result.ok ? "ok  " : "FAIL"} ${name}: ${result.detail}`);
    return results.every(({ result }) => result.ok) ? 0 : 1;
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
