import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, expect, test } from "vitest";

import {
  checkDependencies,
  checkItemImports,
  checkMeta,
  checkReadme,
  checkRegistryList,
  checkSharedWgsl,
  checkThumbnail,
  checkUses,
  checkUsesAcyclic,
  isInstalled,
  loadItems,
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
    slug: folder.split("/")[1],
    kind,
    dir: join(root, folder),
    meta: { slug: folder.split("/")[1], ...meta },
  }));
}

const roles = (extra: Record<string, unknown> = {}) => ({ wgsl: "x.wgsl", typescript: "x.ts", ...extra });

test("loadItems reads both folders; a gallery example's folder makes it an example", async () => {
  const root = item({
    "examples/a/meta.ts": 'export const meta = { slug: "a", files: ["index.tsx"] } as const;\n',
    "registry/p/meta.ts": 'import type { X } from "../../lib/x";\nexport const meta = { slug: "p", kind: "primitive", uses: [] } as const satisfies X;\n',
    "registry/page-support/renderer.ts": "export {};\n",
  });
  const items = await loadItems(root);
  expect(items.map(({ folder, slug, kind }) => ({ folder, slug, kind }))).toEqual([
    { folder: "examples/a", slug: "a", kind: "example" },
    { folder: "registry/p", slug: "p", kind: "primitive" },
  ]);
  expect(items[1].dir).toBe(join(root, "registry/p"));
});

test("every registry folder is listed in lib/registry-slugs.ts under its kind, and nothing else is", () => {
  const items = catalogue("/r", [
    ["examples/g", "example", {}],
    ["registry/p", "primitive", {}],
    ["registry/e", "example", {}],
  ]);
  expect(checkRegistryList(items, { primitive: ["p"], example: ["e"] }).ok).toBe(true);

  const unlisted = checkRegistryList(items, { primitive: [], example: ["e"] });
  expect(unlisted.ok).toBe(false);
  expect(unlisted.detail).toContain("registry/p (primitive) is not listed");

  const wrongKind = checkRegistryList(items, { primitive: ["p", "e"], example: [] });
  expect(wrongKind.ok).toBe(false);
  expect(wrongKind.detail).toContain("lists 'e' as primitive, but its meta.ts says example");

  const missing = checkRegistryList(items, { primitive: ["p", "gone"], example: ["e"] });
  expect(missing.ok).toBe(false);
  expect(missing.detail).toContain("lists primitive 'gone', which has no registry folder");
});

test("every slug in uses names a primitive", () => {
  const base: [string, string, Record<string, unknown>][] = [
    ["examples/g", "example", {}],
    ["registry/p", "primitive", {}],
    ["registry/q", "primitive", { uses: ["p"] }],
  ];
  expect(checkUses(catalogue("/r", [...base, ["registry/e", "example", { uses: ["p", "q"] }]])).ok).toBe(true);

  const example = checkUses(catalogue("/r", [...base, ["registry/e", "example", { uses: ["g"] }]]));
  expect(example.ok).toBe(false);
  expect(example.detail).toContain("registry/e (example) uses 'g', which is an example, not a primitive");

  const unknown = checkUses(catalogue("/r", [...base, ["examples/h", "example", { uses: ["nothing"] }]]));
  expect(unknown.ok).toBe(false);
  expect(unknown.detail).toContain("examples/h (example) uses 'nothing', which is no item");

  const notAList = checkUses(catalogue("/r", [...base, ["registry/e", "example", { uses: "p" }]]));
  expect(notAList.ok).toBe(false);
  expect(notAList.detail).toContain("not a list");
});

test("uses has no cycle among primitives", () => {
  const chain = catalogue("/r", [
    ["registry/a", "primitive", { uses: ["b"] }],
    ["registry/b", "primitive", { uses: ["c"] }],
    ["registry/c", "primitive", {}],
    ["registry/e", "example", { uses: ["a", "b"] }],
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
    ["examples/g", "example", { files: ["index.tsx", "renderer.ts"] }],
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
    "examples/g/index.tsx": "export {};\n",
    ...files,
  });
  const items = catalogue(root, [
    ["examples/g", "example", { files: ["index.tsx"] }],
    ["registry/e", "example", { files: roles({ demo: ["demo/render.ts"] }), ...meta.e }],
    ["registry/p", "primitive", { files: roles(), ...meta.p }],
    ["registry/q", "primitive", { files: roles() }],
  ]);
  return { items, e: items[1], p: items[2] };
}

test("an installed file imports another item only when it is a primitive declared in uses, in TypeScript and WGSL", () => {
  const declared = tree(
    { "registry/e/x.ts": 'import { a } from "../p/x";\n', "registry/e/x.wgsl": 'import { q } from "../q/x.wgsl";\n' },
    { e: { uses: ["p", "q"] } },
  );
  const ok = checkItemImports(declared.e, declared.items);
  expect(ok.ok, ok.detail).toBe(true);
  expect(ok.detail).toContain("p, q");

  const undeclaredTs = tree({ "registry/e/x.ts": 'import { a } from "../p/x";\n' });
  const ts = checkItemImports(undeclaredTs.e, undeclaredTs.items);
  expect(ts.ok).toBe(false);
  expect(ts.detail).toContain("registry/e/x.ts imports registry/p without declaring 'p' in uses");

  const undeclaredWgsl = tree({ "registry/e/passes/a.wgsl": 'import { q } from "../../q/x.wgsl";\n' }, { e: { files: roles({ passes: ["passes/a.wgsl"] }) } });
  const wgsl = checkItemImports(undeclaredWgsl.e, undeclaredWgsl.items);
  expect(wgsl.ok).toBe(false);
  expect(wgsl.detail).toContain("registry/e/passes/a.wgsl imports registry/q without declaring 'q' in uses");

  const example = tree({ "registry/e/x.ts": 'import "../../examples/g/index";\n' });
  const toExample = checkItemImports(example.e, example.items);
  expect(toExample.ok).toBe(false);
  expect(toExample.detail).toContain("imports examples/g (example), which is not a primitive");

  const primitiveToPrimitive = tree({ "registry/p/x.ts": 'export { q } from "../q/x";\n' });
  expect(checkItemImports(primitiveToPrimitive.p, primitiveToPrimitive.items).ok).toBe(false);
});

test("an installed file imports nothing outside the item folders, and every declared primitive is imported", () => {
  const support = tree({ "registry/e/x.ts": 'import "../page-support/canvas";\n' });
  const outside = checkItemImports(support.e, support.items);
  expect(outside.ok).toBe(false);
  expect(outside.detail).toContain("registry/e/x.ts is installed and imports ../page-support/canvas, outside every item folder");

  const alias = tree({ "registry/e/x.ts": 'import "@/lib/site";\n' });
  expect(checkItemImports(alias.e, alias.items).ok).toBe(false);

  const unused = tree({ "registry/e/demo/render.ts": 'import "../../p/x";\n' }, { e: { uses: ["p"] } });
  const declaredOnly = checkItemImports(unused.e, unused.items);
  expect(declaredOnly.ok).toBe(false);
  expect(declaredOnly.detail).toContain("declares 'p' in uses, but no installed file imports it");
});

test("demos, pages, tests and thumbnails may import any primitive, and an example only when it is derivation.extractedFrom", () => {
  const free = tree({
    "registry/e/demo/render.ts": 'import "../../p/x";\nimport "../../page-support/canvas";\n',
    "registry/e/render-thumbnail.ts": 'import "../q/x";\n',
    "registry/e/a.test.ts": 'import "../q/x";\n',
    "registry/e/page.tsx": 'import "../p/x";\n',
  });
  const result = checkItemImports(free.e, free.items);
  expect(result.ok, result.detail).toBe(true);

  const example = tree({ "registry/p/a.test.ts": 'import "../../examples/g/index";\n' });
  const toExample = checkItemImports(example.p, example.items);
  expect(toExample.ok).toBe(false);
  expect(toExample.detail).toContain("registry/p/a.test.ts imports examples/g (example)");

  const extracted = tree(
    { "registry/p/a.test.ts": 'import "../../examples/g/index";\n' },
    { p: { derivation: { extractedFrom: "apps/docs/examples/g", equations: [] } } },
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
