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
    {
      title: '3D SDFs',
      authors: ['Inigo Quilez'],
      term: 'Sphere, box, rounded box, capsule, torus, cone, plane, CSG and domain operations',
      year: 2026, // Access year, not a publication date.
      url: 'https://iquilezles.org/articles/distfunctions/',
      note: 'Accessed December 2026. Technical snippets: MIT per https://iquilezles.org/articles/',
    },
    {
      title: 'Smooth minimum for SDFs',
      authors: ['Inigo Quilez'],
      term: 'Quadratic smooth union and its duals; here k is the full cutoff gap, not the peak deviation',
      year: 2026, // Access year, not a publication date.
      url: 'https://iquilezles.org/articles/smin/',
      note: 'Accessed December 2026. Technical snippets: MIT per https://iquilezles.org/articles/',
    },
    {
      title: 'Numerical normals for SDFs',
      authors: ['Inigo Quilez'],
      term: 'Central differences and tetrahedral stencil; the article credits Paulo Falcao and Paul Malin',
      year: 2026, // Access year, not a publication date.
      url: 'https://iquilezles.org/articles/normalsSDF/',
      note: 'Accessed December 2026. Technical snippets: MIT per https://iquilezles.org/articles/',
    },
  ],
  derivation: {
    equations: [
      'Hart (6–8): signed nearest surface distance (negative inside); sphere and capsule offset a point and segment, torus offsets an XZ circle, cone uses the base and slanted segment in the radial section.',
      'Box: q=abs(p)-halfSize; length(max(q,0))+min(maxComponent(q),0). Round by shrinking then offsetting. Plane: n·p-offset.',
      'Min, max and max(a,-b) preserve unit slope but need not be exact. Smooth min subtracts max(k-|a-b|,0)^2/(4k); convex derivative weights, deviation ≤ k/4. Negate for max.',
      'Mirror preserves unit slope. For exact repetition fold relative to a centred, axis-symmetric shape strictly inside the cell so its copy is nearest. Twist about Y by rate*y: divide by 1+abs(rate)*radius over the whole cylinder (rotation plus shear).',
      'Normalize opposite sample differences or the sum of tetrahedral directions weighted by samples.',
    ],
  },
  licence: 'MIT',
  provenance: 'WGSL and double reference credit the MIT technical snippets by Inigo Quilez; no shader artwork used.',
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [
      { searched: 'Not searched separately', result: 'Standard elementary geometry per registry roadmap' },
    ],
    copied: [
      {
        what: 'Shape distances, quadratic blend and numerical normals corresponding to the cited technical snippets',
        licence: 'MIT',
        url: 'https://iquilezles.org/articles/',
        notice: 'Copyright (c) Inigo Quilez. Full MIT notice in sdf-operators.wgsl and sdf-operators.ts.',
      },
    ],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
