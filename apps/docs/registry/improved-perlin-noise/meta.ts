import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the improved Perlin noise primitive. */
export const meta = {
  slug: 'improved-perlin-noise',
  title: 'Improved Perlin noise',
  kind: 'primitive',
  category: 'noise',
  uses: ['pcg-hash'],
  description:
    'Smooth gradient noise in 2D and 3D, its analytic gradient, and fractal sums of it, the same on every GPU: Perlin\'s 2002 noise with the quintic fade and the twelve cube-edge gradients, hashed with integers. WGSL functions with no bindings, plus the same functions in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'improved-perlin-noise.wgsl',
    typescript: 'improved-perlin-noise.ts',
    page: ['page.tsx', 'demo/panels-view.ts', 'demo/panels.wgsl'],
    tests: ['improved-perlin-noise.test.ts', 'gpu.test.ts', 'reference.ts', 'probe.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Improving Noise',
      authors: ['Ken Perlin'],
      year: 2002,
      venue: 'ACM Transactions on Graphics 21(3) (SIGGRAPH 2002)',
      url: 'https://mrl.cs.nyu.edu/~perlin/paper445.pdf',
      doi: 'https://doi.org/10.1145/566654.566636',
    },
    {
      term: 'Lattice hash (pcgHash in place of the permutation table)',
      title: 'Hash Functions for GPU Rendering',
      authors: ['Mark Jarzynski', 'Marc Olano'],
      year: 2020,
      venue: 'Journal of Computer Graphics Techniques 9(3)',
      url: 'https://jcgt.org/published/0009/03/02/',
    },
  ],
  derivation: {
    equations: [
      'cell = floor(p), f = p - cell; s(t) = 6t^5 - 15t^4 + 10t^3, s\'(t) = 30 t^2 (t - 1)^2',
      'hash(c) = pcgHash(pcgHash(pcgHash(c.x + pcgHash(seed)) + c.y) + c.z), g(c) = G[hash(c) mod 16]',
      'G = the 12 directions from a cube\'s centre to its edges, then (1,1,0), (-1,1,0), (0,-1,1), (0,-1,-1)',
      'n_ijk = g(cell + ijk) . (f - ijk); noise = trilinear blend of the eight n_ijk with weights s(f)',
      'grad = blend of the g with weights s(f) + s\'(f) * (partial derivatives of the blend polynomial in s)',
      'perlinNoise2(p) = perlinNoise3((p, 0))',
      'fbm = sum_o gain^o noise(p lacunarity^o, seed + o) / sum_o gain^o',
    ],
    note: 'The paper takes the gradient index from a permutation table P (P[P[P[i] + j] + k] mod 12, or mod 16 with its padding). This item keeps that nesting but replaces P by pcgHash, so no table is copied and the hash is the same integer computation on every GPU. The seed is hashed before it is added to x: added as it is, seed s would only translate seed 0 by s cells (the "translated" idiom of Jarzynski and Olano, section 5). Values therefore differ from the paper\'s Java reference implementation, which uses a particular permutation. Range: |noise| <= 1.0364, the largest value of the sum of the eight corner weights times the best gradient for each corner, found by a search over the cell (at about f = (0.50, 0.48, 0.64)); random points rarely come near it (2 million gave 0.9956).',
  },
  licence: 'MIT',
  provenance:
    'Written for the registry on 2026-12-12 from the paper: contract first, then a reference in doubles that follows the paper literally (reference.ts, gradient by central differences), then the WGSL and the TypeScript twin with the analytic gradient, both compared with it.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'not searched separately; the 1985 and 2002 noise is published (roadmap row)', result: 'none found' }],
    copied: [],
  },
  // Not measured: the page draws three full-screen panels of it, which is not the cost of one call.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
