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
      'wet = smoothstep(-wetHeight,0,d)',
      'x = (d + time·speed)/spacing + offset; a = smoothstep(0,1,footprint/spacing)',
      'foam = water · (1-smoothstep(0,surfDepth,d)) · mix(cos⁴(πx),3/8,a)',
    ],
    note: 'Original scalar construction. The mean of a fourth-power cosine is 3/8. The fade to that mean is approximate, not a box integral.',
  },
  licence: 'MIT', provenance: 'Original independent composition of cubic ramps and a periodic wave. No external code, tables or assets.',
  screening: { verdict: 'clear', checked: '2026-12-13', copied: [], patents: [
    {searched:'Shoreline foam, depth masks and animated breakers in graphics', result:'No matching claim found in the search. US8947430B1 concerns particle surface reconstruction, not scalar masks.'},
  ] },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
