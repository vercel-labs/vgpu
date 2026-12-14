import { describe, expect, it } from "vitest";
import { ciScope } from "../.github/workflows/ci-scope.mjs";

describe("PR CI scope", () => {
  it.each([
    ["README.md", "metadata"],
    [".github/guides/implementation.md", "metadata"],
    ["apps/factory/agent/index.ts", "factory"],
    ["docs/topics/setup.docs.md", "site"],
    ["apps/docs/app/[lang]/(home)/components/hero.tsx", "site"],
    ["apps/docs/app/[lang]/(home)/components/prism-background/prism-gpu.test.ts", "render"],
    ["apps/docs/components/scene.wgsl", "render"],
    ["apps/docs/examples/demo/main.ts", "render"],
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
    expect(ciScope("pull_request", ["docs/a.md", "apps/docs/examples/a.ts"])).toBe("render");
    expect(ciScope("pull_request", ["docs/a.md", "apps/factory/a.ts"])).toBe("full");
    expect(ciScope("pull_request", [])).toBe("full");
  });
});
