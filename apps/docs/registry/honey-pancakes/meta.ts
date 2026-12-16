import type { ExampleItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'honey-pancakes',
  title: 'Honey pancakes',
  kind: 'example',
  category: 'simulation',
  description:
    'Steer a ribbon of honey as it coils on hot pancakes, spreads into a golden pool and slips over the edge.',
  uses: ['sph-fluid', 'marching-cubes', 'thickness-translucency'],
  dependencies: ['vgpu'],
  files: {
    wgsl: 'breakfast.wgsl',
    passes: [
      'passes/convert.wgsl',
      'passes/clear.wgsl',
      'passes/pour.wgsl',
      'passes/splat.wgsl',
      'passes/table.wgsl',
      'passes/honey.wgsl',
      'passes/resolve.wgsl',
    ],
    typescript: 'scene.ts',
    page: ['page.tsx', 'live.ts'],
    tests: ['gpu.test.ts'],
  },
  thumb: { warmupFrames: 0, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
} as const satisfies ExampleItemMeta;
