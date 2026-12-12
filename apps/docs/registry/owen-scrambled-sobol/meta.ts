import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the Owen-scrambled Sobol primitive. */
export const meta = {
  slug: 'owen-scrambled-sobol',
  title: 'Owen-scrambled Sobol',
  kind: 'primitive',
  category: 'utility',
  uses: ['pcg-hash'],
  description:
    'Low-discrepancy sample points that fill a square or hypercube evenly at every count and converge faster than random numbers in path tracing, prefiltering and ambient occlusion: the Sobol sequence, shuffled and Owen-scrambled by hashes so each seed is an independent randomization, the same bits on every GPU. WGSL functions with no bindings, plus the same functions in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'owen-scrambled-sobol.wgsl',
    typescript: 'owen-scrambled-sobol.ts',
    page: ['page.tsx', 'demo/dots-view.ts', 'demo/dots.wgsl', 'demo/points.wgsl'],
    tests: ['owen-scrambled-sobol.test.ts', 'gpu.test.ts', 'reference.ts', 'probe.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Practical Hash-based Owen Scrambling',
      authors: ['Brent Burley'],
      year: 2020,
      venue: 'Journal of Computer Graphics Techniques 9(4)',
      url: 'https://jcgt.org/published/0009/04/01/',
      note: 'Listings 1 to 3 (the Laine-Karras permutation, nested uniform scrambling, shuffled scrambled Sobol sampling); Table 1 is used as a test vector. The paper leaves hash_combine open.',
    },
    {
      term: 'Direction numbers of dimensions 1 to 3',
      title: 'Constructing Sobol sequences with better two-dimensional projections',
      authors: ['Stephen Joe', 'Frances Y. Kuo'],
      year: 2008,
      venue: 'SIAM Journal on Scientific Computing 30(5); file new-joe-kuo-6.21201',
      url: 'https://web.maths.unsw.edu.au/~fkuo/sobol/',
      note: 'Rows d = 2, 3, 4 of new-joe-kuo-6.21201, expanded to 32 bits; the first ten 3D points on the authors\' page are used as a test vector.',
    },
  ],
  derivation: {
    equations: [
      'laineKarras(x, s): x += s; x ^= x * 0x6c50b47c; x ^= x * 0xb82f1e52; x ^= x * 0xc7afe638; x ^= x * 0x8d22f6e6',
      'scramble(x, s) = reverseBits(laineKarras(reverseBits(x), s))',
      'sobol(i, 0) = reverseBits(i); sobol(i, d) = XOR of V_d[j] over the set bits j of i (natural order)',
      'V_d[j] = m_j 2^(32 - j) for j <= s; V_d[j] = V_d[j - s] ^ (V_d[j - s] >> s) ^ XOR_k a_k V_d[j - k] after (Joe and Kuo)',
      'hashCombine(s, v) = pcgHash(s ^ pcgHash(v))',
      'sample(i, d, s): g = d / 4; s\' = s if g = 0 else hashCombine(s, 0x80000000 | g); scramble(sobol(scramble(i, s\'), d mod 4), hashCombine(s\', d mod 4))',
      'float = top 24 bits / 2^24',
    ],
    note: 'hash_combine, which the paper leaves to the implementation, is this item\'s (pcg-hash). Dimensions beyond four take a new seed per group of four, as the paper\'s section 4 advises, so each group of four keeps its stratification and is decorrelated from the others.',
  },
  licence: 'MIT; the direction numbers are BSD-style, Copyright (c) 2008 Frances Y. Kuo and Stephen Joe, with their notice in owen-scrambled-sobol.wgsl and owen-scrambled-sobol.ts',
  provenance:
    'Written for the registry on 2026-12-12 from the paper and Joe and Kuo\'s notes: contract first, then a BigInt reference of the listings and the direction-number recurrence (reference.ts), checked against Table 1 and the authors\' first ten points, then the WGSL and the TypeScript twins, both compared with it bit for bit.',
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [{ searched: 'Burley, Disney, hash-based Owen scrambling', result: 'none found' }],
    copied: [
      {
        what: 'Sobol direction numbers, rows d = 2, 3, 4 of new-joe-kuo-6.21201 (expanded to 32 bits)',
        licence: 'BSD-style',
        url: 'https://web.maths.unsw.edu.au/~fkuo/sobol/licence',
        notice: 'Copyright (c) 2008, Frances Y. Kuo and Stephen Joe. All rights reserved. (full licence text in the header of owen-scrambled-sobol.wgsl and owen-scrambled-sobol.ts)',
      },
    ],
  },
  // Not measured: a few dozen integer operations per dimension; the page draws up to 1024 dots per pixel loop.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
