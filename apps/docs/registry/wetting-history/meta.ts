import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'wetting-history', title: 'Wetting history', kind: 'primitive', category: 'simulation',
  description:
    'Surfaces remember how high a liquid reached, staying wet and leaving a drying stain after it recedes.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'wetting-history.wgsl', typescript: 'wetting-history.ts', passes: ['passes/advance.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/picture.wgsl'], tests: ['wetting-history.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [],
  derivation: {
    equations: ['mark(t) = max over past samples i of height(i) - rate (t - i), independently for two rates.',
      'coverage = smoothstep(elevation - width, elevation + width, mark).'],
    note: 'Original construction: store two descending peak envelopes and their rounding remainders, not a fluid solver.',
  },
  screening: {
    verdict: 'clear', checked: '2026-12-13', copied: [],
    patents: [{ searched: 'Wet surface maps, receding waterline, height texture decay',
      result: 'No matching method found. US9240063B1 concerns fluid painting and US8947430B1 particle depth smoothing; neither used.' }],
  },
  licence: 'MIT', provenance: 'Original from the maximum of linearly receding height samples. No external code or data.',
  // 256² steady state, 120 settled native frames after 10 warmup, local GPU, 2026-12-13.
  frameMs: 0.327,
} as const satisfies PrimitiveItemMeta;
