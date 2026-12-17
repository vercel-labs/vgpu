import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'implicit-viscosity',
  title: 'Implicit viscosity',
  kind: 'primitive',
  category: 'simulation',
  description:
    'Water and syrup fall onto identical vanilla custards. Adjust the syrup viscosity or reveal the particles under both surfaces.',
  dependencies: ['vgpu'],
  uses: ['sph-fluid', 'spatial-hash-grid'],
  files: {
    wgsl: 'implicit-viscosity.wgsl',
    typescript: 'implicit-viscosity.ts',
    passes: ['passes/predict.wgsl', 'passes/apply.wgsl', 'passes/reduce.wgsl', 'passes/update.wgsl'],
    page: [
      'page.tsx',
      'demo/viscosity-view.ts',
      'demo/contact.wgsl',
      'demo/dessert.wgsl',
      'demo/field.wgsl',
      'demo/finish.wgsl',
      'demo/pour.wgsl',
      'demo/splat.wgsl',
      'demo/studio.wgsl',
      'demo/surface.wgsl',
    ],
    tests: ['gpu.test.ts'],
  },
  sources: [
    {
      title: 'A Physically Consistent Implicit Viscosity Solver for SPH Fluids',
      authors: ['Marcel Weiler', 'Dan Koschier', 'Magnus Brand', 'Jan Bender'],
      year: 2018,
      venue: 'Computer Graphics Forum',
      url: 'https://dankoschier.github.io/resources/papers/WKBB18.pdf',
    },
  ],
  derivation: {
    equations: [
      'b = v + Δt (a_pressure + g), d = xi − xj, h = support radius.',
      'Kij = −10 Δt μ m ∇W_spiky(d) dᵀ / (ρi ρj (d·d + 0.01h²)).',
      'Solve vi′ + Σj Kij (vi′ − vj′) = bi by conjugate gradients starting at b, preconditioned by (I + Σj Kij)⁻¹.',
      'x′ = x + Δt v′ before box collision. Report ‖r‖₂ / ‖b‖₂ from the recurrence.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original implementation of equations 8–10 for equal masses with the SPH fluid pressure predictor, not DFSPH, warm starting or boundary particles.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-17',
    patents: [
      {
        searched:
          'Google Patents and Justia: paper title, authors, RWTH Aachen, TU Darmstadt, SPH implicit viscosity, conjugate gradients',
        result:
          'No matching patent found. US8831916B2 aggregates particles into virtual neighbours; this solver uses individual pairs.',
      },
    ],
    copied: [],
  },
  thumb: { warmupFrames: 167, dt: 1 / 120, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
  // Apple M5 Max, Node 24 / Metal, 2026-12-17. Mean wall time, 1280×720,
  // 120 frames after 30 warmups, two 1/120 s steps per column plus draw.
  frameMs: 2.99,
  // GPU timestamps over the implicit pass only, steps 31–150, 2397 slots, including parked particles.
  otherCostsMs: { 'Implicit step (median)': 0.92 },
} as const satisfies PrimitiveItemMeta;
