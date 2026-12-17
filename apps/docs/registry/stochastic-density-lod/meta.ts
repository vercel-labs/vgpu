import type { PrimitiveItemMeta } from '../../lib/item-meta';

const patent = 'https://patents.google.com/patent/US7158135B2/en';

export const meta = {
  slug: 'stochastic-density-lod',
  title: 'Stochastic density LOD',
  kind: 'primitive',
  category: 'terrain',
  description:
    'Thin a field with distance. Each instance fades over its own stable interval before dropping out of the draw.',
  dependencies: [],
  uses: ['pcg-hash'],
  files: {
    wgsl: 'stochastic-density-lod.wgsl',
    typescript: 'stochastic-density-lod.ts',
    page: [
      'page.tsx',
      'demo/picture.ts',
      'demo/field.ts',
      'demo/field.wgsl',
      'demo/landscape.wgsl',
      'demo/valley.wgsl',
    ],
    tests: ['density.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Efficient scenery object rendering (US7158135B2)',
      authors: ['Victor Santodomingo', 'Jason L. Waskey', 'Jason M. Dent'],
      year: 2007,
      url: patent,
    },
  ],
  derivation: {
    equations: [
      'h = pcgHashToUnit(pcgHash(id)). For near < d < far, return 1 − smoothstep(0, 1, 8(d − near)/(far − near) − 7h).',
      'Return 1 through near, then 0 at or beyond far. For h = 0.5 the midpoint weight is 0.5.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original WGSL and TypeScript. The patent describes randomized thresholds and opacity; the per-id PCG mapping and one-eighth cubic fade are our own. No source code or data copied.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'US7158135B2 grant status and legal events',
        result:
          'Google Patents lists Expired - Fee Related. LAPS and FP record nonpayment effective 2015-01-02; the adjusted term also ended 2022-07-23.',
        url: patent,
      },
    ],
    copied: [],
  },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
