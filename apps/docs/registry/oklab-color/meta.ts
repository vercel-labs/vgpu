import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the Oklab colour primitive. */
export const meta = {
  slug: 'oklab-color',
  title: 'Oklab colour',
  kind: 'primitive',
  category: 'utility',
  description:
    'Conversions between linear sRGB, Oklab and Oklch, the sRGB transfer function both ways, and a mix of two colours in Oklab, for gradients, palettes and colour grading that keep lightness even and hue steady. WGSL functions with no uniforms, plus the same functions in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'oklab-color.wgsl',
    typescript: 'oklab-color.ts',
    // The page (`/preview/primitives/oklab-color`) and the card draw the same view.
    page: ['page.tsx', 'demo/palette-view.ts', 'demo/picture.ts', 'demo/palette.wgsl'],
    tests: ['oklab-color.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      title: 'A perceptual color space for image processing',
      authors: ['Björn Ottosson'],
      year: 2020,
      url: 'https://bottosson.github.io/posts/oklab/',
      note: 'The matrices are the post\'s pair for linear sRGB, and its printed inverses (a round trip is exact to about 2e-7). Its XYZ test vectors are checked through linear sRGB in `oklab-color.test.ts`.',
    },
  ],
  derivation: {
    equations: [
      'lms = M1 rgb, rgb linear sRGB (D65)',
      "lms' = cbrt(lms), odd: cbrt(-x) = -cbrt(x), cbrt(0) = 0",
      "(L, a, b) = M2 lms'",
      "lms' = M2^-1 (L, a, b), lms = lms'^3, rgb = M1^-1 lms",
      'C = sqrt(a^2 + b^2), h = atan2(b, a) in radians, (-pi, pi], h = 0 when a = b = 0',
      'a = C cos h, b = C sin h',
      'oklabMix(x, y, t) = rgb((1 - t) Lab(x) + t Lab(y))',
      'sRGB transfer (IEC 61966-2-1): linear = e / 12.92 for e <= 0.04045, else ((e + 0.055) / 1.055)^2.4; odd outside 0..1',
    ],
    note: 'M1, M2 and their inverses are the 10-decimal matrices of the source; `oklab-color.wgsl` has them as rows. The odd cube root extends the conversion to colours outside the sRGB gamut (negative components), as the source\'s own code does with cbrtf.',
  },
  licence: 'MIT',
  provenance:
    'Written by a repository agent for wave 1 of registry/ROADMAP.md on 2026-12-12: contract first, the TypeScript twin from the contract, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Oklab, Ottosson, perceptual colour space (Google Patents, Justia)',
        result: 'none found claiming it; US12020306B1 and US11869408B2 only use it as one colour space among many',
      },
    ],
    copied: [
      {
        what: 'The conversion matrices M1, M2 and their inverses',
        licence: 'public domain, or MIT where that is not possible (the author\'s statement); used under MIT',
        url: 'https://bottosson.github.io/posts/oklab/',
        notice: 'Copyright (c) 2020 Björn Ottosson (full MIT text in the headers of oklab-color.wgsl and oklab-color.ts)',
      },
    ],
  },
  // Functions only, no pass of its own; the page's picture runs 18 bisection steps per pixel and is
  // not a measure of the item. Not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
