import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, expect, test } from "vitest";

import { checkMeta, checkReadme, checkSharedWgsl, checkThumbnail } from "./check-registry.mjs";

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
