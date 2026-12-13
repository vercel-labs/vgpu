import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'parallel-split-shadow-maps',
  title: 'Parallel-split shadow maps',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Fit directional shadow maps to camera depth intervals. Each colour shows a different interval; narrow gradients are the blends.',
  dependencies: [],
  files: {
    wgsl: 'parallel-split-shadow-maps.wgsl',
    typescript: 'parallel-split-shadow-maps.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/screen.wgsl'],
    tests: ['parallel-split-shadow-maps.test.ts', 'gpu.test.ts', 'probe.wgsl', 'coord.wgsl'],
  },
  sources: [
    {
      title: 'Parallel-Split Shadow Maps for Large-scale Virtual Environments',
      authors: ['Fan Zhang', 'Hanqiu Sun', 'Leilei Xu', 'Lee Kit Lun'],
      year: 2006,
      doi: '10.1145/1128923.1128975',
    },
    {
      title: 'Parallel-Split Shadow Maps on Programmable GPUs, chapter 10',
      authors: ['Fan Zhang', 'Hanqiu Sun', 'Oskari Nyman'],
      year: 2007,
      url: 'https://developer.nvidia.com/gpugems/gpugems3/part-ii-light-and-shadows/chapter-10-parallel-split-shadow-maps-programmable-gpus',
    },
  ],
  derivation: {
    equations: [
      'C(i) = (near (far/near)^t + near + (far-near)t)/2, t=i/count.',
      'For each slice include the prior blend band. At its midpoint fit radius R to a far corner, use texel pitch 2R/(resolution-1), snap light-plane coordinates to that pitch.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original practical splits from equations 6 and 7 with zero bias. Sphere fit, snapping and last-tenth blend are local choices.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Zhang practical splits',
        result: 'None found for the paper. Excludes the variants in US11562531B1 and US11270494.',
      },
    ],
    copied: [],
  },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
