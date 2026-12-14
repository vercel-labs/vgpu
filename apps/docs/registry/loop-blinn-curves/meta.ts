import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'loop-blinn-curves',
  title: 'Loop–Blinn curves',
  kind: 'primitive',
  category: 'geometry',
  description:
    'Triangulate paths and fill quadratic and cubic edges in the fragment shader. The open-work rosette includes closed cubic loops.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'loop-blinn-curves.wgsl',
    typescript: 'loop-blinn-curves.ts',
    passes: ['fill.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/study-view.ts', 'demo/study.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [
    {
      title: 'Resolution Independent Curve Rendering using Programmable Graphics Hardware',
      authors: ['Charles Loop', 'Jim Blinn'],
      year: 2005,
      url: 'https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf',
    },
  ],
  derivation: {
    equations: [
      'P = At³ + Bt² + Ct + D; inflections: 3[A,B]t² + 3[A,C]t + [B,C] = 0',
      'F = K³ − LM or K² − L; coverage = saturate(0.5 − sign(mode) F / |∇F|)',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original implementation using factored Bernstein coefficients from Table 1 and an even-odd triangle fan.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Loop and Blinn curve rendering',
        result: 'US7564459B2 expired 2026-03-25 per roadmap search; surface patent US7466314B2 expired 2025.',
      },
    ],
    copied: [],
  },
  // M5 Max, 2026-12-13: 1280×720 study, median of 100 settled frames after 10 warmups.
  frameMs: 0.645 as number | null,
} as const satisfies PrimitiveItemMeta;
