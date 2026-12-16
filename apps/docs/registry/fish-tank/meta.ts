import type { ExampleItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'fish-tank', title: 'Fish tank', kind: 'example', category: 'simulation',
  description: 'Watch a school of goldfish turn around a flowing inlet, with a new water surface drawn from the falling particles each frame.',
  uses: ['boids', 'sph-fluid', 'marching-cubes'],
  dependencies: ['vgpu'],
  files: {
    wgsl: 'tank.wgsl',
    passes: ['passes/drain.wgsl', 'passes/field.wgsl', 'passes/current.wgsl', 'passes/fish.wgsl', 'passes/glass.wgsl', 'passes/resolve.wgsl'],
    typescript: 'scene.ts', page: ['page.tsx', 'live.ts'], tests: ['gpu.test.ts'],
  },
  thumb: { warmupFrames: 0, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
} as const satisfies ExampleItemMeta;
