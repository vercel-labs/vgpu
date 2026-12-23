import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'ashfall',
  title: 'Ashfall',
  kind: 'example',
  category: 'simulation',
  description: 'An ash column two kilometres tall leans over a volcano at dawn. The eruption is simulated once while the page loads, then played back as a loop without a seam.',
  dependencies: ['vgpu'],
  uses: ['volume-loop', 'fire-smoke-solver', 'volume-lighting', 'volume-segment', 'blackbody-color', 'virtual-pipe-erosion', 'perlin-worley-cloud-noise', 'sky-view-lut', 'aerial-perspective-volume', 'ray-primitive-intersections', 'pyramid-bloom', 'filmic-tone-curves', 'simplex-noise', 'pcg-hash'],
  files: {
    wgsl: 'ashfall.wgsl',
    typescript: 'scene.ts',
    passes: ['passes/soil.wgsl', 'passes/ridges.wgsl', 'passes/shade.wgsl', 'passes/ground.wgsl', 'passes/sky.wgsl', 'passes/medium.wgsl', 'passes/pack.wgsl', 'passes/flow.wgsl', 'passes/plume.wgsl', 'passes/composite.wgsl', 'passes/finish.wgsl'],
    demo: ['demo/live.ts'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts'],
  },
  licence: 'MIT',
  provenance: 'Original scene, made entirely in code. No external artwork or data.',
  frameMs: 3.9, // 1280 x 720 at Low detail, playing the loop. Baking takes 1.4 s. Apple M5 Max, 2026-12-23.
} as const satisfies ExampleItemMeta;
