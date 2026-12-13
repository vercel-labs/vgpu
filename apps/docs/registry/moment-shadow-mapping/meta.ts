import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'moment-shadow-mapping',
  title: 'Moment shadow mapping',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Blur and mipmap four powers of depth. Compare a single filtered depth on the left with reconstructed visibility on the right.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'moments.wgsl',
    typescript: 'moment-shadow-map.ts',
    passes: ['passes/blur.wgsl', 'passes/reduce.wgsl', 'passes/store.wgsl'],
    demo: ['demo/picture.ts', 'demo/screen.wgsl', 'demo/picture.wgsl'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.test.ts', 'fixture.wgsl', 'probe.wgsl', 'lookup.wgsl'],
  },
  sources: [
    {
      title: 'Moment Shadow Mapping',
      authors: ['Christoph Peters', 'Reinhard Klein'],
      year: 2015,
      url: 'https://momentsingraphics.de/I3D2015.html',
    },
  ],
  derivation: {
    equations: [
      'Filter (z,z²,z³,z⁴) for normalized depth z increasing away from the light. Mix with (0.5,0.5,0.5,0.5) by 2e-6.',
      'Solve Hc=(1,t,t²) for receiver t with H[i,j]=moment[i+j], moment[0]=1. Roots of c0+c1 x+c2 x² and t give three nodes.',
      'Visibility = 1 minus the sum of masses below t. Mass at x with other nodes y,w is (m2-(y+w)m1+yw)/((x-y)(x-w)).',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original full-precision implementation of Algorithms 2 and 3. No demo code or quantization tables copied.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    copied: [],
    patents: [
      {
        searched: 'Peters, Klein, moment shadow mapping',
        result: 'None found. US9761001B2 combines two moments with opacity, not used here.',
      },
    ],
  },
  // Apple M5 Max, 2026-12-12. Native 1280 × 720 split preview, median of 120 after 20 warmups through gpu.settled().
  frameMs: 1.21 as number | null,
} as const satisfies PrimitiveItemMeta;
