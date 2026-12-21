import type { PrimitiveItemMeta } from '../../lib/item-meta';
/** Registry record of the Owen-scrambled Sobol primitive. */
export const meta = {
  slug: 'owen-scrambled-sobol',
  title: 'Owen-scrambled Sobol',
  kind: 'primitive',
  category: 'utility',
  uses: ['pcg-hash'],
  description:
    'Sobol points for progressive sampling. Each dimension has a fixed order across pixels; a binary Owen tree scrambles coordinate values. WGSL and TypeScript produce the same bits.',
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
      note: 'Background on scrambling Sobol samples. The registry walks a binary prefix tree directly, without the permutation or sample code in the paper.',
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
      'At node n (root 1), output input bit b XOR the high bit of pcgHash(key XOR n); descend to 2n + b.',
      'sobol(i, 0) = reverseBits(i); sobol(i, d) = XOR of V_d[j] over the set bits j of i (natural order)',
      'V_d[j] = m_j 2^(32 - j) for j <= s; V_d[j] = V_d[j - s] ^ (V_d[j - s] >> s) ^ XOR_k a_k V_d[j - k] after (Joe and Kuo)',
      'hashCombine(s, v) = pcgHash(s ^ pcgHash(v))',
      'float = top 24 bits / 2^24',
      'For dimension d, use key = hashCombine(seed, d). Group g = floor(d / 4) uses axes d mod 4. For g > 0, XOR earlier columns k < j into column j where bit k of pcgHash(pcgHash(8091 * g) XOR j) is set.',
    ],
    note: 'The unit triangular change of basis preserves each group’s power-of-two point sets. Its inputs are the group and column, never the pixel. The odd stride was selected by comparing binary projection ranks for camera and first-bounce dimensions.',
  },
  licence: 'MIT; the direction numbers are BSD-style, Copyright (c) 2008 Frances Y. Kuo and Stephen Joe, with their notice in owen-scrambled-sobol.wgsl and owen-scrambled-sobol.ts',
  provenance:
    'Rewritten 2026-12-17. The earlier sampler followed Burley listings 1–3. The WGSL, TypeScript and independent BigInt reference now implement direct prefix swaps and a fixed dimension basis. Only the Joe–Kuo direction data is retained from external sources.',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'NVIDIA, low discrepancy, scrambling an index, progressive light transport; US10074212B2',
        result: 'US10074212B2 claims 1, 13 and 19 describe per-region index scrambling. Here the sample counter and dimension basis are shared across pixels. Only coordinate values use pixel keys.',
      },
    ],
    copied: [
      {
        what: 'Sobol direction numbers, rows d = 2, 3, 4 of new-joe-kuo-6.21201 (expanded to 32 bits)',
        licence: 'BSD-style',
        url: 'https://web.maths.unsw.edu.au/~fkuo/sobol/licence',
        notice: 'Copyright (c) 2008, Frances Y. Kuo and Stephen Joe. All rights reserved. (full licence text in the header of owen-scrambled-sobol.wgsl and owen-scrambled-sobol.ts)',
      },
    ],
  },
  // One hash per binary tree level, plus direction selection and key derivation.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
