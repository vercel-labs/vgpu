import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import { afterEach, expect, test } from "vitest";

import {
  checkDependencies,
  checkExampleReadme,
  checkExampleReadmes,
  affectedPreviews,
  checkItemImports,
  checkMeta,
  checkReadme,
  checkRegistryIndex,
  checkSharedWgsl,
  checkThumbnail,
  checkUses,
  checkUsesAcyclic,
  examplesWithoutReadme,
  isInstalled,
  loadItems,
} from "./check-registry.mjs";
import { registryIndexStatus } from "../apps/docs/scripts/generate-registry-index.mjs";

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
  const clean = item({ "a.wgsl": "// @group(0) @binding(0) camera\nexport struct Params { a: f32 }\nexport fn f() -> f32 { return 1.0; }\n" });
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

test("a primitive with the example headings still requires Use, and a bare example fails the full contract", () => {
  const readme = "# x\n\n## Run\n## How it works\n## Uses\n## Keep in mind\n## Check\n";
  const folderFor = (kind: string) => item({ "README.md": readme, "meta.ts": `export const meta = { kind: '${kind}' };` });
  expect(checkReadme(folderFor("example")).ok).toBe(false);
  expect(checkReadme(folderFor("primitive")).ok).toBe(false);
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
  for (const kind of ["example", "primitive"]) {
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

test("meta.kind is example or primitive, and the message names the item", () => {
  for (const kind of ["tool", "Primitive", "material", ""]) {
    const result = checkMeta(join(item({ "x/meta.ts": meta("x", kind) }), "x"));
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("x/meta.ts");
    expect(result.detail).toContain(`kind '${kind}'`);
    expect(result.detail).toContain("example or primitive");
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
  expect(missingHero.detail).toContain("public/registry/x.hero.png is missing");
  const download = checkThumbnail(exampleDir, previews(["x.card.png"]), true);
  expect(download.detail).toContain("public/examples/x.hero.png is missing");
});

test("a README heading inside a code fence does not count", () => {
  const fenced = checkReadme(item({ "README.md": "# x\n\n```md\n## Use\n## Keep in mind\n## Check\n```\n" }));
  expect(fenced.ok).toBe(false);
  expect(fenced.detail).toContain("## Use");
});

const exampleMeta = 'export const meta = { slug: "wave", kind: "example", apiOrder: 0, title: "Wave & Foam", files: ["index.tsx"] } as const;\n';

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
    overrides.check ?? "```sh\npnpm exec vitest run apps/docs/registry/examples/wave\n```",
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

test("a registry example README names its live page and does not offer the pull command, which does not serve it", () => {
  const registry = { gallery: false };
  const offered = checkExampleReadme(example(exampleReadme()), registry);
  expect(offered.ok).toBe(false);
  expect(offered.detail).toContain("does not serve page-only examples");

  const said = "Live page: `/examples/wave`.\n`npx vgpu examples pull` serves the gallery examples only; it does not serve page-only examples.";
  expect(checkExampleReadme(example(exampleReadme({ run: said })), registry).ok).toBe(true);
  expect(checkExampleReadme(example(exampleReadme({ run: "`npx vgpu examples pull` does not serve it yet." })), registry).detail).toContain("/examples/wave");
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
    "registry/examples/a/index.tsx": "",
    "registry/examples/a/meta.ts": exampleMeta.replace('"wave"', '"a"'),
    "registry/examples/a/README.md": readme,
    "registry/examples/b/meta.ts": meta("b", "example"),
    "registry/examples/b/page.tsx": "",
    "registry/examples/b/README.md": "# B\n\nAn older README.\n\n## Architecture\n",
    "registry/examples/c/meta.ts": meta("c", "example"),
    "registry/examples/c/page.tsx": "",
    "registry/not-an-example/notes.txt": "x",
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

test("every example has a README of the example shape, except the listed ones", () => {
  const failures = checkExampleReadmes()
    .filter(({ result }) => !result.ok)
    .map(({ name, result }) => `${name}: ${result.detail}`);
  expect(failures).toEqual([]);
  // Lower this number with each batch of READMEs; it never goes up.
  expect(examplesWithoutReadme.length).toBeLessThanOrEqual(0);
});

// The catalogue checks read item records: `{ folder, slug, kind, dir, meta }`, as `loadItems` returns them.
interface Item {
  folder: string;
  slug: string;
  kind: string;
  dir: string;
  meta: Record<string, unknown>;
}

function catalogue(root: string, entries: [folder: string, kind: string, meta: Record<string, unknown>][]): Item[] {
  return entries.map(([folder, kind, meta]) => ({
    folder,
    slug: basename(folder),
    kind,
    dir: join(root, folder),
    meta: { slug: basename(folder), ...meta },
  }));
}

const roles = (extra: Record<string, unknown> = {}) => ({ wgsl: "x.wgsl", typescript: "x.ts", ...extra });

test("preview selection follows WGSL and demo-only TS imports through cycles", () => {
  const root = item({
    "registry/a/x.wgsl": 'import { b } from "../b/x.wgsl";',
    "registry/b/x.wgsl": 'import { a } from "../a/x.wgsl";',
    "registry/c/demo/view.ts": 'import shader from "../../b/x.wgsl?raw";',
    "registry/examples/d/render-thumbnail.ts": 'export { renderThumbnail } from "../../c/demo/view";',
    "registry/examples/a/render-thumbnail.ts": "export {};",
  });
  const items = catalogue(root, [
    ["registry/examples/d", "example", {}],
    ["registry/c", "primitive", {}],
    ["registry/b", "primitive", {}],
    ["registry/a", "primitive", {}],
    ["registry/examples/a", "example", {}],
  ]);
  expect(affectedPreviews(items, ["registry/a"])).toEqual(items.slice(0, 4));
  expect(affectedPreviews(items, ["registry/examples/a"])).toEqual([items[4]]);
  expect(affectedPreviews(items, ["registry/examples/d", "registry/examples/a"])).toEqual([items[0], items[4]]);
  expect(affectedPreviews(items, ["registry/a", "registry/removed"])).toEqual(items);
  expect(affectedPreviews(items, [])).toEqual(items);
  writeFileSync(join(root, "registry/examples/a/render-thumbnail.ts"), 'import "@/registry/a/x.wgsl";');
  expect(affectedPreviews(items, ["registry/a"])).toEqual(items);
});

test("discovery keeps same-slug examples and primitives distinct and checks both README contracts", async () => {
  const root = item({
    "registry/examples/wave/meta.ts": exampleMeta,
    "registry/examples/wave/index.tsx": "export {};",
    "registry/examples/wave/README.md": exampleReadme(),
    "registry/examples/foam/meta.ts": 'export const meta = { slug: "foam", kind: "example", files: ["page.tsx"] };',
    "registry/examples/foam/page.tsx": "export {};",
    "registry/examples/foam/README.md": exampleReadme({ run: "Live page: /examples/foam" }),
    "registry/wave/meta.ts": 'import type { X } from "../../lib/x";\nexport const meta = { slug: "wave", kind: "primitive", uses: [] } as const satisfies X;\n',
    "registry/wave/page.tsx": "export {};",
    "registry/page-support/renderer.ts": "export {};",
  });
  const items = await loadItems(root);
  expect(items).toHaveLength(3);
  expect(items.find((item) => item.slug === "foam")?.apiOrder).toBeUndefined();
  expect(items).toContainEqual(expect.objectContaining({ folder: "registry/examples/wave", kind: "example", apiOrder: 0, hasPage: true }));
  expect(items).toContainEqual(expect.objectContaining({ folder: "registry/wave", kind: "primitive", dir: join(root, "registry/wave") }));
  const results = checkExampleReadmes(root);
  expect(results).toHaveLength(2);
  expect(results.every(({ result }) => result.ok)).toBe(true);
  writeFileSync(join(root, "registry/examples/wave/README.md"), exampleReadme({ run: "/examples/wave" }));
  expect(checkExampleReadmes(root).find(({ name }) => name === "wave")?.result.detail).toContain("examples pull wave");
});

test("downloads must declare an ordered files array", async () => {
  const root = item({
    "registry/examples/wave/meta.ts": exampleMeta.replace('["index.tsx"]', "{}"),
    "registry/examples/wave/index.tsx": "",
  });
  await expect(loadItems(root)).rejects.toThrow("pair apiOrder with an ordered files array");
});

test("API ordering ignores comments and rejects duplicate positions, gaps and non-integers", () => {
  const root = item({
    "registry/examples/wave/meta.ts": exampleMeta,
    "registry/examples/foam/meta.ts": `// kind: 'primitive', apiOrder: 13\n${exampleMeta.replace('"wave"', '"foam"').replace('apiOrder: 0', 'apiOrder: 1')}`,
  });
  const slugs = registryIndexStatus(root).find((file) => file.path === "lib/example-slugs.ts")!;
  expect(slugs.content).toContain("  'wave',\n  'foam',");
  for (const order of ["0", "2", "1.5", "'1'"]) {
    writeFileSync(join(root, "registry/examples/foam/meta.ts"), exampleMeta.replace('"wave"', '"foam"').replace('apiOrder: 0', `apiOrder: ${order}`));
    expect(() => registryIndexStatus(root)).toThrow(/apiOrder/);
  }
});

test("the committed registry index matches a fresh run of pnpm registry:index", () => {
  const result = checkRegistryIndex();
  expect(result.detail).toContain("fresh");
  expect(result.ok).toBe(true);
});

test("the registry index is stale when a folder is added, and the generator checks slugs and kinds", () => {
  const meta = (slug: string, kind: string) => `export const meta = { slug: '${slug}', kind: '${kind}' };\n`;
  const root = item({
    "registry/b-prim/meta.ts": meta("b-prim", "primitive"),
    "registry/b-prim/page.tsx": "export {};\n",
    "registry/examples/a-ex/meta.ts": meta("a-ex", "example"),
    "registry/examples/a-ex/page.tsx": "export {};\n",
    "registry/examples/wave/meta.ts": exampleMeta,
    "registry/examples/wave/index.tsx": "export {};",
    "registry/no-meta/readme.md": "",
  });
  const stale = checkRegistryIndex(root);
  expect(stale.ok).toBe(false);
  expect(stale.detail).toContain(
    "lib/registry-index.generated.ts and lib/registry-metas.generated.ts and lib/registry-example-pages.generated.ts",
  );

  const status = registryIndexStatus(root);
  for (const entry of status) {
    mkdirSync(dirname(entry.file), { recursive: true });
    writeFileSync(entry.file, entry.content);
  }
  expect(checkRegistryIndex(root).ok).toBe(true);
  const files = Object.fromEntries(status.map(({ path, content }) => [path, content]));
  const index = files["lib/registry-index.generated.ts"];
  const metas = files["lib/registry-metas.generated.ts"];
  const examplePages = files["lib/registry-example-pages.generated.ts"];
  expect(files["lib/example-slugs.ts"]).toContain("export const exampleSlugs = [\n  'wave',\n] as const;");
  expect(files["lib/example-components.ts"]).toContain("../registry/examples/wave");
  expect(examplePages).not.toContain("'wave':");
  expect(index).toContain("export const registryPrimitiveSlugs = [\n  'b-prim',\n] as const;");
  expect(index).toContain("export const registryExampleSlugs = [\n  'wave',\n  'a-ex',\n] as const;");
  expect(index).toContain("'b-prim': () => import('../registry/b-prim/page'),");
  expect(metas).toContain("import { meta as primitive_b_prim } from '../registry/b-prim/meta';");
  expect(metas).toContain("'a-ex': example_a_ex,");
  expect(examplePages).toContain("'a-ex': () => import('../registry/examples/a-ex/page'),");
  expect(index).not.toContain("'a-ex': () => import");

  mkdirSync(join(root, "registry/c"));
  writeFileSync(join(root, "registry/c/meta.ts"), meta("c", "primitive"));
  expect(checkRegistryIndex(root).detail).toContain("stale");
  writeFileSync(join(root, "registry/c/meta.ts"), meta("not-c", "primitive"));
  expect(checkRegistryIndex(root).detail).toContain("has slug 'not-c', which must equal its folder name");
  writeFileSync(join(root, "registry/c/meta.ts"), meta("c", "material"));
  expect(checkRegistryIndex(root).detail).toContain("has kind 'material'");
});

test("every slug in uses names a primitive", () => {
  const base: [string, string, Record<string, unknown>][] = [
    ["registry/examples/g", "example", {}],
    ["registry/p", "primitive", {}],
    ["registry/q", "primitive", { uses: ["p"] }],
  ];
  expect(checkUses(catalogue("/r", [...base, ["registry/examples/e", "example", { uses: ["p", "q"] }]])).ok).toBe(true);

  const example = checkUses(catalogue("/r", [...base, ["registry/examples/e", "example", { uses: ["g"] }]]));
  expect(example.ok).toBe(false);
  expect(example.detail).toContain("registry/examples/e (example) uses 'g', which is an example, not a primitive");

  const unknown = checkUses(catalogue("/r", [...base, ["registry/examples/h", "example", { uses: ["nothing"] }]]));
  expect(unknown.ok).toBe(false);
  expect(unknown.detail).toContain("registry/examples/h (example) uses 'nothing', which is no item");

  const notAList = checkUses(catalogue("/r", [...base, ["registry/examples/e", "example", { uses: "p" }]]));
  expect(notAList.ok).toBe(false);
  expect(notAList.detail).toContain("not a list");
});

test("uses has no cycle among primitives", () => {
  const chain = catalogue("/r", [
    ["registry/a", "primitive", { uses: ["b"] }],
    ["registry/b", "primitive", { uses: ["c"] }],
    ["registry/c", "primitive", {}],
    ["registry/examples/e", "example", { uses: ["a", "b"] }],
  ]);
  expect(checkUsesAcyclic(chain).ok).toBe(true);

  const cycle = checkUsesAcyclic(catalogue("/r", [
    ["registry/a", "primitive", { uses: ["b"] }],
    ["registry/b", "primitive", { uses: ["c"] }],
    ["registry/c", "primitive", { uses: ["a"] }],
  ]));
  expect(cycle.ok).toBe(false);
  expect(cycle.detail).toContain("a -> b -> c -> a");

  const self = checkUsesAcyclic(catalogue("/r", [["registry/a", "primitive", { uses: ["a"] }]]));
  expect(self.ok).toBe(false);
  expect(self.detail).toContain("a -> a");
});

test("a registry item installs its wgsl, passes and typescript, and any file given no role but the conventional ones", () => {
  const [registry, gallery] = catalogue("/r", [
    ["registry/p", "primitive", { files: roles({ passes: ["passes/a.wgsl"], demo: ["demo/x.ts"], page: ["page.tsx", "view.ts"], tests: ["probe.wgsl"] }) }],
    ["registry/examples/g", "example", { files: ["index.tsx", "renderer.ts"] }],
  ]);
  for (const path of ["x.wgsl", "x.ts", "passes/a.wgsl", "unlisted.ts"]) expect(isInstalled(registry, path), path).toBe(true);
  for (const path of ["demo/x.ts", "demo/unlisted.ts", "page.tsx", "view.ts", "probe.wgsl", "render-thumbnail.ts", "meta.ts", "a.test.ts"]) {
    expect(isInstalled(registry, path), path).toBe(false);
  }
  expect(isInstalled(gallery, "renderer.ts")).toBe(true);
  expect(isInstalled(gallery, "render-thumbnail.ts")).toBe(false);
  expect(isInstalled(gallery, "helper.ts")).toBe(false);
});

/** A docs folder with primitives p and q, a registry example e and a gallery example g. */
function tree(files: Record<string, string>, meta: { e?: Record<string, unknown>; p?: Record<string, unknown> } = {}) {
  const root = item({
    "registry/p/x.wgsl": "export fn p() -> f32 { return 1.0; }\n",
    "registry/q/x.wgsl": "export fn q() -> f32 { return 1.0; }\n",
    "registry/page-support/canvas.ts": "export {};\n",
    "registry/examples/g/index.tsx": "export {};\n",
    ...files,
  });
  const items = catalogue(root, [
    ["registry/examples/g", "example", { files: ["index.tsx"] }],
    ["registry/examples/e", "example", { files: roles({ demo: ["demo/render.ts"] }), ...meta.e }],
    ["registry/p", "primitive", { files: roles(), ...meta.p }],
    ["registry/q", "primitive", { files: roles() }],
  ]);
  return { items, e: items[1], p: items[2] };
}

test("an installed file imports another item only when it is a primitive declared in uses, in TypeScript and WGSL", () => {
  const declared = tree(
    { "registry/examples/e/x.ts": 'import { a } from "../../p/x";\n', "registry/examples/e/x.wgsl": 'import { q } from "../../q/x.wgsl";\n' },
    { e: { uses: ["p", "q"] } },
  );
  const ok = checkItemImports(declared.e, declared.items);
  expect(ok.ok, ok.detail).toBe(true);
  expect(ok.detail).toContain("p, q");

  const undeclaredTs = tree({ "registry/examples/e/x.ts": 'import { a } from "../../p/x";\n' });
  const ts = checkItemImports(undeclaredTs.e, undeclaredTs.items);
  expect(ts.ok).toBe(false);
  expect(ts.detail).toContain("registry/examples/e/x.ts imports registry/p without declaring 'p' in uses");

  const undeclaredWgsl = tree({ "registry/examples/e/passes/a.wgsl": 'import { q } from "../../../q/x.wgsl";\n' }, { e: { files: roles({ passes: ["passes/a.wgsl"] }) } });
  const wgsl = checkItemImports(undeclaredWgsl.e, undeclaredWgsl.items);
  expect(wgsl.ok).toBe(false);
  expect(wgsl.detail).toContain("registry/examples/e/passes/a.wgsl imports registry/q without declaring 'q' in uses");

  const example = tree({ "registry/examples/e/x.ts": 'import "../g/index";\n' });
  const toExample = checkItemImports(example.e, example.items);
  expect(toExample.ok).toBe(false);
  expect(toExample.detail).toContain("imports registry/examples/g (example), which is not a primitive");

  const primitiveToPrimitive = tree({ "registry/p/x.ts": 'export { q } from "../q/x";\n' });
  expect(checkItemImports(primitiveToPrimitive.p, primitiveToPrimitive.items).ok).toBe(false);
});

test("an installed file imports nothing outside the item folders, and every declared primitive is imported", () => {
  const support = tree({ "registry/examples/e/x.ts": 'import "../../page-support/canvas";\n' });
  const outside = checkItemImports(support.e, support.items);
  expect(outside.ok).toBe(false);
  expect(outside.detail).toContain("registry/examples/e/x.ts is installed and imports ../../page-support/canvas, outside every item folder");

  const alias = tree({ "registry/examples/e/x.ts": 'import "@/lib/site";\n' });
  expect(checkItemImports(alias.e, alias.items).ok).toBe(false);

  const unused = tree({ "registry/examples/e/demo/render.ts": 'import "../../../p/x";\n' }, { e: { uses: ["p"] } });
  const declaredOnly = checkItemImports(unused.e, unused.items);
  expect(declaredOnly.ok).toBe(false);
  expect(declaredOnly.detail).toContain("declares 'p' in uses, but no installed file imports it");
});

test("demos, pages, tests and thumbnails may import any primitive, and an example only when it is derivation.extractedFrom", () => {
  const free = tree({
    "registry/examples/e/demo/render.ts": 'import "../../../p/x";\nimport "../../../page-support/canvas";\n',
    "registry/examples/e/render-thumbnail.ts": 'import "../../q/x";\n',
    "registry/examples/e/a.test.ts": 'import "../../q/x";\n',
    "registry/examples/e/page.tsx": 'import "../../p/x";\n',
  });
  const result = checkItemImports(free.e, free.items);
  expect(result.ok, result.detail).toBe(true);

  const example = tree({ "registry/p/a.test.ts": 'import "../examples/g/index";\n' });
  const toExample = checkItemImports(example.p, example.items);
  expect(toExample.ok).toBe(false);
  expect(toExample.detail).toContain("registry/p/a.test.ts imports registry/examples/g (example)");

  const extracted = tree(
    { "registry/p/a.test.ts": 'import "../examples/g/index";\n' },
    { p: { derivation: { extractedFrom: "apps/docs/registry/examples/g", equations: [] } } },
  );
  expect(checkItemImports(extracted.p, extracted.items).ok).toBe(true);
});

test("a registry item's dependencies are exactly the packages its installed files import", () => {
  const files = {
    "registry/p/x.ts": 'import { init } from "vgpu";\nimport type { Frame } from "vgpu/scene";\nimport { join } from "node:path";\n',
    "registry/p/x.wgsl": 'import { tonemap } from "@vgpu/wgsl-std/color";\n',
    "registry/p/demo/render.ts": 'import { PNG } from "pngjs";\n',
  };
  const ok = tree(files, { p: { dependencies: ["vgpu", "@vgpu/wgsl-std"] } });
  const result = checkDependencies(ok.p, ok.items);
  expect(result.ok, result.detail).toBe(true);

  const missing = tree(files, { p: { dependencies: ["vgpu"] } });
  const lacking = checkDependencies(missing.p, missing.items);
  expect(lacking.ok).toBe(false);
  expect(lacking.detail).toContain("installed files import @vgpu/wgsl-std, missing from dependencies");

  const extra = tree(files, { p: { dependencies: ["vgpu", "@vgpu/wgsl-std", "pngjs"] } });
  const unused = checkDependencies(extra.p, extra.items);
  expect(unused.ok).toBe(false);
  expect(unused.detail).toContain("dependencies lists pngjs, which no installed file imports");
});

test("registry examples need a live page but not a gallery pull command", () => {
  const dir = item({});
  const slug = basename(dir);
  const readme = `# Field\n\nA field.\n## Run\n/examples/${slug}\n## How it works\n- a\n- b\n- c\n## Keep in mind\nSize.\n## Check\n\`\`\`sh\ntest\n\`\`\``;
  writeFileSync(join(dir, "README.md"), readme);
  expect(checkExampleReadme(dir, { gallery: false }).ok).toBe(true);
  expect(checkExampleReadme(dir).ok).toBe(false);
  writeFileSync(join(dir, "README.md"), readme.replace(`/examples/${slug}`, ""));
  expect(checkExampleReadme(dir, { gallery: false }).ok).toBe(false);
});

test("registry examples with Run use the full example README contract, not the primitive headings", () => {
  const dir = join(item({ "x/meta.ts": meta("x", "example"), "x/README.md": "# x\n\nScene.\n\n## Run\n" }), "x");
  expect(checkReadme(dir).detail).toContain("## How it works");
  expect(checkReadme(join(process.cwd(), "apps/docs/registry/examples/courtyard")).ok).toBe(true);
});
