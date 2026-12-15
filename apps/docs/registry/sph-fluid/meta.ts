import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'sph-fluid',
  title: 'SPH fluid',
  kind: 'primitive',
  category: 'simulation',
  description:
    'Simulate a particle fluid with smoothed-particle hydrodynamics. Two streams collide; faster particles turn from blue to cyan to white.',
  dependencies: ['vgpu'],
  uses: ['spatial-hash-grid'],
  files: {
    wgsl: 'sph-fluid.wgsl',
    typescript: 'sph-fluid.ts',
    passes: ['passes/density.wgsl', 'passes/forces.wgsl', 'passes/integrate.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/sph-view.ts', 'demo/particles.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [
    {
      title: 'Particle-Based Fluid Simulation for Interactive Applications',
      authors: ['Matthias Müller', 'David Charypar', 'Markus Gross'],
      year: 2003,
      venue: 'SCA',
      url: 'https://matthias-research.github.io/pages/publications/sca03.pdf',
    },
  ],
  derivation: {
    equations: [
      'r = |xi − xj|, q = r/h < 1; all kernels vanish outside support.',
      'W = 315(1−q²)³/(64πh³); ∇S = −45(1−q)²(xi−xj)/(πh⁴r), zero at coincidence; ΔV = 45(1−q)/(πh⁵).',
      'ρi = Σj m W (including self); pi = k max(ρi − ρ₀, 0).',
      'aᵢ = g + Σj m [−(pi+pj)∇S/2 + μ(vj−vi)ΔV] / (ρi ρj).',
      'v′ = v + a dt; x′ = x + v′ dt. Clamp to the box and reflect crossed components with restitution.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original implementation of the 3D pressure and viscosity terms, with nonnegative pressure, semi-implicit Euler and box walls. No surface tension or position-based solver.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Müller, Charypar, Gross, SPH',
        result: 'None found for SPH itself. Later patented position-based solvers excluded.',
      },
    ],
    copied: [],
  },
  thumb: { warmupFrames: 82, dt: 1 / 120, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
  // 2026-12-15, Apple M5 Max, Node/Metal, 1280×720, two 1/120 s steps + draw.
  // Mean wall time over 120 frames after 30 warmup frames; readback at batch boundaries.
  frameMs: 1.85,
} as const satisfies PrimitiveItemMeta;
