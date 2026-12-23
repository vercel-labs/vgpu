import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'instanced-bvh',
  title: 'Instanced ray queries',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'Trace rays against moving copies of a mesh without rebuilding its triangle tree. Each ring keeps its colour as it moves through the others’ shadows.',
  dependencies: ['vgpu'],
  uses: ['ray-primitive-intersections', 'sah-bvh'],
  files: {
    wgsl: 'instanced-bvh.wgsl',
    passes: ['passes/query.wgsl'],
    typescript: 'instanced-bvh.ts',
    page: ['page.tsx', 'demo/rings.wgsl', 'demo/scene-view.ts'],
    tests: ['reference.ts', 'gpu.test.ts', 'probe.wgsl', 'instanced-bvh.test.ts'],
  },
  sources: [
    {
      title: 'Physically Based Rendering, 4th ed., §7.1.2: TransformedPrimitive',
      authors: ['Matt Pharr', 'Wenzel Jakob', 'Greg Humphreys'],
      year: 2023,
      url: 'https://pbr-book.org/4ed/Primitives_and_Intersection_Acceleration/Primitive_Interface_and_Geometric_Primitives',
    },
    {
      term: 'Compensated dot products',
      title: 'Accurate Sum and Dot Product',
      authors: ['Takeshi Ogita', 'Siegfried M. Rump', 'Shin’ichi Oishi'],
      year: 2005,
      url: 'https://www.tuhh.de/ti3/paper/rump/OgRuOi05.pdf',
    },
  ],
  derivation: {
    equations: [
      'For world transform M, trace M⁻¹(o,1) + t M⁻¹(d,0) without normalising the direction: the same t applies in both spaces.',
      'Enclose each transformed mesh box in a world-axis box. Build the instance hierarchy from the current boxes, bounding each group before partitioning it where surface area times count is least over 12 bins per axis.',
    ],
  },
  licence: 'MIT',
  provenance: 'Original two-level traversal over whole meshes using the registry’s SAH tree. No external code or data.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
