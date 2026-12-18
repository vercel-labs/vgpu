import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'golden-hour-valley',
  title: 'Golden-hour valley',
  kind: 'example',
  category: 'sky',
  description:
    'Travel above a winding valley as sunlight cuts through ground fog. Compare two clear skies and their light on the hills.',
  uses: [
    'simplex-noise',
    'hosek-wilkie-sky',
    'sky-view-lut',
    'sh-irradiance',
    'aerial-perspective-volume',
    'froxel-volumetric-fog',
    'filmic-tone-curves',
  ],
  dependencies: ['vgpu'],
  licence: 'MIT',
  provenance: 'Original generated terrain and lighting; no external models or images.',
  files: {
    wgsl: 'golden-hour-valley.wgsl',
    typescript: 'golden-hour-valley.ts',
    passes: ['passes/shadow.wgsl', 'passes/probe.wgsl', 'passes/ridges.wgsl', 'passes/atmosphere.wgsl'],
    page: ['page.tsx'],
    demo: ['demo/live.ts'],
    tests: ['golden-hour-valley.test.ts', 'gpu.test.ts'],
  },
} as const satisfies ExampleItemMeta;
