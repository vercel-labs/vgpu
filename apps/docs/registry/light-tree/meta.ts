import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'light-tree',
  title: 'Light tree',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'Light a scene with hundreds or thousands of lamps. Each point finds the few that matter to it, so the same number of samples gives far less noise.',
  dependencies: [],
  uses: [],
  files: {
    wgsl: 'light-tree.wgsl',
    typescript: 'light-tree.ts',
    page: ['page.tsx', 'demo/scene-view.ts', 'demo/compare.wgsl'],
    tests: ['light-tree.test.ts', 'gpu.test.ts', 'reference.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Importance Sampling of Many Lights with Adaptive Tree Splitting',
      authors: ['Alejandro Conty Estevez', 'Christopher Kulla'],
      year: 2018,
      venue: 'Proceedings of the ACM on Computer Graphics and Interactive Techniques 1(2)',
      doi: '10.1145/3233305',
      note: 'The idea of descending a tree of lights by estimated importance. Bounds, split rule and traversal here are simpler and written from the equations below.',
    },
  ],
  derivation: {
    equations: [
      'Bound a box by a sphere: centre c, radius r. With d = |c - p| > r and sin(s) = r/d, importance = power * max(0, cos(max(0, theta - s))) / d². Inside the sphere, power / r².',
      'At a node take the first child with chance a/(a+b), a and b being the importances of the two. The chance of a light is the product along its path.',
      'After a choice, u becomes u/share or (u - share)/(1 - share), which is uniform again.',
      'Split where power * diagonal², summed over both sides, is least, over 12 bins on each axis.',
    ],
  },
  licence: 'MIT',
  provenance: 'Original implementation from the equations above. No external code or data.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
