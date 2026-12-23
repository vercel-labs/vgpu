import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'fire-smoke-solver',
  title: 'Fire and smoke solver',
  category: 'simulation',
  kind: 'primitive',
  description: 'Gas in a 3D box that burns, rises, swirls round solids and leaves smoke. Gives temperature, smoke, fuel and flame as one texture.',
  dependencies: ['vgpu'],
  uses: ['simplex-noise'],
  files: {
    wgsl: 'fire-smoke-solver.wgsl',
    typescript: 'fire-smoke-solver.ts',
    passes: ['passes/clear.wgsl', 'passes/open.wgsl', 'passes/trace.wgsl', 'passes/correct.wgsl', 'passes/wicks.wgsl', 'passes/react.wgsl', 'passes/force.wgsl', 'passes/divergence.wgsl', 'passes/smooth.wgsl', 'passes/restrict.wgsl', 'passes/prolong.wgsl', 'passes/project.wgsl', 'passes/grid-level.wgsl'],
    page: ['page.tsx', 'demo/view.ts', 'demo/view.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts', 'ball.wgsl', 'smooth-probe.wgsl'],
  },
  thumb: { warmupFrames: 150 },
  sources: [
    { title: 'Visual Simulation of Smoke', authors: ['Ronald Fedkiw', 'Jos Stam', 'Henrik Wann Jensen'], year: 2001, doi: '10.1145/383259.383260', term: 'staggered grid, buoyancy and vorticity confinement' },
    { title: 'An Unconditionally Stable MacCormack Method', authors: ['Andrew Selle', 'Ronald Fedkiw', 'ByungMoon Kim', 'Yingjie Liu', 'Jarek Rossignac'], year: 2008, doi: '10.1007/s10915-007-9166-4', term: 'sharp transport' },
    { title: 'Stable Fluids', authors: ['Jos Stam'], year: 1999, url: 'https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/ns.pdf', term: 'tracing back and projecting' },
    { title: 'Fast Third-Order Texture Filtering', authors: ['Christian Sigg', 'Markus Hadwiger'], year: 2005, venue: 'GPU Gems 2, chapter 20', url: 'https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering', term: 'a cubic read from linear ones, in fireSmokeSmooth' },
    { title: 'Real-Time Concurrent Linked List Construction on the GPU', authors: ['Jason C. Yang', 'Justin Hensley', 'Holger Grün', 'Nicolas Thibieroz'], year: 2010, venue: 'Computer Graphics Forum', doi: '10.1111/j.1467-8659.2010.01725.x', term: 'the chains that find the wicks near a cell' },
  ],
  derivation: {
    equations: [
      'q̂ = q(x − dt u); q* = q̂ + (q − q̂(x + dt u)) / 2, or q̂ where q* leaves the range of its eight sources',
      'burnt = fuel (1 − exp(−burnRate · (1 − mixing · fuel) dt)) above 250 to 450 K; T += heat · burnt; flame += burnt',
      'smoke += smokeYield · flame lost to exp(−dt / flameLife); dT/dt = −1000 cooling (T / 1000)^4, solved exactly',
      'u += dt (g (T / (T + ambient) − smokeWeight · smoke) ŷ + swirl · cell · (∇|ω| / |∇|ω|| × ω))',
      '∇ · (A ∇p) = ∇ · (A u) − expansion · burnt / dt; u ← u − ∇p, A = 0 on solid faces, p = 0 on open sides',
    ],
    note: 'V-cycles of red-black Gauss-Seidel over cell-centred grids. By hand: at 1000 K above 293 K gas is pulled up at 9.81 · 1000 / 1293 = 7.59 m/s².',
  },
  licence: 'MIT',
  provenance: 'Original discretisation and combustion model. The papers were read for their equations; no code, figures or data copied.',
  frameMs: 3.0, // One step of 128 x 144 x 96 cells with solids. Apple M5 Max, 2026-12-22.
} as const satisfies PrimitiveItemMeta;
