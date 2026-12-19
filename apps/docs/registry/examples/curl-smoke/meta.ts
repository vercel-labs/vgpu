import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'curl-smoke',
  title: 'Curl smoke',
  description: 'Follow a million particles through a curl-noise field as hot dust cools from amber to blue.',
  kind: 'example',
  category: 'simulation',
  uses: ['curl-noise', 'pcg-hash', 'blelloch-scan', 'oklab-color'],
  dependencies: ['vgpu'],
  files: {
    wgsl: 'smoke.wgsl',
    passes: ['passes/advect.wgsl', 'passes/compact.wgsl', 'passes/dust.wgsl', 'passes/resolve.wgsl'],
    typescript: 'scene.ts',
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['scene.test.ts', 'gpu.test.ts'],
  },
  thumb: { warmupFrames: 0, requiredLimits: { maxStorageBuffersInVertexStage: 1 } },
} as const satisfies ExampleItemMeta;
