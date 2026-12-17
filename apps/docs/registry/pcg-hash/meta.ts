import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the PCG hash primitive. */
export const meta = {
  slug: 'pcg-hash',
  title: 'PCG hash',
  kind: 'primitive',
  category: 'utility',
  description:
    'Integer hashes for per-pixel and per-thread randomness that give the same bits on every GPU: one, two, three or four u32 in, as many out, every output bit depending on every input bit, and a float in [0, 1) from a hash. WGSL functions with no bindings, plus the same hashes in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'pcg-hash.wgsl',
    typescript: 'pcg-hash.ts',
    page: ['page.tsx', 'demo/cells-view.ts', 'demo/cells.wgsl'],
    tests: ['pcg-hash.test.ts', 'gpu.test.ts', 'reference.ts', 'probe.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Hash Functions for GPU Rendering',
      authors: ['Mark Jarzynski', 'Marc Olano'],
      year: 2020,
      venue: 'Journal of Computer Graphics Techniques 9(3)',
      url: 'https://jcgt.org/published/0009/03/02/',
      note: 'pcg3d and pcg4d are listed in section 6 of the paper; pcg and pcg2d in its supplementary document. pcg is the 1 -> 1 member of O\'Neill\'s PCG family (one LCG step and the RXS-M-XS output permutation).',
    },
    {
      term: 'pcgHash (the 1 -> 1 permutation)',
      title: 'PCG: A Family of Simple Fast Space-Efficient Statistically Good Algorithms for Random Number Generation',
      authors: ['Melissa E. O\'Neill'],
      year: 2014,
      venue: 'Harvey Mudd College, technical report HMC-CS-2014-0905',
      url: 'https://www.pcg-random.org/paper.html',
    },
  ],
  derivation: {
    equations: [
      'pcgHash(v): state = v * 747796405 + 2891336453; word = ((state >> ((state >> 28) + 4)) ^ state) * 277803737; hash = (word >> 22) ^ word',
      'pcgHash2d(v): v = v * 1664525 + 1013904223; twice { x += y * 1664525; y += x * 1664525; v ^= v >> 16 }',
      'pcgHash3d(v): v = v * 1664525 + 1013904223; x += y z; y += z x; z += x y; v ^= v >> 16; x += y z; y += z x; z += x y',
      'pcgHash4d(v): v = v * 1664525 + 1013904223; x += y w; y += z x; z += x y; w += y z; v ^= v >> 16; and the same four again',
      'pcgHashToUnit(h) = floor(h / 2^8) / 2^24, in [0, 1 - 2^-24]',
      'All arithmetic on u32, modulo 2^32.',
    ],
    note: 'The hashes are the paper\'s listings without change. pcgHashToUnit is this item\'s: the top 24 bits fit an f32 exactly, so the CPU twin and every GPU give the same float.',
  },
  licence: 'MIT',
  provenance:
    'Written for the registry on 2026-12-12 from the paper and its supplementary document: contract first, then a BigInt transcription of the listings (reference.ts), then the WGSL and the TypeScript twins, both compared with it bit for bit. The four hashes are the published functions unchanged; on 2026-12-17 they were matched to the code their authors publish under the MIT licence and its notices were added to both installed files.',
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [
      { searched: 'GPU hash functions for rendering, Jarzynski, Olano', result: 'none found' },
      {
        searched: 'hashing for stable sampling',
        result: 'US10417813B2 hashes object-space positions for stable sampling, a different use',
        url: 'https://patents.google.com/patent/US10417813B2/en',
      },
    ],
    copied: [
      {
        what: 'pcgHash: the RXS-M-XS output function and the default 32-bit multiplier and increment (pcg_output_rxs_m_xs_32_32, PCG_DEFAULT_MULTIPLIER_32, PCG_DEFAULT_INCREMENT_32)',
        licence: 'Apache-2.0 OR MIT, used under MIT',
        url: 'https://github.com/imneme/pcg-c/blob/83252d9c23df9c82ecb42210afed61a7b42402d7/include/pcg_variants.h',
        notice: 'Copyright 2014-2019 Melissa O\'Neill <oneill@pcg-random.org>, and the PCG Project contributors. (MIT text in the headers of pcg-hash.wgsl and pcg-hash.ts)',
      },
      {
        what: 'pcgHash2d, pcgHash3d and pcgHash4d: pcg2d, pcg3d and pcg4d',
        licence: 'MIT',
        url: 'https://github.com/markjarzynski/PCG3D/tree/1fb719e274fcb81a4bcbb10ba01d4f0021d1aaef',
        notice: 'Copyright 2020 Mark Jarzynski & Marc Olano (MIT text in the headers of pcg-hash.wgsl and pcg-hash.ts)',
      },
    ],
  },
  // Not measured: a few integer operations per call, below what a frame timer resolves.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
