import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'volume-segment',
  title: 'Volume segment',
  category: 'lighting',
  kind: 'primitive',
  description: 'Accumulate light and transmission through fire, smoke or fog, including clear layers that only emit light.',
  dependencies: [],
  files: {
    wgsl: 'segment.wgsl',
    typescript: 'segment.ts',
    page: ['page.tsx', 'demo/view.ts', 'demo/view.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl', 'decay-probe.wgsl'],
  },
  sources: [],
  derivation: {
    equations: ['T = exp(-extinction · distance)', 'L += remaining · source · (1 - T) / extinction; remaining *= T'],
    note: 'Constant-source Beer–Lambert integral. At zero extinction the integral weight is distance.',
  },
  licence: 'MIT',
  provenance: 'Original implementation from the equations above. No copied code or assets.',
  frameMs: null, // Inline function, no standalone pass.
} as const satisfies PrimitiveItemMeta;
