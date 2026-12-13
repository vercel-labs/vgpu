import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'sphere-tracing',
  title: 'Sphere tracing',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'March a distance field with a bounded sample count, retry unsafe steps and refine within a pixel footprint. The view maps sample count to heat.',
  dependencies: [],
  uses: ['sdf-operators'],
  files: {
    wgsl: 'sphere-tracing.wgsl',
    typescript: 'sphere-tracing.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/field.wgsl'],
    tests: ['gpu.test.ts', 'trace.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Sphere tracing: a geometric method for the antialiased ray tracing of implicit surfaces',
      authors: ['John C. Hart'],
      year: 1996,
      doi: 'https://doi.org/10.1007/s003710050084',
    },
    {
      title: 'Enhanced Sphere Tracing',
      authors: ['Benjamin Keinert', 'Henry Schäfer', 'Johann Korndörfer', 'Urs Ganse', 'Marc Stamminger'],
      year: 2014,
      url: 'https://diglib.eg.org/server/api/core/bitstreams/49b646cd-d4bd-4a55-ad25-ffe05830f0ee/content',
    },
  ],
  derivation: {
    equations: [
      'Hart (7): r=|f(o+td)| bounds a safe step for unit d. Accept r≤max(epsilon,cone*t), retaining the better of t and t+r.',
      'Keinert §3.1: only accept a speculative step of length s if r+rNext>s with matching signs. Otherwise retry at t+r with multiplier one.',
    ],
  },
  licence: 'MIT',
  provenance: 'Independent implementation from the geometric conditions with distance samples supplied by the caller.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'Not searched separately (Hart 1996)', result: 'Clear per registry roadmap' }],
    copied: [],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
