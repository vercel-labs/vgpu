import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'surface-nets',
  title: 'Surface nets',
  kind: 'primitive',
  category: 'geometry',
  // mesh.wgsl fetches positions, indices and the index count in vs_main.
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 3 } },
  description:
    'Build an indexed mesh from a binary mask. Compare cell centres (left) with the same mesh after constrained smoothing (right).',
  uses: ['blelloch-scan'],
  dependencies: ['vgpu'],
  files: {
    wgsl: 'surface-nets.wgsl',
    typescript: 'surface-nets.ts',
    passes: ['passes/classify.wgsl', 'passes/vertices.wgsl', 'passes/relax.wgsl', 'passes/faces.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/mesh.wgsl'],
    tests: ['gpu.test.ts'],
  },
  sources: [
    {
      title: 'Constrained Elastic Surface Nets: Generating Smooth Surfaces from Binary Segmented Data',
      authors: ['Sarah F. F. Gibson'],
      year: 1998,
      venue: 'MICCAI (MERL TR99-24 reprint)',
      url: 'https://merl.com/publications/docs/TR99-24.pdf',
      note: '§3.1, Fig. 4: one node per mixed binary cube, linked along the six grid directions, relaxed within its original cube.',
    },
  ],
  derivation: {
    equations: [
      'p(c) = c + (0.5,0.5,0.5) for each mixed cell with minimum corner c',
      'E = sum over links (i,j) of |p_i - p_j|²; p_i ← clamp(mean of linked positions, c_i, c_i + 1)',
      'Each interior edge with unequal endpoint labels contributes two outward triangles joining its four cells.',
    ],
    note: 'Even then odd cell parity gives a parallel ordering of sequential relaxation. Isolated vertices stay centred. We triangulate each crossing once with a fixed diagonal rather than searching candidate triangles per node. Ambiguous cells can pinch. Four compute passes, two scans plus 3 + 2 × iterations dispatches.',
  },
  provenance:
    'Independent TypeScript and WGSL implementation from Gibson §3.1; no scalar interpolation, copied code or lookup tables.',
  licence: 'MIT',
  screening: {
    verdict: 'clear',
    checked: '2026-12-15',
    copied: [],
    patents: [
      {
        searched: 'Gibson / MERL surface net smoothing from binary sampled data, US6084593A',
        result:
          'US6084593A: Expired - Lifetime per Google Patents; filed 1998-05-14, anticipated expiration 2018-05-14.',
        url: 'https://patents.google.com/patent/US6084593A/en',
      },
    ],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
