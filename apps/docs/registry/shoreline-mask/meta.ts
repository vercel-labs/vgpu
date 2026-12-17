import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'shoreline-mask', title: 'Shoreline mask', category: 'water', kind: 'primitive',
  description: 'Separate wet banks, water coverage and shallow foam coverage from signed water depth, without a simulation.',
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
      'foam = water · (1-smoothstep(0,surfDepth,d))',
    ],
    note: 'A single depth fade weights water coverage. The mask has no time input and does not alter elevation or normals.',
  },
  licence: 'MIT', provenance: 'Original composition of cubic ramps. No external code, tables or assets.',
  screening: { verdict: 'unsure', checked: '2026-12-17', copied: [], patents: [
    {searched:'Shoreline foam, depth masks and animated breakers in graphics', result:'US8947430B1 concerns particle surface reconstruction.'},
    {searched:'NVIDIA, rendering waves, shoreline foam, height field grid, US8878856B1', result:'US8878856B1 claim 23 describes adding waves shorter than the grid resolution. The mask computes colour coverage from signed depth and footprint. Eroded Island samples ocean and bed heights and modulates foam colour with noise and existing foam data.'},
  ] },
  frameMs: null, // Inline mask; no separate pass.
} as const satisfies PrimitiveItemMeta;
