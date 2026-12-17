import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'boids', title: 'Boids', kind: 'primitive', category: 'simulation',
  description: 'Steer a flock toward a moving goal as each agent follows its neighbours, with optional sphere avoidance.',
  dependencies: ['vgpu'], uses: ['spatial-hash-grid'],
  files: {
    wgsl: 'boids.wgsl', typescript: 'boids.ts', passes: ['passes/step.wgsl'],
    page: ['page.tsx','demo/picture.ts','demo/flock-view.ts','demo/school.wgsl'], tests: ['gpu.test.ts','reference.ts'],
  },
  sources: [{title:'Flocks, Herds, and Schools: A Distributed Behavioral Model',authors:['Craig Reynolds'],year:1987,url:'https://www.red3d.com/cwr/papers/1987/boids.html'}],
  derivation: {equations:['Default a = 8 separation + 2 (mean velocity − velocity) + (centroid − position) + 0.6 seek + 12 avoid', 'u = limit(v + dt a, maxSpeed). Per axis, b = min(maxSpeed dt, size/4); cap |u| at b/dt. Reverse outward components within b of the wall, then p′ = p + dt u.']},
  licence:'MIT', provenance:'Original local rules derived from the behavioural model; weights and spherical repulsion are design choices.',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'Position-based dynamics, estimated next position, plurality of constraints (roadmap and Google Patents)',
        result:
          'US7616204B2 (Nvidia), claim 1 includes updating an estimated next position using multiple constraints. Each boid turns outward velocity components inward in fixed wall bands set by maxSpeed, dt and box size. It advances once using that velocity.',
        url: 'https://patents.google.com/patent/US7616204B2/en',
      },
      { searched: '1987 flocking model', result: 'Reynolds, 1987. No separate search for later flocking variants.' },
    ],
    copied: [],
  },
  thumb: { warmupFrames: 340, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
  // Apple M5 Max, Node/Metal, 2026-12-17. Wall ms/frame, 1280×720 demo at dt=1/60, including draw.
  // Median of 12 interleaved runs per build (30 warmups, median of three 120-frame batches, queue drained
  // per batch). Canary 0.232. These are not isolated GPU timings.
  frameMs: 0.232,
} as const satisfies PrimitiveItemMeta;
