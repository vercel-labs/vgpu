import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'translucent-statues',
  title: 'Translucent statues',
  kind: 'example',
  category: 'lighting',
  description:
    'Ancient statues in jade, wax or skin, with light glowing through the thin parts. Change the material live and compare it with a path-traced picture.',
  dependencies: ['vgpu'],
  uses: [
    'baked-subsurface',
    'random-walk-subsurface',
    'mis-path-tracer',
    'sah-bvh',
    'ray-primitive-intersections',
    'ltc-area-lights',
    'ggx-microfacet-brdf',
    'owen-scrambled-sobol',
    'pcg-hash',
  ],
  files: {
    wgsl: 'floor.wgsl',
    typescript: 'scene.ts',
    passes: ['passes/light.wgsl', 'passes/solid.wgsl', 'passes/ground.wgsl', 'passes/trace.wgsl', 'passes/film.wgsl'],
    demo: ['demo/model.py', 'demo/live.ts', 'demo/prepare.worker.ts', 'demo/shrink.wgsl'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts'],
  },
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 5, maxStorageBuffersInFragmentStage: 6 } },
  licence: 'MIT',
  provenance:
    'Original scene. The statues are scans by Oliver Laric from threedscans.com, who claims no copyright on them, of public domain works: an eagle (marble, 16th century, Saint Louis Art Museum), Glycon (marble, 2nd century, Constanța) and a resting goat (marble, 3rd century BC, Fondazione Torlonia). demo/model.py packs them; public/models/translucent-statues/provenance.md has the details.',
  frameMs: 7.7, // 1440 x 900, real time, once the light has settled; 16 until then. Apple M5 Max, 2026-12-23.
} as const satisfies ExampleItemMeta;
