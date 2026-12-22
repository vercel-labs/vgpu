import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'octahedral-encoding', title: 'Octahedral encoding', kind: 'primitive', category: 'utility',
  description:
    'Pack a direction into two numbers, for compact normals and sphere maps stored as a square texture.',
  dependencies: [],
  files: {
    wgsl: 'octahedral-encoding.wgsl', typescript: 'octahedral-encoding.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/picture.wgsl'],
    tests: ['oct.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{
    title: 'A Survey of Efficient Representations for Independent Unit Vectors',
    authors: ['Cigolle', 'Donow', 'Evangelakos', 'Mara', 'McGuire', 'Meyer'],
    year: 2014, url: 'https://jcgt.org/published/0003/02/01/paper.pdf',
  }],
  derivation: { equations: [
    'p = n.xy / sum(abs(n)); below the equator fold to signNotZero(p) (1 - abs(p.yx)).',
    'z = 1 - |x| - |y|; fold xy when z < 0 and normalise. Minimise chord error over four grid corners.',
    'For taps beyond a square edge, rotate about its midpoint by pi, x first, then y.',
  ] },
  screening: {
    verdict: 'clear', checked: '2026-12-12', copied: [],
    patents: [{ searched: 'Plain octahedral mapping', result: 'None found. Excludes wrapped compression and predictive coding; EP1527418A1 past twenty years.' }],
  },
  licence: 'MIT', provenance: 'Original implementation from the survey equations. No code or data copied.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
