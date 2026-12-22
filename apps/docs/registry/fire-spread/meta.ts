import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'fire-spread',
  title: 'Fire spread',
  category: 'simulation',
  kind: 'primitive',
  description: 'Set a mesh on fire at one spot and let it spread: the surface warms, catches, burns away and chars, and feeds the flames as it goes.',
  dependencies: ['vgpu'],
  uses: ['fire-smoke-solver', 'pcg-hash'],
  files: {
    wgsl: 'fire-spread.wgsl',
    typescript: 'fire-spread.ts',
    passes: ['passes/spread.wgsl'],
    page: ['page.tsx', 'demo/view.ts', 'demo/knot.ts', 'demo/view-shared.wgsl', 'demo/surface.wgsl', 'demo/medium.wgsl', 'demo/fire.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts', 'warm.wgsl'],
  },
  thumb: { warmupFrames: 480 },
  sources: [],
  derivation: {
    equations: [
      'target = max(gas here, 0.8 gas 1.5 cells off, 900 max_j burning_j exp(−distance_j / reach)), j over itself and its 8 nearest points',
      'heat ← target + (heat − target) exp(−dt / τ), τ = catchTime when warming, coolTime when cooling',
      'burning = smoothstep(ignition, ignition + 120, heat) · smoothstep(0, 1/4, fuel)',
      'fuel ← fuel − burning dt / (burnTime (1 + variety (own − 1/2)))',
    ],
    note: 'By hand: beside a full flame 0.02 m away with reach 0.03 the target is 900 e^(−2/3) = 462 K. From cold, with catchTime 0.7 s, it passes 330 K after 0.7 ln(462 / 132) = 0.88 s.',
  },
  licence: 'MIT',
  provenance: 'Original model and code. Points are placed with the R2 low-discrepancy sequence (Martin Roberts, 2018).',
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
