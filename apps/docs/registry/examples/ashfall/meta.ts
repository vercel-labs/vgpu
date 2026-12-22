import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'ashfall',
  title: 'Ashfall',
  kind: 'example',
  category: 'simulation',
  description: 'An ash column two kilometres tall rises from a volcano at dawn, leans with the wind and shades the slope below it.',
  dependencies: ['vgpu'],
  uses: ['fire-smoke-solver', 'volume-lighting', 'volume-segment', 'blackbody-color', 'virtual-pipe-erosion', 'perlin-worley-cloud-noise', 'sky-view-lut', 'aerial-perspective-volume', 'ray-primitive-intersections', 'pyramid-bloom', 'filmic-tone-curves', 'simplex-noise', 'pcg-hash'],
  files: {
    wgsl: 'ashfall.wgsl',
    typescript: 'scene.ts',
    passes: ['passes/soil.wgsl', 'passes/ridges.wgsl', 'passes/ground.wgsl', 'passes/sky.wgsl', 'passes/medium.wgsl', 'passes/plume.wgsl', 'passes/composite.wgsl', 'passes/finish.wgsl'],
    demo: ['demo/live.ts'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts'],
  },
  thumb: { warmupFrames: 180, dt: 0.25 },
  licence: 'MIT',
  provenance: 'Original scene, made entirely in code. No external artwork or data.',
  frameMs: 10.8, // 1280 x 720 at Medium detail: 2.3 to simulate, 8.5 to draw. Apple M5 Max, 2026-12-22.
} as const satisfies ExampleItemMeta;
