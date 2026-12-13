import type { ExampleItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'city-at-dusk',
  title: 'City at dusk',
  kind: 'example',
  category: 'lighting',
  description:
    'Fly through a dense city as the last sunlight reaches the avenues. Switch to the lot map to see which buildings survived culling.',
  dependencies: ['vgpu'],
  uses: [
    'depth-pyramid-culling',
    'variance-shadow-maps',
    'parallel-split-shadow-maps',
    'motion-blur-reconstruction',
    'scalable-ambient-obscurance',
    'sky-view-lut',
    'aerial-perspective-volume',
    'pyramid-bloom',
    'filmic-tone-curves',
  ],
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 3 } },
  files: {
    wgsl: 'city.wgsl',
    typescript: 'city-at-dusk.ts',
    passes: [
      'passes/arguments.wgsl',
      'passes/bounds.wgsl',
      'passes/depth.wgsl',
      'passes/shadow.wgsl',
      'passes/surfaces.wgsl',
      'passes/light.wgsl',
      'passes/finish.wgsl',
    ],
    demo: ['demo/model.py', 'demo/live.ts'],
    page: ['page.tsx'],
    tests: ['city.test.ts', 'gpu.test.ts'],
  },
  licence: 'MIT',
  provenance:
    'Original twelve-mesh district.gltf.json from demo/model.py, seed 482, with procedural materials. No imported artwork.',
} as const satisfies ExampleItemMeta;
