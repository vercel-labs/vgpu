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
  ],
  derivation: {
    equations: [
      'For world transform M, trace M⁻¹(o,1) + t M⁻¹(d,0) without normalising the direction: the same t applies in both spaces.',
      'Enclose each transformed mesh box in a world-axis box. Refit each parent with the componentwise minimum and maximum of its children.',
    ],
  },
  licence: 'MIT',
  provenance: 'Original two-level traversal over whole meshes using the registry’s SAH tree. No external code or data.',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-22',
    patents: [
      {
        searched: 'Wald, Intel, two-level BVH for instanced geometry',
        result: 'US10043303B2, active, estimated expiry 2036-03-30. Instance subtrees.',
        url: 'https://patents.google.com/patent/US10043303B2/en',
      },
      {
        searched: 'Intel cross-instance ray traversal',
        result: 'US12175589B2, active, estimated expiry 2038-09-27. Front-to-back traversal across instances.',
        url: 'https://patents.google.com/patent/US12175589B2/en',
      },
      {
        searched: 'Intel acceleration structure refit after motion',
        result: 'US11501484B2, active, estimated expiry 2038-12-28. Hardware refit.',
        url: 'https://patents.google.com/patent/US11501484B2/en',
      },
      {
        searched: 'Pharr, Jakob, Humphreys, NVIDIA, EPFL, transformed ray instances',
        result: 'US11282261B2, active, estimated expiry 2040-06-10. Alternative world spaces.',
        url: 'https://patents.google.com/patent/US11282261B2/en',
      },
      {
        searched: 'NVIDIA partial acceleration structures for instanced geometry',
        result: 'US12154214B2, active, estimated expiry 2042-10-29. Partial traversal of split geometry.',
        url: 'https://patents.google.com/patent/US12154214B2/en',
      },
    ],
    copied: [],
  },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
