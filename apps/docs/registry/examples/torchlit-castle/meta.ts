import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'torchlit-castle',
  title: 'Torchlit castle',
  kind: 'example',
  category: 'simulation',
  description: 'Knock down a castle of 10,000 loose stones at dusk. WebAssembly on several threads works out the fall, and rays trace the light of 93 torches.',
  dependencies: ['vgpu'],
  uses: ['refit-bvh', 'ray-primitive-intersections', 'pcg-hash', 'volume-segment', 'pyramid-bloom', 'filmic-tone-curves', 'temporal-reprojection-aa', 'edge-adaptive-upscale'],
  files: {
    wgsl: 'shared.wgsl',
    typescript: 'scene.ts',
    passes: ['rays.wgsl', 'passes/bodies.wgsl', 'passes/surfaces.wgsl', 'passes/air.wgsl', 'passes/light.wgsl', 'passes/gather.wgsl', 'passes/filter.wgsl', 'passes/march.wgsl', 'passes/compose.wgsl', 'passes/fire.wgsl', 'passes/flame.wgsl', 'passes/settle.wgsl', 'passes/meter.wgsl', 'passes/grade.wgsl', 'passes/keep.wgsl'],
    demo: ['demo/live.ts', 'demo/still.ts'],
    page: ['page.tsx'],
    tests: ['castle.test.ts', 'gpu.test.ts', 'quality.test.ts'],
  },
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 3 } },
  licence: 'MIT',
  provenance: 'Original castle, physics engine and shaders. No external artwork.',
  // 1280 x 720 at high quality, on the GPU, best of several while other programs used it too. The physics
  // has 10,800 stones falling, in Node. Apple M5 Max, 2026-12-23.
  frameMs: 4.5,
  otherCostsMs: { 'physics step on 1 thread': 19, 'physics step on 4 threads': 6.5 },
} as const satisfies ExampleItemMeta;
