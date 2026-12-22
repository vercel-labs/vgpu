import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'burning-stag',
  title: 'Burning stag',
  kind: 'example',
  category: 'simulation',
  description: 'A stag woven from driftwood burns on a wet beach at dusk. Fire takes it from the hooves up, branch by branch, until only a black frame is left. Click any branch to light it.',
  dependencies: ['vgpu'],
  uses: ['fire-spread', 'fire-smoke-solver', 'volume-lighting', 'volume-segment', 'blackbody-color', 'ray-primitive-intersections', 'pyramid-bloom', 'filmic-tone-curves', 'luma-edge-aa', 'cellular-noise', 'simplex-noise', 'pcg-hash'],
  files: {
    wgsl: 'burning-stag.wgsl',
    typescript: 'scene.ts',
    passes: ['passes/stag.wgsl', 'passes/beach.wgsl', 'passes/medium.wgsl', 'passes/fire.wgsl', 'passes/mirror.wgsl', 'passes/lay.wgsl', 'passes/sparks.wgsl', 'passes/sparks-draw.wgsl', 'passes/finish.wgsl'],
    demo: ['demo/model.py', 'demo/live.ts'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts'],
  },
  thumb: { warmupFrames: 620 },
  licence: 'MIT',
  provenance: 'Original scene. The branches come from demo/model.py, seed 907; beach, sea and sky are made in the shaders. No external artwork.',
  frameMs: 5.9, // 1280 x 720 at Medium detail: 3.2 to simulate, 2.6 to draw. Apple M5 Max, 2026-12-22.
} as const satisfies ExampleItemMeta;
