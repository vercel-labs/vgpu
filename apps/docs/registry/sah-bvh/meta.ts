import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'sah-bvh',
  title: 'Binned SAH hierarchy',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'Build a bounding volume hierarchy on the CPU and trace closest or shadow hits without a stack. Warmer colours show where a ray visits more boxes.',
  dependencies: [],
  uses: ['ray-primitive-intersections'],
  files: {
    wgsl: 'sah-bvh.wgsl',
    passes: ['types.wgsl', 'access.wgsl', 'steps.wgsl'],
    typescript: 'sah-bvh.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/heat.wgsl', 'demo/scene-view.ts'],
    tests: ['reference.ts', 'gpu.test.ts', 'probe.wgsl', 'step-probe.wgsl', 'step-cost.test.ts', 'sah-bvh.test.ts'],
  },
  sources: [
    {
      title: 'On fast Construction of SAH-based Bounding Volume Hierarchies',
      authors: ['Ingo Wald'],
      year: 2007,
      url: 'https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf',
    },
  ],
  derivation: {
    equations: [
      'A = 2(xy + yz + zx) for box extents x,y,z. Split only if 1 + (A_left N_left + A_right N_right) / A < N.',
      'Bin triangle box midpoints on all three axes, rather than only the widest centroid axis in Wald §3.1. Store the index after each subtree for stackless skipping.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original CPU binned construction and preorder traversal from the surface area cost model. No third-party code or tables.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'CPU binned SAH construction, Wald 2007',
        result: 'None found for CPU binned construction in registry screening.',
      },
    ],
    copied: [],
  },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
