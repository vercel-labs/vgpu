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
  sources: [
    { title: 'The Unreasonable Effectiveness of Quasirandom Sequences', authors: ['Martin Roberts'], year: 2018, url: 'https://extremelearning.com.au/unreasonable-effectiveness-of-quasirandom-sequences/', term: 'the R2 sequence that places the points' },
    { title: 'Meshes on Fire', authors: ['Haeyoung Lee', 'Laehyun Kim', 'Mark Meyer', 'Mathieu Desbrun'], year: 2001, doi: '10.1007/978-3-7091-6240-8_8', term: 'related work: fire spreading over a mesh', note: 'Not used here.' },
    { title: 'Interactive Simulation of Burning Objects', authors: ['Zeki Melek', 'John Keyser'], year: 2003, doi: '10.1109/PCCGA.2003.1238295', term: 'related work: objects that heat, burn and feed a gas', note: 'Not used here.' },
    { title: 'Interactive Wood Combustion for Botanical Tree Models', authors: ['Sören Pirk', 'Michał Jarząbek', 'Torsten Hädrich', 'Dominik L. Michels', 'Wojciech Palubicki'], year: 2017, doi: '10.1145/3130800.3130814', term: 'related work: burning wood that chars and loses mass', note: 'Not used here.' },
  ],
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
  provenance: 'Original model and code, written without the related work listed above. Points are placed with the R2 sequence.',
  frameMs: null as number | null, // One small dispatch; the solver it feeds costs far more.
} as const satisfies PrimitiveItemMeta;
