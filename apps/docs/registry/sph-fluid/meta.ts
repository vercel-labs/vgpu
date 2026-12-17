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
      'u = v + a dt, or the velocity from the optional solver. Per axis, take dt u inside (−x, size − x); otherwise stop at the reached wall and store −restitution × u.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original implementation of the 3D pressure and viscosity terms, with nonnegative pressure, semi-implicit Euler and box walls. No surface tension or position-based solver.',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'Position-based dynamics, estimated next position, plurality of constraints (roadmap and Google Patents)',
        result:
          'US7616204B2 (Nvidia), claim 1 includes updating an estimated next position using multiple constraints. After pressure and explicit or implicit viscosity, the pass compares signed travel with wall distances and applies restitution to the incident velocity before writing each position.',
        url: 'https://patents.google.com/patent/US7616204B2/en',
      },
      {
        searched: 'Müller, Charypar, Gross, SPH',
        result: 'The 2026-12-12 search concerned the 2003 SPH kernels, not later solvers.',
      },
    ],
    copied: [],
  },
  thumb: { warmupFrames: 82, dt: 1 / 120, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
  // Apple M5 Max, Node/Metal, 2026-12-17. Wall ms/frame, 1280×720 demo at dt=1/60, including draw.
  // Median of 12 interleaved runs per build (30 warmups, median of three 120-frame batches, queue drained
  // per batch). Canary 3.111. Large run-to-run variation; not isolated GPU time.
  frameMs: 3.260,
} as const satisfies PrimitiveItemMeta;
