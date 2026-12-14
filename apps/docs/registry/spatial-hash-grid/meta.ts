import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'spatial-hash-grid', title: 'Spatial hash grid', kind: 'primitive', category: 'utility',
  description: 'A bounded uniform grid built by counting sort. The lens shows the query point in white and neighbours within range in gold.',
  dependencies: ['vgpu'], uses: ['blelloch-scan'],
  files: {
    wgsl: 'spatial-hash-grid.wgsl', typescript: 'spatial-hash-grid.ts',
    passes: ['passes/clear.wgsl','passes/count.wgsl','passes/scatter.wgsl'],
    page: ['page.tsx','demo/picture.ts','demo/grid-view.ts','demo/cells.wgsl'],
    tests: ['gpu.test.ts','tests/probe.wgsl','reference.ts'],
  },
  sources: [{ title: 'Optimized Spatial Hashing for Collision Detection of Deformable Objects', authors: ['M. Teschner','B. Heidelberger','M. Müller','D. Pomeranets','M. Gross'], year: 2003, url: 'https://matthias-research.github.io/pages/publications/tetraederCollision.pdf' }],
  derivation: { equations: ['c = clamp(floor(p/h), 0, d−1), key = x + dx(y + dy z)', 'slot = exclusivePrefix(counts)[key] + atomic rank within cell'] },
  licence: 'MIT', provenance: 'Original bounded grid from the cell discretisation, with a dense linear key instead of a compressed hash.',
  screening: { verdict:'clear', checked:'2026-12-12', patents:[{searched:'Teschner spatial hashing',result:'None found; global atomic counters and multi-pass prefix sums only.'}], copied:[] },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
