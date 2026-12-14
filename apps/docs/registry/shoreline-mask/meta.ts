import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'shoreline-mask', title: 'Shoreline mask', category: 'water', kind: 'primitive',
  description: 'Separate wet banks, water coverage and moving breaker bands from signed water depth, without a simulation.',
  dependencies: [], uses: [],
  files: {
    wgsl: 'shoreline.wgsl', typescript: 'shoreline.ts',
    page: ['page.tsx','demo/shore-view.ts','demo/shore.wgsl'], tests: ['gpu.test.ts','probe.wgsl'],
  },
  sources: [],
  derivation: {
    equations: [
      'd = water elevation - bed elevation; water = smoothstep(-0.5,0.5,d/footprint), or step(0,d) at zero width',
      'wet = smoothstep(-wetHeight-footprint/2,footprint/2,d)',
      'x = (d + time·speed)/spacing + offset; A(k) = 1-smoothstep(0,1,2k footprint/spacing)',
      'foam = water · (1-smoothstep(0,surfDepth,d)) · (3/8 + A(1)cos(2πx)/2 + A(2)cos(4πx)/8)',
    ],
    note: 'Original scalar construction. The mean of a fourth-power cosine is 3/8. Each harmonic fades to zero by its own Nyquist limit. This is not a box integral.',
  },
  licence: 'MIT', provenance: 'Original independent composition of cubic ramps and a periodic wave. No external code, tables or assets.',
  screening: { verdict: 'clear', checked: '2026-12-13', copied: [], patents: [
    {searched:'Shoreline foam, depth masks and animated breakers in graphics', result:'No matching claim found in the search. US8947430B1 concerns particle surface reconstruction, not scalar masks.'},
  ] },
  frameMs: null, // No pass: the PR measures batched evaluations and stores, not a full frame.
} as const satisfies PrimitiveItemMeta;
