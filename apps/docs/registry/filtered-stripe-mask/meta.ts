import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'filtered-stripe-mask', title: 'Filtered stripe mask', kind: 'primitive', category: 'utility',
  description:
    'Repeating lines that fade to their average colour instead of flickering when they get too small to see.',
  dependencies: [],
  files: {
    wgsl: 'filtered-stripe-mask.wgsl', typescript: 'filtered-stripe-mask.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/study.wgsl'], tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [],
  derivation: {
    equations: ['I = [phase − w/2, phase + w/2]', 'coverage = sum over integer k of length(I ∩ [k,k+duty)) / w'],
    note: 'Original interval decomposition: remove whole periods and intersect the wrapped remainder. For subperiod widths use distances from the centre to avoid cancellation. The display filter fades the result to duty by half a cycle per pixel.',
  },
  licence: 'MIT', provenance: 'Original scalar arithmetic from interval overlap; no external code, tables or assets.',
  screening: { verdict: 'clear', checked: '2026-12-13', copied: [], patents: [
    { searched: 'Analytic box average of a periodic stripe mask with variable duty',
      result: 'No matching claim found. EP2854108B1 concerns fragment visibility and compositing, not scalar pulse integration.' },
    { searched: 'Antialiased procedural solid textures', result: 'US6788304B1 expired (lifetime); no colour table here.',
      url: 'https://patents.google.com/patent/US6788304B1/en' },
  ] },
  // Full 1280 × 720 demo, M5 Max Metal, 120 settled frames after 10 warmups, 2026-12-14.
  frameMs: 0.40,
} as const satisfies PrimitiveItemMeta;
