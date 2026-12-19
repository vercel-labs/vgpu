import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'slime-creature',
  title: 'Slime creature',
  kind: 'example',
  category: 'simulation',
  description: 'Hop over and around pegs, slice the slime in two and watch the halves hop back together.',
  uses: ['marching-cubes', 'thickness-translucency'],
  dependencies: ['vgpu'],
  files: {
    wgsl: 'space.wgsl',
    passes: ['clear.wgsl', 'sun.wgsl', 'body.wgsl', 'table.wgsl', 'faces.wgsl', 'resolve.wgsl'],
    typescript: 'scene.ts',
    page: ['page.tsx', 'live.ts'],
    tests: ['motion.test.ts', 'gpu.test.ts'],
  },
  thumb: { warmupFrames: 0, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
} as const satisfies ExampleItemMeta;
