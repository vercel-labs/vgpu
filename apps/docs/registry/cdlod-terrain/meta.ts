import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'cdlod-terrain',
  title: 'CDLOD terrain',
  kind: 'primitive',
  category: 'terrain',
  description:
    'Large terrain with full detail near the camera that blends smoothly into coarser detail in the distance.',
  uses: [],
  dependencies: [],
  files: {
    wgsl: 'cdlod.wgsl',
    typescript: 'cdlod.ts',
    tests: ['gpu.test.ts', 'probe.wgsl'],
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/terrain.wgsl'],
    page: ['page.tsx'],
  },
  sources: [
    {
      title: 'Continuous Distance-Dependent Level of Detail for Rendering Heightmaps (CDLOD)',
      authors: ['Filip Strugar'],
      year: 2010,
      url: 'https://aggrobird.com/files/cdlod_latest.pdf',
    },
  ],
  derivation: {
    equations: [
      'R = 8 × patch side',
      't = clamp((distance − 0.75R) / (0.25R), 0, 1)',
      'grid − t × (grid mod 2)',
    ],
    note: 'July 2010 revision, LOD distances, selection and morph implementation. Use a single conservative height interval and split all four siblings together instead of masking quadrants. The root never collapses.',
  },
  licence: 'MIT',
  provenance: 'Written from the paper; no sample source, tables or assets copied.',
  frameMs: 0.394, // Apple M5 Max, Metal, 2026-12-15; 1280×720 demo, median encode through settled.
} as const satisfies PrimitiveItemMeta;
