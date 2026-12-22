import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'cellular-noise', title: 'Cellular noise', kind: 'primitive', category: 'noise',
  description:
    'Cellular (Worley) noise in 2D or 3D for stone, scales and cell patterns, with a stable ID per cell and optional tiling.',
  dependencies: [], uses: ['pcg-hash'],
  files: {
    wgsl: 'cellular-noise.wgsl', typescript: 'cellular-noise.ts',
    page: ['page.tsx', 'demo/cells-view.ts', 'demo/cells.wgsl'], tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{ title: 'A Cellular Texture Basis Function', authors: ['Steven Worley'], year: 1996,
    url: 'https://dl.acm.org/doi/pdf/10.1145/237170.237267' }],
  derivation: {
    equations: ['point(c) = c + floor(PCG(c mod period) / 65536) / 65536', 'Fn = nth smallest length(p - point(c))'],
    note: 'One point per unit cell instead of Poisson counts. Periods wrap keys, not positions.',
  },
  licence: 'MIT', provenance: 'Original implementation of the distance ranking with registry PCG jitter.',
  screening: { verdict: 'clear', checked: '2026-12-13', patents: [], copied: [] },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
