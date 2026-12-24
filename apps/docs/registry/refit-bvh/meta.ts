import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'refit-bvh',
  title: 'Ray queries among moving boxes',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'Trace rays among thousands of boxes, spheres or other shapes that all move every frame. The GPU refits the tree, and your shader tests the shapes.',
  dependencies: ['vgpu'],
  uses: ['ray-primitive-intersections'],
  files: {
    wgsl: 'refit-bvh.wgsl',
    passes: ['passes/leaves.wgsl', 'passes/refit.wgsl'],
    typescript: 'refit-bvh.ts',
    page: ['page.tsx', 'demo/blocks.ts', 'demo/blocks.wgsl', 'demo/scene-view.ts'],
    tests: ['reference.ts', 'probe.wgsl', 'gpu.test.ts', 'refit-bvh.test.ts'],
  },
  sources: [
    {
      term: 'Where to split',
      title: 'On fast Construction of SAH-based Bounding Volume Hierarchies',
      authors: ['Ingo Wald'],
      year: 2007,
      url: 'https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf',
    },
    {
      term: 'The rounding margin',
      title: 'Robust BVH Ray Traversal',
      authors: ['Thiago Ize'],
      year: 2013,
      venue: 'JCGT 2(2)',
      url: 'https://jcgt.org/published/0002/02/02/',
    },
  ],
  derivation: {
    equations: [
      'Every level is full and every node has four children, so N = 4 inner + top, top = N mod 4 (1 or 2), and the children of node k are 4k + top to 4k + top + 3.',
      'Split where A_left N_left + A_right N_right is least over 16 bins an axis, among the cuts where neither side holds more items than the slots under it.',
      'Each frame, a node’s box is the box around its four children, from the leaves up.',
    ],
  },
  licence: 'MIT',
  provenance: 'Original layout, refit and walk, written for this registry. The split rule and the rounding margin follow the papers above. No external code or data.',
  // 5,000 blocks at 1280 x 720 with four samples a pixel, a mirror and shadows. Apple M5 Max, 2026-12-23.
  frameMs: 2.7,
  otherCostsMs: { 'refit of 10,822 boxes': 0.03 },
} as const satisfies PrimitiveItemMeta;
