import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'liquid-metal-foundry',
  title: 'Liquid metal foundry',
  kind: 'example',
  category: 'raytracing',
  description:
    'Eight liquid metal drops spiral together and fuse. The glowing mass twists into a polished trefoil knot, then melts back into droplets.',
  dependencies: ['vgpu'],
  uses: [
    'sdf-operators',
    'sphere-tracing',
    'pyramid-bloom',
    'filmic-tone-curves',
    'oklab-color',
    'split-sum-ibl',
    'sh-irradiance',
    'simplex-noise',
    'brushed-grain',
  ],
  files: {
    wgsl: 'foundry.wgsl',
    typescript: 'foundry.ts',
    passes: ['passes/studio.wgsl', 'passes/metal.wgsl', 'passes/display.wgsl'],
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  licence: 'MIT',
  provenance: 'Original procedural sculpture and studio lighting. No external textures or models.',
  frameMs: null,
} as const satisfies ExampleItemMeta;
