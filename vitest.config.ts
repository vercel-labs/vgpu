import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import { wgslVitePlugin } from "./packages/wgsl/src/loader-vite/index.ts";
import { assertSnapshotEnvironment } from "./scripts/lib/visual-snapshot.mjs";

if (process.env.VGPU_SNAPSHOT_MODE || process.env.VGPU_WRITE_SNAPSHOTS) assertSnapshotEnvironment();

export default defineConfig({
  plugins: [wgslVitePlugin()],
  test: {
    // Geistdocs ships extensionless ESM imports that need Vite resolution.
    server: { deps: { inline: ["@vercel/geistdocs"] } },
    include: [
      "packages/**/*.test.ts",
      "examples/**/*.test.ts",
      "apps/docs/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
    // Replaces the deprecated `poolMatchGlobs` entry that forced `forks` for
    // packages/adapter-node/tests and packages/render/tests. `forks` was
    // already the resolved pool for the whole suite (it is Vitest's default),
    // so pinning it globally preserves the previous behaviour exactly while
    // no longer depending on that default.
    pool: "forks",
    testTimeout: 30_000,
  },
  resolve: {
    alias: [
      { find: "server-only", replacement: resolve("apps/docs/lib/server-only-stub.ts") },
      { find: "vgpu/node", replacement: resolve("packages/vgpu-api/src/node.ts") },
      { find: "vgpu/mock", replacement: resolve("packages/vgpu-api/src/mock.ts") },
      { find: "vgpu/scene/gpu", replacement: resolve("packages/vgpu-api/src/scene/gpu.ts") },
      { find: "vgpu/scene", replacement: resolve("packages/vgpu-api/src/scene.ts") },
      { find: "vgpu/core", replacement: resolve("packages/vgpu-api/src/core.ts") },
      { find: "vgpu/three", replacement: resolve("packages/vgpu-api/src/three.ts") },
      { find: "vgpu", replacement: resolve("packages/vgpu-api/src/index.ts") },
      { find: "@vgpu/wgsl/prepare", replacement: resolve("packages/wgsl/src/prepare.ts") },
      { find: "@vgpu/wgsl/_packed", replacement: resolve("packages/wgsl/src/packed-metadata.ts") },
      { find: "@vgpu/wgsl/_metadata.wgsl", replacement: resolve("packages/wgsl/src/metadata.wgsl") },
      { find: "@vgpu/wgsl/loader-webpack", replacement: resolve("packages/wgsl/src/loader-webpack/index.ts") },
      { find: "@vgpu/wgsl/loader-vite", replacement: resolve("packages/wgsl/src/loader-vite/index.ts") },
      { find: "@vgpu/wgsl/runtime", replacement: resolve("packages/wgsl/src/runtime/resolve-shader.ts") },
      { find: "@vgpu/wgsl/reflect-source", replacement: resolve("packages/wgsl/src/runtime/reflect-source.ts") },
      { find: "@vgpu/core", replacement: resolve("packages/core/src/index.ts") },
      { find: "@vgpu/adapter-node", replacement: resolve("packages/adapter-node/src/index.ts") },
      { find: "@vgpu/adapter-mock", replacement: resolve("packages/adapter-mock/src/index.ts") },
      { find: "@vgpu/wgsl", replacement: resolve("packages/wgsl/src/index.ts") },
      { find: "@vgpu/render/inspect", replacement: resolve("packages/render/src/inspect/index.ts") },
      { find: "@vgpu/render/utils", replacement: resolve("packages/render/src/utils/index.ts") },
      { find: "@vgpu/render/edit", replacement: resolve("packages/render/src/edit/index.ts") },
      { find: "@vgpu/render/perf", replacement: resolve("packages/render/src/perf/index.ts") },
    ],
  },
});
