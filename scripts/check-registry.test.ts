import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, expect, test } from "vitest";

import {
  checkExampleReadme,
  checkExampleReadmes,
  checkMeta,
  checkReadme,
  checkSharedWgsl,
  checkThumbnail,
  examplesWithoutReadme,
} from "./check-registry.mjs";

const roots: string[] = [];

function item(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "vgpu-registry-check-"));
  roots.push(root);
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

test("shared WGSL that exports must declare no resources or entry points", () => {
  const clean = item({ "a.wgsl": "export struct Params { a: f32 }\nexport fn f() -> f32 { return 1.0; }\n" });
  expect(checkSharedWgsl(clean).ok).toBe(true);

  for (const token of [
    "@group(0)",
    "@binding(0)",
    "var<uniform> p: Params;",
    "var<storage, read> b: array<f32>;",
    "@vertex",
    "@fragment",
    "@compute",
  ]) {
    const bad = item({ "a.wgsl": `export fn f() {}\n${token}\n` });
    const result = checkSharedWgsl(bad);
    expect(result.ok, token).toBe(false);
    expect(result.detail).toContain("a.wgsl");
  }
});

test("a WGSL file without exports, or outside the item root, may declare resources", () => {
  const dir = item({
    "shader.wgsl": "@group(0) @binding(0) var<uniform> p: f32;\n@fragment fn main() {}\n",
    "passes/pass.wgsl": "export fn f() {}\n@compute fn main() {}\n",
  });
  expect(checkSharedWgsl(dir).ok).toBe(true);
});

test("README must exist, stay within 40 lines and have the required headings", () => {
  const body = "# x\n\n## Use\n\n## Keep in mind\n\n## Check\n";
  expect(checkReadme(item({ "README.md": body })).ok).toBe(true);
  expect(checkReadme(item({ "README.md": `${body}${"line\n".repeat(33)}` })).ok).toBe(true);

  const missing = checkReadme(item({}));
  expect(missing.ok).toBe(false);
  expect(missing.detail).toMatch(/missing/);

  const long = checkReadme(item({ "README.md": `${body}${"line\n".repeat(34)}` }));
  expect(long.ok).toBe(false);
  expect(long.detail).toMatch(/41 lines/);

  const headings = checkReadme(item({ "README.md": "# x\n\n## Use\n" }));
  expect(headings.ok).toBe(false);
  expect(headings.detail).toContain("## Keep in mind");
  expect(headings.detail).toContain("## Check");
});

const meta = (slug: string, kind: string) => `export const meta = { slug: "${slug}", kind: "${kind}" } as const;\n`;

test("meta.ts must exist", () => {
  expect(checkMeta(join(item({ "x/meta.ts": meta("x", "primitive") }), "x")).ok).toBe(true);
  const result = checkMeta(item({}));
  expect(result.ok).toBe(false);
  expect(result.detail).toMatch(/meta\.ts is missing/);
});

test("meta.slug equals the folder name, and the message names the item", () => {
  for (const kind of ["example", "primitive", "material"]) {
    expect(checkMeta(join(item({ "x/meta.ts": meta("x", kind) }), "x")).ok).toBe(true);
  }

  const wrong = checkMeta(join(item({ "x/meta.ts": meta("y", "primitive") }), "x"));
  expect(wrong.ok).toBe(false);
  expect(wrong.detail).toContain("x/meta.ts");
  expect(wrong.detail).toContain("slug 'y'");
  expect(wrong.detail).toContain("folder name 'x'");

  const missing = checkMeta(join(item({ "x/meta.ts": 'export const meta = { kind: "primitive" } as const;\n' }), "x"));
  expect(missing.ok).toBe(false);
  expect(missing.detail).toContain("x/meta.ts has no slug");
});

test("meta.kind is example, primitive or material, and the message names the item", () => {
  for (const kind of ["tool", "Primitive", ""]) {
    const result = checkMeta(join(item({ "x/meta.ts": meta("x", kind) }), "x"));
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("x/meta.ts");
    expect(result.detail).toContain(`kind '${kind}'`);
    expect(result.detail).toContain("example, primitive or material");
  }

  const missing = checkMeta(join(item({ "x/meta.ts": 'export const meta = { slug: "x" } as const;\n' }), "x"));
  expect(missing.ok).toBe(false);
  expect(missing.detail).toContain("x/meta.ts has no kind");
});

test("an item needs its render-thumbnail.ts and the committed previews, a card for a primitive and a card and a hero for an example", () => {
  const primitive = meta("x", "primitive");
  const example = meta("x", "example");
  const previews = (names: string[]) => item(Object.fromEntries(names.map((name) => [name, "png"])));

  const complete = join(item({ "x/meta.ts": primitive, "x/render-thumbnail.ts": "export {};\n" }), "x");
  expect(checkThumbnail(complete, previews(["x.card.png"])).ok).toBe(true);

  const noRenderer = join(item({ "x/meta.ts": primitive }), "x");
  const missingRenderer = checkThumbnail(noRenderer, previews(["x.card.png"]));
  expect(missingRenderer.ok).toBe(false);
  expect(missingRenderer.detail).toMatch(/render-thumbnail\.ts is missing/);

  const missingCard = checkThumbnail(complete, previews([]));
  expect(missingCard.ok).toBe(false);
  expect(missingCard.detail).toContain("x.card.png is missing");

  const exampleDir = join(item({ "x/meta.ts": example, "x/render-thumbnail.ts": "export {};\n" }), "x");
  expect(checkThumbnail(exampleDir, previews(["x.card.png", "x.hero.png"])).ok).toBe(true);
  const missingHero = checkThumbnail(exampleDir, previews(["x.card.png"]));
  expect(missingHero.ok).toBe(false);
  expect(missingHero.detail).toContain("x.hero.png is missing");
});

test("a README heading inside a code fence does not count", () => {
  const fenced = checkReadme(item({ "README.md": "# x\n\n```md\n## Use\n## Keep in mind\n## Check\n```\n" }));
  expect(fenced.ok).toBe(false);
  expect(fenced.detail).toContain("## Use");
});

const exampleMeta = 'export const meta = { slug: "wave", title: "Wave & Foam", files: ["index.tsx"] } as const;\n';

function exampleReadme(overrides: { intro?: string; controls?: string | null; how?: string; run?: string; check?: string; extra?: string } = {}): string {
  const sections = [
    "# Wave & Foam",
    "",
    overrides.intro ?? "A wave crosses the screen. It shows a compute pass feeding a render pass.",
    "",
    "## Run",
    "",
    overrides.run ?? "```sh\nnpx vgpu examples pull wave --out ./wave\n```\n\nLive page: `/examples/wave`.",
    "",
  ];
  if (overrides.controls !== null) {
    sections.push("## Controls", "", overrides.controls ?? "| Control | What it changes |\n| --- | --- |\n| Drag | Rotates the camera |", "");
  }
  sections.push(
    "## How it works",
    "",
    overrides.how ?? "- `a.wgsl` moves the wave.\n- `b.wgsl` shades it.\n- `c.wgsl` presents it.",
    "",
    "## Keep in mind",
    "",
    "- It needs `float32-filterable`.",
    "",
    "## Check",
    "",
    overrides.check ?? "```sh\npnpm exec vitest run apps/docs/examples/wave\n```",
  );
  if (overrides.extra) sections.push("", overrides.extra);
  return `${sections.join("\n")}\n`;
}

const example = (readme: string | undefined, metaSource = exampleMeta) =>
  join(item({ "wave/meta.ts": metaSource, ...(readme === undefined ? {} : { "wave/README.md": readme }) }), "wave");

test("an example README of the documented shape passes, with or without its optional sections", () => {
  expect(checkExampleReadme(example(exampleReadme())).detail).toBe("README.md");
  expect(checkExampleReadme(example(exampleReadme()))).toEqual({ ok: true, detail: "README.md" });
  expect(checkExampleReadme(example(exampleReadme({ controls: null }))).ok).toBe(true);
  const uses = exampleReadme().replace("## Keep in mind", "## Uses\n\n- `gerstner-waves`\n\n## Keep in mind");
  expect(checkExampleReadme(example(uses)).ok).toBe(true);
});

test("an example README must exist and stay within 40 lines", () => {
  const missing = checkExampleReadme(example(undefined));
  expect(missing.ok).toBe(false);
  expect(missing.detail).toMatch(/README\.md is missing/);

  const base = exampleReadme();
  const room = 40 - base.replace(/\n$/, "").split("\n").length;
  expect(checkExampleReadme(example(exampleReadme({ intro: `Intro.${"\nmore".repeat(room)}` }))).ok).toBe(true);
  const long = checkExampleReadme(example(exampleReadme({ intro: `Intro.${"\nmore".repeat(room + 1)}` })));
  expect(long.ok).toBe(false);
  expect(long.detail).toMatch(/41 lines, at most 40/);
});

test("an example README starts with the title from meta.ts and a description", () => {
  const title = checkExampleReadme(example(exampleReadme().replace("# Wave & Foam", "# Wave")));
  expect(title.ok).toBe(false);
  expect(title.detail).toContain("'# Wave & Foam'");

  const quoted = example(exampleReadme().replace("# Wave & Foam", "# Wave's edge"), "export const meta = {\n  title:\n    \"Wave's edge\",\n} as const;\n");
  expect(checkExampleReadme(quoted).ok).toBe(true);

  const bare = checkExampleReadme(example(exampleReadme({ intro: "" })));
  expect(bare.ok).toBe(false);
  expect(bare.detail).toMatch(/description between the title and the first section/);
});

test("an example README has the required sections, no others, in the documented order", () => {
  const missing = checkExampleReadme(example(exampleReadme().replace("## Keep in mind", "Keep in mind")));
  expect(missing.ok).toBe(false);
  expect(missing.detail).toContain("lacks ## Keep in mind");

  const extra = checkExampleReadme(example(exampleReadme({ extra: "## Credits\n\nSomeone." })));
  expect(extra.ok).toBe(false);
  expect(extra.detail).toContain("outside the example shape: ## Credits");

  const swapped = exampleReadme({ controls: null }).replace("## How it works", "## Controls\n\n| a | b |\n\n## How it works");
  expect(checkExampleReadme(example(swapped)).ok).toBe(true);
  const late = exampleReadme({ controls: null }).replace("## Check", "## Controls\n\n| a | b |\n\n## Check");
  const order = checkExampleReadme(example(late));
  expect(order.ok).toBe(false);
  expect(order.detail).toContain("must be in the order ## Run, ## Controls, ## How it works, ## Uses, ## Keep in mind, ## Check");
});

test("an example README names the pull command and live page, three to six passes and a check command", () => {
  const run = checkExampleReadme(example(exampleReadme({ run: "Open the page." })));
  expect(run.ok).toBe(false);
  expect(run.detail).toContain("`npx vgpu examples pull wave`");
  expect(run.detail).toContain("/examples/wave");

  const two = checkExampleReadme(example(exampleReadme({ how: "- `a.wgsl` moves it.\n- `b.wgsl` shades it." })));
  expect(two.ok).toBe(false);
  expect(two.detail).toContain("has 2 bullets, it needs three to six");
  const seven = "- one\n".repeat(7).trimEnd();
  expect(checkExampleReadme(example(exampleReadme({ how: seven }))).detail).toContain("has 7 bullets");
  expect(checkExampleReadme(example(exampleReadme({ how: "- one\n- two\n- three\n- four\n- five\n- six" }))).ok).toBe(true);

  const check = checkExampleReadme(example(exampleReadme({ check: "Run the tests." })));
  expect(check.ok).toBe(false);
  expect(check.detail).toContain("## Check needs its command in a code block");
});

test("the list of examples without a README only shrinks and holds no stale entries", () => {
  const readme = exampleReadme().replace(/wave/g, "a");
  const root = item({
    "a/meta.ts": exampleMeta.replace('"wave"', '"a"'),
    "a/README.md": readme,
    "b/meta.ts": "export const meta = {} as const;\n",
    "b/README.md": "# B\n\nAn older README.\n\n## Architecture\n",
    "c/meta.ts": "export const meta = {} as const;\n",
    "not-an-example/notes.txt": "x",
  });
  const byName = (pending: string[]) => Object.fromEntries(checkExampleReadmes(root, pending).map(({ name, result }) => [name, result]));

  // b has an older README outside the shape and c has none: both may stay on the list.
  const listed = byName(["b", "c"]);
  expect(listed.a.ok).toBe(true);
  expect(listed.b.ok).toBe(true);
  expect(listed.c.ok).toBe(true);

  const oldShape = byName(["c"]);
  expect(oldShape.b.ok).toBe(false);
  expect(oldShape.b.detail).toContain("outside the example shape: ## Architecture");

  const unlisted = byName(["b"]);
  expect(unlisted.c.ok).toBe(false);
  expect(unlisted.c.detail).toMatch(/README\.md is missing/);

  const stale = byName(["a", "b", "c"]);
  expect(stale.a.ok).toBe(false);
  expect(stale.a.detail).toContain("remove it from examplesWithoutReadme");

  const unknown = checkExampleReadmes(root, ["b", "c", "gone"]).find(({ name }) => name === "gone");
  expect(unknown?.result.ok).toBe(false);
  expect(unknown?.result.detail).toContain("not an example");

  const twice = checkExampleReadmes(root, ["b", "c", "c"]).filter(({ name }) => name === "c");
  expect(twice.map(({ result }) => result.ok)).toEqual([true, false]);
  expect(twice[1].result.detail).toContain("listed twice");
});

test("every gallery example has a README of the example shape, except the listed ones", () => {
  const failures = checkExampleReadmes()
    .filter(({ result }) => !result.ok)
    .map(({ name, result }) => `${name}: ${result.detail}`);
  expect(failures).toEqual([]);
  // Lower this number with each batch of READMEs; it never goes up.
  expect(examplesWithoutReadme.length).toBeLessThanOrEqual(35);
});
