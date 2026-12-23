import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'burning-stag',
  title: 'Burning stag',
  kind: 'example',
  category: 'simulation',
  description: 'A stag woven from driftwood burns on a wet beach at dusk. Fire takes it from the hooves up until the legs give way and it comes down in a shower of sparks. Click any branch to light it.',
  dependencies: ['vgpu'],
  uses: ['fire-spread', 'breakable-rods', 'fire-smoke-solver', 'volume-lighting', 'volume-segment', 'blackbody-color', 'ray-primitive-intersections', 'pyramid-bloom', 'filmic-tone-curves', 'luma-edge-aa', 'cellular-noise', 'simplex-noise', 'pcg-hash'],
  files: {
    wgsl: 'burning-stag.wgsl',
    typescript: 'scene.ts',
    passes: ['passes/weaken.wgsl', 'passes/carry.wgsl', 'passes/stag.wgsl', 'passes/beach.wgsl', 'passes/medium.wgsl', 'passes/fire.wgsl', 'passes/mirror.wgsl', 'passes/lay.wgsl', 'passes/sparks.wgsl', 'passes/sparks-draw.wgsl', 'passes/finish.wgsl'],
    demo: ['demo/model.py', 'demo/live.ts'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts'],
  },
  thumb: { warmupFrames: 620 },
  licence: 'MIT',
  provenance: 'Original scene. The branches come from demo/model.py, seed 907; beach, sea and sky are made in the shaders. No external artwork.',
  frameMs: 3.8, // 1280 x 720 at Medium detail: 2.1 to simulate, 1.7 to draw. Apple M5 Max, 2026-12-23.
} as const satisfies ExampleItemMeta;
