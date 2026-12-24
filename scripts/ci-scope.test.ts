import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registryCommands } from "../.github/workflows/registry-ci.mjs";
import { describe, expect, it } from "vitest";
import { ciScope, previewScope, testedBase } from "../.github/workflows/ci-scope.mjs";

describe("tested PR merge", () => {
  it("uses the actual first parent even when GitHub has rebuilt the merge", () => {
    expect(testedBase("merge newer-base pr-head\n", "merge", "pr-head")).toBe("newer-base");
  });

  it.each(["merge", "merge base", "other base pr-head", "merge base other", "merge base pr-head extra"])(
    "keeps full coverage for an unverified checkout: %s", (revision) => {
      expect(testedBase(revision, "merge", "pr-head")).toBeUndefined();
    },
  );
});

describe("PR CI scope", () => {
  it.each([
    ["README.md", "metadata"],
    [".github/guides/implementation.md", "metadata"],
    ["apps/factory/agent/index.ts", "factory"],
    ["docs/topics/setup.docs.md", "site"],
    ["apps/docs/app/[lang]/(home)/components/hero.tsx", "site"],
    ["apps/docs/app/[lang]/(home)/components/prism-background/prism-gpu.test.ts", "render"],
    ["apps/docs/components/scene.wgsl", "render"],
    ["apps/docs/registry/examples/demo/main.ts", "render"],
    ["apps/docs/public/registry/a.png", "render"],
    ["apps/docs/registry/a.ts", "render"],
    ["apps/docs/registry/ROADMAP.md", "site"],
    ["scripts/check-registry.mjs", "render"],
    ["scripts/check-registry.test.ts", "render"],
    ["examples/fluid-validation/src/fluid-gpu.test.ts", "render"],
  ])("routes %s without narrowing pushes", (path, scope) => {
    expect(ciScope("pull_request", [path, "AGENTS.md"])).toBe(scope);
    expect(ciScope("push", [path])).toBe("full");
  });

  it.each([
    "packages/wgsl/src/compiler.ts", "packages/core/src/index.ts", "packages/vgpu/lib/docs/a.md",
    "pnpm-lock.yaml", "apps/docs/package.json", "examples/next-wgsl/app/page.tsx",
    ".github/workflows/ci.yml", "scripts/ci-scope.test.ts", "new-area/file",
  ])("keeps full coverage when %s also changes or moves into docs", (path) => {
    expect(ciScope("pull_request", [path, "docs/topic.md"])).toBe("full");
  });

  it("combines related scopes and falls back for unrelated or empty diffs", () => {
    expect(ciScope("pull_request", ["docs/a.md", "apps/docs/registry/examples/demo/a.ts"])).toBe("render");
    expect(ciScope("pull_request", ["docs/a.md", "apps/factory/a.ts"])).toBe("full");
    expect(ciScope("pull_request", [])).toBe("full");
  });
});

describe("registry preview inputs", () => {
  const source = "apps/docs/registry/foam/passes/trace.wgsl";
  it("unions item folders and baselines alongside generated indexes and docs", () => {
    expect(previewScope("pull_request", [
      source, "apps/docs/registry/foam/meta.ts", "apps/docs/public/registry/foam.card.png",
      "apps/docs/public/registry/ocean.hero.png", "apps/docs/registry/ROADMAP.md",
      "apps/docs/lib/registry-index.generated.ts", "README.md",
    ])).toBe('["registry/foam","registry/ocean"]');
  });

  it("ignores the generated slug list only alongside identifiable registry changes", () => {
    const slugs = "apps/docs/lib/registry-slugs.generated.ts";
    const items = ["apps/docs/registry/foam/meta.ts", "apps/docs/registry/examples/reef/meta.ts"];
    expect(previewScope("pull_request", [...items, slugs])).toBe('["registry/examples/reef","registry/foam"]');
    expect(previewScope("pull_request", [slugs])).toBe("all");
    expect(previewScope("pull_request", [...items, slugs, "apps/docs/lib/registry-slugs.ts"])).toBe("all");
    expect(previewScope("push", [...items, slugs])).toBe("all");
  });

  it("keeps both fft-ocean folders distinct and maps each baseline to its owner", () => {
    const example = "apps/docs/registry/examples/fft-ocean/render-thumbnail.ts";
    expect(previewScope("pull_request", [example, "apps/docs/lib/examples-source.generated.ts"])).toBe('["registry/examples/fft-ocean"]');
    expect(previewScope("pull_request", ["apps/docs/public/examples/fft-ocean.hero.png"])).toBe('["registry/examples/fft-ocean"]');
    expect(previewScope("pull_request", ["apps/docs/public/registry/fft-ocean.card.png"])).toBe('["registry/fft-ocean"]');
    expect(previewScope("pull_request", [example, "apps/docs/registry/fft-ocean/meta.ts", "apps/docs/public/registry/reef.card.png"])).toBe(
      '["registry/examples/fft-ocean","registry/examples/reef","registry/fft-ocean"]',
    );
  });

  it.each([
    "apps/docs/registry/thumbnail-support/present.ts", "apps/docs/registry/shared.ts",
    "apps/docs/registry/examples/shared.ts", "apps/docs/registry/examples/a\nb/meta.ts",
    "apps/docs/public/examples/unknown.png",
    "apps/docs/scripts/render-example-thumbs.mjs", "apps/docs/public/registry/unknown.png",
    "packages/core/src/index.ts", "pnpm-lock.yaml", "apps/docs/registry/a\nb/meta.ts",
  ])("does not narrow mixed changes with %s", (path) => {
    expect(previewScope("pull_request", [source, path])).toBe("all");
  });

  it("keeps pushes, empty diffs and generated-only changes full", () => {
    expect(previewScope("push", [source])).toBe("all");
    expect(previewScope("pull_request", [])).toBe("all");
    expect(previewScope("pull_request", ["apps/docs/lib/registry-metas.generated.ts"])).toBe("all");
  });
});

describe("registry execution plan", () => {
  it("shares the import closure across Vitest and proofs without dropping non-item tests", () => {
    const root = mkdtempSync(join(tmpdir(), "registry-ci-"));
    function item(folder: string, file: string, source: string, apiOrder?: number) {
      const dir = join(root, folder);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, file), source);
      return { folder, dir, slug: folder.split("/").at(-1)!, meta: {}, apiOrder };
    }
    try {
      const items = [
        item("registry/heat", "heat.wgsl", "export fn heat() {}"),
        item("registry/gas", "gas.wgsl", 'import { heat } from "../heat/heat.wgsl";'),
        item("registry/examples/fire", "gpu.test.ts", 'import gas from "../../gas/gas.wgsl";'),
        item("registry/examples/heat", "demo.ts", "export {};", 0),
        item("registry/examples/honey", "gpu.test.ts", "export {};"),
      ];
      const change = previewScope("pull_request", ["apps/docs/registry/heat/heat.wgsl"]);
      const exclude = [
        "--exclude=apps/docs/registry/examples/heat/**/!(catalogue).test.ts",
        "--exclude=apps/docs/registry/examples/honey/**/!(catalogue).test.ts",
      ];
      const registry = ["exec", "vitest", "run", "apps/docs/registry", "--testTimeout=120000",
        "--reporter=default", "--reporter=./.github/workflows/registry-ci.mjs"];
      expect(registryCommands("registry", items, change)).toEqual([[...registry, ...exclude]]);
      expect(registryCommands("workspace", items, change)).toEqual([["exec", "vitest", "run", ...exclude]]);
      expect(registryCommands("proofs", items, change)).toEqual([]);
      items.push(item("registry/examples/other", "demo.ts", "export {};", 1));
      expect(registryCommands("proofs", items, '["registry/examples/heat"]')).toEqual([
        ["--filter", "docs", "render:proof", "--", "--only", "heat"],
      ]);
      for (const scope of [undefined, "all", "[]", '["registry/missing"]', '["registry/page-support"]']) {
        expect(registryCommands("registry", items, scope)).toEqual([registry]);
        expect(registryCommands("workspace", items, scope)).toEqual([["exec", "vitest", "run"]]);
        expect(registryCommands("proofs", items, scope)).toEqual([["--filter", "docs", "render:proof"]]);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
