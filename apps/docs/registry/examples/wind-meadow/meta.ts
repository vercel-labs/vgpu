import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'wind-meadow',
  title: 'Wind meadow',
  kind: 'example',
  category: 'terrain',
  description: 'Watch gusts cross a field of backlit grass at low sun, or lower the camera to blade height.',
  uses: ['sky-view-lut', 'bezier-blade-grass', 'thickness-translucency', 'oklab-color', 'improved-perlin-noise'],
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
  dependencies: ['vgpu'],
  files: {
    wgsl: 'wind-meadow.wgsl',
    typescript: 'wind-meadow.ts',
    passes: ['passes/sky.wgsl', 'passes/grass.wgsl', 'passes/finish.wgsl'],
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['gpu.test.ts', 'wind-meadow.test.ts'],
  },
  frameMs: null,
} as const satisfies ExampleItemMeta;
