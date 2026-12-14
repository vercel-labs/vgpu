import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'sdf-soft-shadows',
  title: 'Distance field soft shadows',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Estimate direct visibility along one ray and ambient visibility from four normal samples. The view shows the shadow of a suspended mobile.',
  dependencies: [],
  uses: ['sdf-operators'],
  files: {
    wgsl: 'sdf-soft-shadows.wgsl',
    typescript: 'sdf-soft-shadows.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/field.wgsl'],
    tests: ['gpu.test.ts', 'shadow.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Soft shadows in raymarched SDFs',
      authors: ['Inigo Quilez'],
      year: 2010,
      url: 'https://iquilezles.org/articles/rmshadows/',
      note: 'Uses the inner penumbra extension credited to nurof3n, not the two-sample chord estimate.',
    },
  ],
  derivation: {
    equations: [
      'Minimum signed clearance h/(t*width), smoothed over [-1,1]. Advance by max(abs(h),minStep).',
      'Local visibility: mean of saturate(field(p+n*t)/t), t=radius*i/4, i=1…4.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original derivation from the article geometry and a four-point clearance heuristic. No article code used.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Penumbra estimates from distance fields',
        result: 'None found; US7817823B1 and US20180268604A1 concern shadow maps or polygons.',
      },
    ],
    copied: [],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
