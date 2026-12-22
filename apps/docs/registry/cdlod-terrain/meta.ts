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
  screening: {
    checked: '2026-12-15',
    verdict: 'unsure',
    copied: [],
    patents: [
      {
        searched:
          'Google Patents and Justia: paper title, CDLOD, Filip Strugar, Intel, NVIDIA, quadtree heightmap morphing',
        result: 'No matching CDLOD claim found.',
        url: 'https://patents.justia.com/inventor/filip-strugar',
      },
      {
        searched: 'Terrain rendering, distance, nested grids',
        result: 'Microsoft US7436405B2 (2004-05-14), expired 2024-09-27; cached clipmaps.',
        url: 'https://patents.google.com/patent/US7436405B2/en',
      },
      {
        searched: 'Continuous LOD model rendering',
        result:
          'Take-Two US11978162B2 (2020-12-18), active to 2042-11-03; no precision masking or vertex deduplication here.',
        url: 'https://patents.google.com/patent/US11978162B2/en',
      },
      {
        searched: 'Quadtree terrain LOD',
        result: 'Beijing Three High CN106485776A (2016-11-23), ceased.',
        url: 'https://patents.google.com/patent/CN106485776A/en',
      },
      {
        searched: 'Continuous terrain texture LOD',
        result: 'D&S US7626591B2 (2006-01-24), expired for fees; texture clipmaps, not vertex morphing.',
        url: 'https://patents.google.com/patent/US7626591B2/en',
      },
      {
        searched: 'Heightmap terrain vertex displacement',
        result:
          'Cesium US11232630B2 (2020-04-15), active to 2041-04-14; no local terrain updates or overlay textures here.',
        url: 'https://patents.google.com/patent/US11232630B2/en',
      },
    ],
  },
  frameMs: 0.394, // Apple M5 Max, Metal, 2026-12-15; 1280×720 demo, median encode through settled.
} as const satisfies PrimitiveItemMeta;
