import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'pcss-shadows',
  title: 'Percentage-closer soft shadows',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Sample one shadow map with a fixed radius or sharpen shadows near contact by estimating the distance to the caster.',
  dependencies: [],
  files: {
    wgsl: 'pcss.wgsl',
    typescript: 'pcss.ts',
    demo: ['demo/picture.ts', 'demo/arcade.wgsl', 'demo/picture.wgsl'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts', 'pcss.test.ts', 'fixture.wgsl', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Percentage-Closer Soft Shadows',
      authors: ['Randima Fernando'],
      year: 2005,
      url: 'https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf',
    },
  ],
  derivation: {
    equations: [
      'z = receiver - bias; positive axial distances in one unit, R and W in one unit. Positive bias has a half-float half-step floor.',
      'Search UV radius = R max(z - near, 0) / (near W); B = mean of depths below z, or fully lit if none.',
      'PCF radius = R (z - B) / (B W); R is emitter radius, W orthographic span. Visibility = mean(depth >= z).',
    ],
  },
  licence: 'MIT',
  provenance: 'Original implementation from section 3. Progressive best-candidate disc generated for this item.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    copied: [],
    patents: [
      {
        searched: 'Fernando, PCSS',
        result: 'US8462156B1: expired 2026-11-14 per roadmap (adjusted term, all fees paid); computed date, not independently verified.',
        url: 'https://patents.google.com/patent/US8462156B1/en',
      },
    ],
  },
  // Apple M5 Max, 2026-12-12. Native 1280 × 720 arcade and shade, median of 120 after 20 warmups, through gpu.settled().
  frameMs: 2.10 as number | null,
} as const satisfies PrimitiveItemMeta;
