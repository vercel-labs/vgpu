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
  derivation: {equations:['Default a = 8 separation + 2 (mean velocity − velocity) + (centroid − position) + 0.6 seek + 12 avoid', 'v = limit(v + dt a); p = p + dt v']},
  licence:'MIT', provenance:'Original local rules derived from the behavioural model; weights and spherical repulsion are design choices.',
  screening: {verdict:'clear', checked:'2026-12-12', patents:[{searched:'1987 flocking model',result:'Published in 1987, beyond the ordinary patent term; no separate search for later variants.'}], copied:[]},
  thumb: { warmupFrames: 340, requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
