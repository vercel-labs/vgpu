import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'bitonic-sort',
  title: 'Bitonic sort',
  kind: 'primitive',
  category: 'utility',
  description: 'Sort unsigned key/value pairs on the GPU with `createBitonicSort(gpu, { count })`. Bar heights show keys and colours show values, before sorting above and after sorting below.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'bitonic-sort.wgsl',
    passes: ['passes/step.wgsl'],
    typescript: 'bitonic-sort.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/bars.wgsl'],
    tests: ['gpu.test.ts'],
  },
  sources: [{
    title: 'Sorting networks and their applications',
    authors: ['K. E. Batcher'],
    year: 1968,
    venue: 'AFIPS Spring Joint Computer Conference, pp. 307–314',
    url: 'https://www.cs.kent.edu/~batcher/sort.pdf',
    note: 'Bitonic sorters, p. 309, equations (1) and (2); recursive split in Figure 6.',
  }],
  derivation: {
    equations: [
      'Order (key, value) lexicographically as unsigned integers. Each comparator emits min(a,b) on the left and max(a,b) on the right.',
      'Merge two ascending runs of length h by comparing i with 2h−1−i in each block, then split both halves recursively with strides h/2, …, 1.',
      'Skip comparisons with absent right wires, equivalent to padding with infinity. For p = ceil(log₂ count), use max(1, p(p+1)/2) dispatches including the initial copy.',
    ],
  },
  licence: 'MIT',
  provenance: 'Original WGSL and TypeScript derived from Batcher’s network. The GPU adaptation compares complete pairs; the CPU reference uses Array.sort.',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-17',
    patents: [{
      searched: 'GPU radix sort (registry roadmap screening)',
      result: 'US7624107B1, active until 2028-07-03. This 1968 comparison network uses no radix counting, prefix scan or scatter.',
      url: 'https://patents.google.com/patent/US7624107B1/en',
    }, {
      searched: 'USPTO Patent Public Search, 2026-12-17: bitonic sorting, by claim wording',
      result: 'US12541366B2 (Imagination Technologies, filed 2023-12-09) describes sorting pairs of elements with CPU vector instructions and a comparison mask. This item runs the 1968 comparison network as a compute pass on the graphics processor; the network predates that filing by 55 years. Not read by a person with legal training.',
      url: 'https://patents.google.com/patent/US12541366B2/en',
    }],
    copied: [],
  },
  frameMs: null,
  // Apple M5 Max, Node 22, 2026-12-15. Median of 31 calls after 5 warmups,
  // synchronous sort.encode only (136 dispatches), not GPU execution time.
  otherCostsMs: { cpuEncode65536Pairs: 2.53 },
} as const satisfies PrimitiveItemMeta;
