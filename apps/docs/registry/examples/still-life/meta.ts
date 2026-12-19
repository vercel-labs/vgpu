import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'still-life',
  title: 'Path-traced still life',
  description: 'Compare the grain in clay, copper and polished silver as two sampling sequences converge under the same softbox.',
  kind: 'example',
  category: 'raytracing',
  uses: ['ray-primitive-intersections', 'ggx-microfacet-brdf', 'ggx-vndf-sampling', 'owen-scrambled-sobol', 'pcg-hash', 'oklab-color'],
  dependencies: ['vgpu'],
  files: {
    wgsl: 'studio.wgsl',
    passes: ['passes/trace.wgsl', 'passes/finish.wgsl'],
    typescript: 'scene.ts',
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['scene.test.ts', 'gpu.test.ts'],
  },
  thumb: { warmupFrames: 255 },
} as const satisfies ExampleItemMeta;
