import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the Hosek-Wilkie sky primitive. */
export const meta = {
  slug: 'hosek-wilkie-sky',
  title: 'Hosek-Wilkie sky',
  kind: 'primitive',
  category: 'sky',
  description:
    'A clear daytime sky from a formula fitted to simulated measurements: the colour of the sky in any direction for a sun from the horizon to the zenith, a haze (turbidity 1 to 10) and a ground albedo, in linear sRGB. No passes or textures: the state is built on the CPU from the authors\' coefficient tables (3-clause BSD, notice kept) and the sky is one formula per pixel. A second sky to compare with sky-view-lut.',
  dependencies: [],
  files: {
    wgsl: 'hosek-wilkie-sky.wgsl',
    typescript: 'hosek-wilkie-sky.ts',
    // The page (`/preview/primitives/hosek-wilkie-sky`) and the card draw the same view.
    page: ['page.tsx', 'demo/compare-view.ts', 'demo/compare.wgsl'],
    tests: ['hosek-wilkie-sky.test.ts', 'gpu.test.ts', 'compare.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'The sky model (eq. 9) and its fitted RGB coefficients',
      title: 'An Analytic Model for Full Spectral Sky-Dome Radiance',
      authors: ['Lukas Hosek', 'Alexander Wilkie'],
      year: 2012,
      venue: 'ACM Transactions on Graphics 31(4), SIGGRAPH 2012',
      doi: 'https://doi.org/10.1145/2185520.2185591',
      url: 'https://cgg.mff.cuni.cz/projects/SkylightModelling/',
    },
    {
      term: 'The coefficient tables (RGB, version 1.4a), copied unchanged',
      title: 'Sample implementation of the Hosek-Wilkie skylight model, version 1.4a',
      authors: ['Lukas Hosek', 'Alexander Wilkie'],
      year: 2013,
      url: 'https://cgg.mff.cuni.cz/projects/SkylightModelling/',
      note: 'Only ArHosekSkyModelData_RGB.h is used, as data. The solar radiance function of the 2013 CG&A paper is spectral only in that release, so the RGB item has no sun disc.',
    },
  ],
  derivation: {
    equations: [
      'F(theta, gamma) = (1 + A exp(B / (cos theta + 0.01))) (C + D exp(E gamma) + F cos^2 gamma + G chi(H, gamma) + I sqrt(cos theta))',
      'chi(H, gamma) = (1 + cos^2 gamma) / (1 + H^2 - 2 H cos gamma)^(3/2)',
      'L(theta, gamma) = max(F(theta, gamma) L_M, 0), per channel, linear sRGB primaries',
      'theta = angle to the zenith (y up), cos theta = max(direction.y, 0); gamma = atan2(|d x s|, d . s), the angle to the sun',
      'each of A..I and L_M: quintic Bezier of its 6 control points at x = (sunElevation / (pi / 2))^(1/3), sunElevation = asin(max(sun.y, 0))',
      'then linear in turbidity between floor(T) and floor(T) + 1 (T = 10 uses 10 alone) and linear in albedo between 0 and 1, per channel',
    ],
    note: 'The authors\' table order is A, B, C, D, E, F, G, I, H: index 7 multiplies sqrt(cos theta) and index 8 is the anisotropy H. The fit dips below zero near the horizon, away from a sun under about 10 degrees (1446 of 7.6 million samples of a dense grid over the fitted range, down to -0.39 at turbidity 10, albedo 0, sun at 5 degrees); the radiance functions clamp at 0, `hosekWilkieSkyDistribution` does not. F sums terms that cancel (C = -41.0 and D = 41.2 in the blue channel at turbidity 1), so its f32 error follows the size of the terms rather than of the result. The authors\' C implementation was not run here: the worked values are computed by hand from the first and last rows of the tables.',
  },
  licence: 'MIT; the coefficient tables in hosek-wilkie-sky-data.ts are 3-clause BSD, (c) 2012-2013 Lukas Hosek and Alexander Wilkie, with their notice in that file',
  provenance:
    'Written for this repository on 2026-12-12: the tables converted from the authors\' header file unchanged (numbers only, with their notice), the state builder and the CPU twins written from the paper\'s equations and the interpolation the tables are made for, then the WGSL, compared on a native adapter by `gpu.test.ts`.',
  // The item has no pass of its own: one formula per pixel inside the caller's shader.
  frameMs: null as number | null,
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [{ searched: 'Hosek, Wilkie, analytic sky-dome radiance model', result: 'none found claiming it' }],
    copied: [
      {
        what: 'Fitted RGB coefficient and radiance tables (ArHosekSkyModelData_RGB.h, version 1.4a)',
        licence: '3-clause BSD',
        url: 'https://cgg.mff.cuni.cz/projects/SkylightModelling/',
        notice: 'Copyright (c) 2012 - 2013, Lukas Hosek and Alexander Wilkie. All rights reserved. (full notice in hosek-wilkie-sky-data.ts)',
      },
    ],
  },
} as const satisfies PrimitiveItemMeta;
