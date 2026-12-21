import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'anisotropic-kuwahara',
  title: 'Anisotropic Kuwahara',
  kind: 'primitive',
  category: 'post',
  description: 'Flatten fine detail into patches of colour that follow image edges. Includes RGB structure tensor and edge direction helpers.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'anisotropic-kuwahara.wgsl',
    typescript: 'anisotropic-kuwahara.ts',
    passes: ['passes/tensor.wgsl', 'passes/smooth.wgsl', 'passes/orientation.wgsl', 'passes/filter.wgsl'],
    demo: ['demo/picture.ts', 'demo/scene.wgsl', 'demo/render.ts'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [{
    title: 'Image and Video Abstraction by Anisotropic Kuwahara Filtering',
    authors: ['Jan Eric Kyprianidis', 'Henry Kang', 'Jürgen Döllner'],
    venue: 'Pacific Graphics',
    year: 2009,
    url: 'https://www.kyprianidis.com/p/pg2009/',
    doi: '10.1111/j.1467-8659.2009.01574.x',
  }],
  derivation: {
    equations: [
      'RGB Sobel derivatives in byte units, x right and y down: (E,F,G) = (dx·dx, dx·dy, dy·dy), smoothed at σ=2 px over ±6 px.',
      'A = hypot(E−G, 2F)/(E+G), zero for zero trace. Unit tangent t is the minor eigenvector; (1,0,0) maps to (0,1,1).',
      'Disc coordinates q = (dot(offset,t)/(1+A), dot(offset,perp(t))·(1+A))/radius. Keep |q| ≤ 1.',
      'Eqs. 1–2: Kᵢ = (sectorᵢ ∗ Gaussian(σ=1/6)) exp(−2|q|²), tabulated in unit-disc coordinates.',
      'Eqs. 3–4: each Kᵢ gives a weighted mean m and total RGB variance V. Blend means with weights 1/(1+V⁴) in byte units.',
    ],
    note: 'Five passes including separable smoothing. Two rgba16float intermediates (16 bytes/pixel) and a 65×65 RGBA8 table per sector count used. Interpolate square roots of weights to retain small tails.',
  },
  licence: 'MIT',
  provenance: 'Written from sections 3 and 4 of the paper. No code from the GPL-3.0 gpuakf or polyakf implementations.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-13',
    patents: [
      { searched: 'US and Europe: Kyprianidis, Kang, Döllner, Hasso-Plattner-Institut, anisotropic or generalised Kuwahara', result: 'None found.' },
      {
        searched: 'Structure tensor flow field followed by bilateral or Kuwahara filtering',
        result: 'CN102800063B lapsed for unpaid fees on 2025-07-04.',
        url: 'https://patents.google.com/patent/CN102800063B/en',
      },
    ],
    copied: [],
  },
  // Apple M5 Max, 2026-12-16, 1280×720 split demo, 6 px / 8 sectors.
  // Median encode-to-settled wall time for 61 frames after 10 warmups, not GPU timestamps.
  frameMs: 11.813,
} as const satisfies PrimitiveItemMeta;
