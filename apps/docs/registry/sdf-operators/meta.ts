import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'sdf-operators',
  title: 'Signed distance operators',
  kind: 'primitive',
  category: 'geometry',
  description:
    'Measure distances to seven shapes, blend or cut them, fold space and estimate normals from four or six samples.',
  dependencies: [],
  files: {
    wgsl: 'sdf-operators.wgsl',
    typescript: 'sdf-operators.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/field.wgsl'],
    tests: ['geometry.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Sphere tracing: a geometric method for the antialiased ray tracing of implicit surfaces',
      authors: ['John C. Hart'],
      year: 1996,
      doi: 'https://doi.org/10.1007/s003710050084',
    },
  ],
  derivation: {
    equations: [
      'Hart (6–8): signed nearest surface distance (negative inside); sphere and capsule offset a point and segment, torus offsets an XZ circle, cone uses the base and slanted segment in the radial section.',
      'Box: q=abs(p)-halfSize; length(max(q,0))+min(maxComponent(q),0). Round by shrinking then offsetting. Plane: n·p-offset.',
      'Min, max and max(a,-b) preserve unit slope but need not be exact. Smooth min subtracts max(k-|a-b|,0)^2/(4k); convex derivative weights, deviation ≤ k/4. Negate for max.',
      'Mirror and continuous periodic folds preserve the bound. Twist about Y by rate*y: divide by 1+abs(rate)*radius over the whole cylinder (rotation plus shear).',
      'Normalize opposite sample differences or the sum of tetrahedral directions weighted by samples.',
    ],
  },
  licence: 'MIT',
  provenance: 'Original geometric derivations and double reference; no shader code copied.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      { searched: 'Not searched separately', result: 'Standard elementary geometry per registry roadmap' },
    ],
    copied: [],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
