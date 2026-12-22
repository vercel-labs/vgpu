import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'campfire',
  title: 'Campfire',
  kind: 'example',
  category: 'simulation',
  description: 'Flames climb between leaning logs in a forest clearing. The fire you see is the only lamp: it lights the stones, the pine needles and its own smoke.',
  dependencies: ['vgpu'],
  uses: ['fire-smoke-solver', 'volume-lighting', 'volume-segment', 'blackbody-color', 'ray-primitive-intersections', 'bokeh-gather-dof', 'pyramid-bloom', 'filmic-tone-curves', 'luma-edge-aa', 'ggx-microfacet-brdf', 'cellular-noise', 'simplex-noise', 'pcg-hash'],
  files: {
    wgsl: 'campfire.wgsl',
    typescript: 'scene.ts',
    passes: ['flame.wgsl', 'passes/solid.wgsl', 'passes/medium.wgsl', 'passes/shade.wgsl', 'passes/surface.wgsl', 'passes/ground.wgsl', 'passes/needles.wgsl', 'passes/ferns.wgsl', 'passes/forest.wgsl', 'passes/sky.wgsl', 'passes/sparks.wgsl', 'passes/sparks-draw.wgsl', 'passes/depth.wgsl', 'passes/volume.wgsl', 'passes/composite.wgsl', 'passes/finish.wgsl'],
    demo: ['demo/model.py', 'demo/live.ts'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts'],
  },
  thumb: { warmupFrames: 110 },
  licence: 'MIT',
  provenance: 'Original scene. Logs, stones and charcoal come from demo/model.py, seed 4127; everything else is made in the shaders. No external artwork.',
  frameMs: 6.8, // 1280 x 720 at Medium detail: 2.8 to simulate, 4.0 to draw. Apple M5 Max, 2026-12-22.
} as const satisfies ExampleItemMeta;
