import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'distance-field-garden',
  title: 'Distance-field garden',
  kind: 'example',
  category: 'raytracing',
  description:
    'Scrub through four seasons in a tray garden. A signed distance field grows the tree crowns, grass and lily pads and casts their shadows and reflections.',
  dependencies: ['vgpu'],
  uses: [
    'sdf-operators',
    'sphere-tracing',
    'sdf-soft-shadows',
    'sky-view-lut',
    'filmic-tone-curves',
    'oklab-color',
    'simplex-noise',
  ],
  files: {
    wgsl: 'garden.wgsl',
    typescript: 'garden.ts',
    passes: ['passes/garden.wgsl'],
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['garden.test.ts', 'gpu.test.ts'],
  },
  licence: 'MIT',
  provenance: 'Original procedural field and materials. No models, textures or external assets.',
  frameMs: null as number | null,
} as const satisfies ExampleItemMeta;
