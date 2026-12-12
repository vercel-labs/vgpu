import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the ray intersection primitive. */
export const meta = {
  slug: 'ray-primitive-intersections',
  title: 'Ray-primitive intersections',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'Ray against triangle (with barycentric weights), axis-aligned box, sphere and plane, two-sided, with a [tMin, tMax] range on the ray, for picking, ray tracing, shadow rays and bounding-volume traversal. WGSL structs `Ray` and `RayHit` and functions with no uniforms, plus the same tests in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'ray-primitive-intersections.wgsl',
    typescript: 'ray-primitive-intersections.ts',
    // The page (`/preview/primitives/ray-primitive-intersections`) and the card draw the same view.
    page: ['page.tsx', 'demo/scene-view.ts', 'demo/picture.ts', 'demo/scene.wgsl'],
    tests: ['ray-primitive-intersections.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'Ray-triangle test and barycentric weights',
      title: 'Fast, Minimum Storage Ray/Triangle Intersection',
      authors: ['Tomas Möller', 'Ben Trumbore'],
      year: 1997,
      venue: 'Journal of Graphics Tools 2(1)',
      url: 'https://fileadmin.cs.lth.se/cs/Personal/Tomas_Akenine-Moller/pubs/raytri_tam.pdf',
    },
    {
      term: 'Ray-box slab method (min and max of the three slab intervals)',
      title: 'Ray Tracing Complex Scenes',
      authors: ['Timothy L. Kay', 'James T. Kajiya'],
      year: 1986,
      venue: 'SIGGRAPH 1986 (Computer Graphics 20(4))',
      doi: 'https://doi.org/10.1145/15886.15916',
    },
    {
      term: 'Robustness of the slab test to zero direction components (discussion only)',
      title: 'An Efficient and Robust Ray-Box Intersection Algorithm',
      authors: ['Amy Williams', 'Steve Barrus', 'R. Keith Morley', 'Peter Shirley'],
      year: 2005,
      venue: 'Journal of Graphics Tools 10(1)',
      url: 'https://people.csail.mit.edu/amy/papers/box-jgt.pdf',
      note: 'Their sign-indexed test relies on IEEE infinities, which WGSL does not promise; this item keeps the min/max slab test and replaces a zero component by 1e-30 instead.',
    },
  ],
  derivation: {
    equations: [
      'triangle: e1 = b - a, e2 = c - a, p = d x e2, det = e1.p, s = o - a, u = s.p / det, q = s x e1, v = d.q / det, t = e2.q / det',
      'triangle hit: det != 0, u >= 0, v >= 0, u + v <= 1, tMin <= t <= tMax',
      'box: inv = 1 / d (0 -> 1e-30), t0 = (boxMin - o) inv, t1 = (boxMax - o) inv, near = max(tMin, min(t0, t1)), far = min(tMax, max(t0, t1)), hit: near <= far',
      'sphere: f = o - c, a = d.d, b = f.d, g = f - (b / a) d, disc = a (r^2 - g.g), k = -b - sign(b) sqrt(disc), roots (f.f - r^2) / k and k / a',
      'plane n.p = offset: t = (offset - n.o) / n.d, miss when n.d = 0',
    ],
    note: 'Every test is two-sided and inclusive, and none uses an epsilon. The sphere discriminant is the form that keeps its digits far from the sphere (f - (b / a) d is the closest approach), and the two roots are taken without cancellation. Möller-Trumbore is not watertight on shared edges.',
  },
  licence: 'MIT',
  provenance:
    'Written by a repository agent for wave 1 of registry/ROADMAP.md on 2026-12-12: contract first, the TypeScript twin and second methods from the contract, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'not searched separately (1997 and 2005 algorithms)', result: 'none expected in force: any US patent filed within a year of publication would have expired' }],
    copied: [],
  },
  // Functions only, no pass of its own; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
