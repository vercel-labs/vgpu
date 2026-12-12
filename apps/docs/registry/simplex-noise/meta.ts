import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the simplex noise primitive. */
export const meta = {
  slug: 'simplex-noise',
  title: 'Simplex noise',
  kind: 'primitive',
  category: 'noise',
  uses: ['pcg-hash'],
  description:
    'Smooth noise in 2D, 3D and 4D from Perlin\'s simplex design (patent expired in 2022), with the analytic gradient in 3D: n + 1 corners per sample instead of 2^n, no axis-aligned look, continuous, the same on every GPU. WGSL functions with no bindings, plus the same functions in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'simplex-noise.wgsl',
    typescript: 'simplex-noise.ts',
    page: ['page.tsx', 'demo/panels-view.ts', 'demo/panels.wgsl'],
    tests: ['simplex-noise.test.ts', 'gpu.test.ts', 'reference.ts', 'probe.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Standard for perlin noise (US6867776B2)',
      authors: ['Kenneth Perlin'],
      year: 2005,
      venue: 'United States patent, filed 2002-01-08 (priority 2001-01-10), expired 2022-01-08',
      url: 'https://patents.google.com/patent/US6867776B2/en',
      note: 'Skewing onto a simplex lattice, the simplex found by sorting the offsets, and a spherical kernel 8 (0.6 - |d|^2)^4 times a gradient at each corner; the patent says radius and amplitude must be tuned per dimension.',
    },
    {
      term: 'Lattice hash',
      title: 'Hash Functions for GPU Rendering',
      authors: ['Mark Jarzynski', 'Marc Olano'],
      year: 2020,
      venue: 'Journal of Computer Graphics Techniques 9(3)',
      url: 'https://jcgt.org/published/0009/03/02/',
    },
  ],
  derivation: {
    equations: [
      'F_n = (sqrt(n + 1) - 1) / n, G_n = (1 - 1 / sqrt(n + 1)) / n',
      'cell = floor(p + F_n sum(p)); d0 = p - cell + G_n sum(cell)',
      'corner k (0..n) = cell + (1 on the k axes with the largest d0, ties to the lower axis); d_k = d0 - step_k + k G_n',
      'noise = A_n sum_k max(0.5 - |d_k|^2, 0)^4 (g_k . d_k), A_2 = 99, A_3 = 76, A_4 = 62',
      'gradient = A_3 sum_k (t_k^4 g_k - 8 t_k^3 (g_k . d_k) d_k), t_k = max(0.5 - |d_k|^2, 0)',
      'hash = pcgHash(... pcgHash(pcgHash(c_0 + pcgHash(seed)) + c_1) ... + c_{n-1}); g: 8 unit vectors off the axes (2D), Perlin\'s 16 cube-edge vectors (3D), the 32 hypercube edge midpoints (4D)',
    ],
    note: 'Radius r^2 = 0.5 instead of the patent\'s 0.6: at 0.5 a corner\'s kernel is zero on every simplex that does not contain it, so the noise is continuous; at 0.6 it is not. The amplitudes are just under 1 / (the largest raw sum measured over 400 000 points): measured maxima of the scaled noise 0.990, 0.988 and 0.982. The gradient sets and the hash are this item\'s choices, not the patent\'s bit-pattern gradients; the seed is hashed before it is added to the first coordinate, since added as it is it would only translate the field of seed 0 along the lattice.',
  },
  licence: 'MIT',
  provenance:
    'Written for the registry on 2026-12-12 from the patent\'s description: contract first, then one reference for every dimension in doubles (reference.ts, gradient by central differences), then the unrolled WGSL and the TypeScript twin, both compared with it.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      { searched: 'Perlin simplex noise', result: 'US6867776B2 (Perlin, later Nokia then WSOU), expired 2022-01-08', url: 'https://patents.google.com/patent/US6867776B2/en' },
    ],
    copied: [],
  },
  // Not measured: the page draws three full-screen panels of it, which is not the cost of one call.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
