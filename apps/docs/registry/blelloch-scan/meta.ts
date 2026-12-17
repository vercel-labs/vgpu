import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the Blelloch scan primitive. */
export const meta = {
  slug: 'blelloch-scan',
  title: 'Blelloch scan',
  kind: 'primitive',
  category: 'utility',
  description:
    'Prefix sums of u32 values in storage buffers, exclusive or inclusive, with their total: the building block of stream compaction, counting sorts and spatial grids. A factory, `createBlellochScan(gpu, { maxCount })`, whose `encode(frame, input, output, count)` adds the work-efficient multi-pass scan where the caller wants it; the block sweeps are WGSL functions to edit, and a CPU twin checks results.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'blelloch-scan.wgsl',
    passes: ['passes/scan-blocks.wgsl', 'passes/add-offsets.wgsl'],
    typescript: 'blelloch-scan.ts',
    // The page (`/preview/primitives/blelloch-scan`) and the card draw the same view.
    page: ['page.tsx', 'demo/compaction-view.ts', 'demo/picture.ts', 'demo/grid.wgsl', 'demo/flags.wgsl', 'demo/scatter.wgsl', 'demo/panels.wgsl'],
    tests: ['blelloch-scan.test.ts', 'gpu.test.ts'],
  },
  sources: [
    {
      title: 'Prefix Sums and Their Applications',
      authors: ['Guy E. Blelloch'],
      year: 1990,
      venue: 'Technical report CMU-CS-90-190, Carnegie Mellon University (also in Synthesis of Parallel Algorithms, 1993)',
      url: 'https://www.cs.cmu.edu/~guyb/papers/Ble93.pdf',
      note: 'The up-sweep and down-sweep over a balanced tree (section 1.4) scan each block of 256 values (a workgroup of 128, the smallest limit a device may grant); blocks are combined by scanning their totals and adding them back, level by level.',
    },
  ],
  derivation: {
    equations: [
      'exclusive: out[i] = in[0] + ... + in[i - 1], inclusive: out[i] = in[0] + ... + in[i], modulo 2^32',
      'up-sweep, step = 1 .. 128: a[k + 2 step - 1] += a[k + step - 1], k = 2 step j',
      'total = a[255], a[255] = 0',
      'down-sweep, step = 128 .. 1: t = a[k + step - 1]; a[k + step - 1] = a[k + 2 step - 1]; a[k + 2 step - 1] += t',
      'level k + 1 scans the block totals of level k; then level k adds scanned_{k+1}[block] to each block',
    ],
    note: 'Multi-pass only, by design: the single-pass scan with decoupled look-back is patented (US9928033B2, active until 2034; registry/ROADMAP.md). No bank-conflict padding in workgroup memory: simpler to edit, somewhat slower on some GPUs.',
  },
  licence: 'MIT',
  provenance:
    'Written by a repository agent for wave 1 of registry/ROADMAP.md on 2026-12-12: contract first, the CPU reference from the paper, then the WGSL and the factory, compared exactly on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'single-pass GPU prefix scans',
        result: 'US9928033B2 (Nvidia, single-pass parallel prefix scan with dynamic look back), active, expires 2034-12-05; covers decoupled look-back, which this item does not use. The multi-pass work-efficient scan of 1990 is outside it.',
        url: 'https://patents.google.com/patent/US9928033B2/en',
      },
      {
        searched: 'USPTO Patent Public Search, 2026-12-17: prefix sums and parallel scans on graphics processors, by claim wording',
        result: 'US8417735B1 (Nvidia, filed 2007-12-12), US7877573B1 and US7725518B1 (Nvidia, filed 2007-08-08) describe parallel prefix sums on graphics processors. This item implements the reduce, scan and add passes of the 1990 report, which predates those filings by 17 years. Not read by a person with legal training.',
        url: 'https://patents.google.com/patent/US8417735B1/en',
      },
    ],
    copied: [],
  },
  // Not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
