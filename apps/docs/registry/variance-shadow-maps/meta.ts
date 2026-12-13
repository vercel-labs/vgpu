import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'variance-shadow-maps',
  title: 'Variance shadow maps',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Filter two powers of opaque depth to soften shadow edges. The bright fringe along overlapping blockers is light bleeding.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'variance-shadow-maps.wgsl',
    typescript: 'variance-shadow-maps.ts',
    passes: ['passes/blur.wgsl', 'passes/reduce.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/casters.wgsl', 'demo/screen.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl', 'fixture.wgsl', 'lookup.wgsl'],
  },
  sources: [
    {
      title: 'Variance Shadow Maps',
      authors: ['William Donnelly', 'Andrew Lauritzen'],
      year: 2006,
      url: 'https://pierremezieres.github.io/site-co-master/references/vsm_paper.pdf',
    },
    {
      title: 'Summed-Area Variance Shadow Maps, chapter 8',
      authors: ['Andrew Lauritzen'],
      year: 2007,
      url: 'https://developer.nvidia.com/gpugems/gpugems3/part-ii-light-and-shadows/chapter-8-summed-area-variance-shadow-maps',
    },
  ],
  derivation: {
    equations: [
      'Filter (z,z²) by [1,4,6,4,1]/16 along each axis.',
      'v=max(floor,m2-m1²); p=1 for t<=m1 and v/(v+(t-m1)²) otherwise.',
      'Lauritzen (2007), bleed reduction: clamp((p-b)/(1-b),0,1).',
    ],
  },
  licence: 'MIT',
  provenance: 'Original implementation of the opaque depth bound, equations 4 and 5.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Donnelly and Lauritzen opaque moments',
        result: 'None found for opaque shadows; excludes the combination in US9761001B2.',
      },
    ],
    copied: [],
  },
  // M5 Max 2026-12-13; median to settled, 512 square, 30 samples after five warmups.
  frameMs: 0.546,
} as const satisfies PrimitiveItemMeta;
