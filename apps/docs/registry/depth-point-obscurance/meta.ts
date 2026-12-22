import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'depth-point-obscurance',
  title: 'Depth point obscurance',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Ground objects with surface points read around each pixel of a full-resolution depth image, twelve by default. The result attenuates ambient light, not direct illumination.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'depth-point-obscurance.wgsl',
    typescript: 'depth-point-obscurance.ts',
    passes: ['passes/estimate.wgsl', 'passes/blur.wgsl'],
    demo: ['demo/picture.ts', 'demo/still-life.wgsl', 'demo/picture.wgsl'],
    page: ['page.tsx'],
    tests: ['reference.test.ts', 'gpu.test.ts', 'fixture.wgsl', 'checker.wgsl'],
  },
  sources: [
    {
      term: 'the quantity estimated: obscurance, visibility weighted by the cosine and a function of distance',
      title: 'An Ambient Light Illumination Model',
      authors: ['Sergey Zhukov', 'Andrei Iones', 'Grigorij Kronin'],
      year: 1998,
      venue: 'Rendering Techniques ’98 (Eurographics Workshop on Rendering), 45–55',
      doi: '10.1007/978-3-7091-6453-2_5',
      note: 'The estimator, the tap pattern and the filter are this item’s own.',
    },
  ],
  derivation: {
    equations: [
      'For positive axial depth d, P = ((pixel + 0.5 - size/2) (1,-1) d / focal, -d); n = normalize(dP/dy × dP/dx), each difference towards the neighbour nearer in depth.',
      'N taps (12 by default, up to 64) on the disc of radius · focal / d pixels: tap i = (i+s)/N (cos a, sin a), a = 2π t + 2.399963 i, with turn t = (o+0.5)/16 and shift s = ((7o+3) mod 16 + 0.5)/16 from the 4×4 ordered index o of the pixel. Each tap reads the full-resolution depth.',
      'With v = Q - P and 0 < |v| < radius: term = max(0, v·n - d bias)/|v| · (15/8)(1 - |v|²/radius²)². A = max(0, 1 - strength Σ term / N)^contrast.',
      'Two five-tap filters, along x then y, with weights (1,2,2,2,1) max(0, 1 - |Δd|/edge): a four-pixel box, which averages the sixteen turns and shifts where depth is smooth.',
    ],
    note: 'v·n/|v| is the cosine between the direction to a visible surface point and the normal. The window (15/8)(1 - t²)² has mean one over radii in equal steps, so strength 1 darkens by the mean cosine of the surrounding points, the near ones sampled more densely.',
  },
  licence: 'MIT',
  provenance:
    'Original, written for this repository on 2026-12-17 to replace scalable-ambient-obscurance: the estimator from the cosine-weighted obscurance integral, golden-angle taps at evenly stepped radii, turned and shifted by a 4×4 ordered index, and a box filter matched to that index. The depth fixtures, the still life, the options, the camera convention and the normal from the nearer depth neighbour of the item it replaces were kept; its depth reductions, tap pattern, estimator and filters were not. No external code or data.',
  // Apple M5 Max, 2026-12-17: 1280 × 720 still life (depth, three passes, display) including submission, median of five
  // 400-frame blocks after 20 warmups. The item it replaces measured 0.534 the same way; this radius spans about 190 pixels.
  frameMs: 0.806 as number | null,
} as const satisfies PrimitiveItemMeta;
