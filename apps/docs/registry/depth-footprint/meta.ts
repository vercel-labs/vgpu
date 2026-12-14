import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'depth-footprint',
  title: 'Depth footprint',
  category: 'utility',
  kind: 'primitive',
  description: 'Filter four depth tests together. Compare before filtering and return coverage and the weighted sum of passing depths.',
  dependencies: [],
  files: {
    wgsl: 'depth-footprint.wgsl',
    typescript: 'depth-footprint.ts',
    demo: ['demo/picture.ts', 'demo/layers.wgsl', 'demo/compare.wgsl'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts', 'probe.wgsl', 'centre.wgsl'],
  },
  sources: [],
  derivation: {
    equations: [
      'At phase (x,y) from the upper left centre, use bilinear weights in gather order: ((1-x)y, xy, x(1-y), (1-x)(1-y)).',
      'For each depth d use m = [d < reference], or smoothstep(0, feather, reference-d) for a positive feather.',
      'Return (sum(w m), sum(w m d)). At the centre, (1,3,4,2) tested against 3 gives (0.5,0.75): mean 1.5.',
    ],
    note: 'Original combination of a threshold mask with two additive bilinear moments. Compare before interpolation.',
  },
  screening: {
    verdict: 'clear', checked: '2026-12-13', copied: [],
    patents: [{
      searched: 'Bilinear depth comparisons, conditional first moment of a scalar texture gather',
      result: 'No match found for this arithmetic. No precision lookup, adaptive bias, history or variance estimation.',
    }],
  },
  licence: 'MIT',
  provenance: 'Original code and diagram. The sample weights depend only on position inside a texel cell and the supplied depth threshold.',
  frameMs: 0.565, // M5 Max, 2026-12-14, full 720p comparison demo, median encode to completion, 20 warmup + 120 samples.
} as const satisfies PrimitiveItemMeta;
