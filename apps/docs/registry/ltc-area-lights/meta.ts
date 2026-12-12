import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the linearly-transformed-cosine area lights primitive. */
export const meta = {
  slug: 'ltc-area-lights',
  title: 'LTC area lights',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Rectangle and polygon lights on GGX surfaces with correct soft highlights and no noise, by linearly transformed cosines: WGSL functions that integrate a light polygon after the fitted transform, the fitted tables of the authors (with their notice) and their upload, and CPU twins of every function.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'ltc-area-lights.wgsl',
    // ltc-tables.ts (the authors' tables, with their notice) has no role and is installed with the item.
    typescript: 'ltc-area-lights.ts',
    // The page (`/preview/primitives/ltc-area-lights`) and the card draw the same view.
    page: ['page.tsx', 'demo/spheres-view.ts', 'demo/picture.ts', 'demo/studio.wgsl'],
    tests: ['ltc-area-lights.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'Linearly transformed cosines, the polygon integral and the fitted GGX tables',
      title: 'Real-Time Polygonal-Light Shading with Linearly Transformed Cosines',
      authors: ['Eric Heitz', 'Jonathan Dupuy', 'Stephen Hill', 'David Neubelt'],
      year: 2016,
      venue: 'ACM Transactions on Graphics 35(4), SIGGRAPH 2016',
      url: 'https://eheitzresearch.wordpress.com/415-2/',
    },
  ],
  derivation: {
    equations: [
      'T1 = normalize(V - N (V.N)), T2 = N x T1; local = (T1.x, T2.x, N.x) for x = p_i - P',
      'L_i = Minv local_i; Minv columns (t1.x, 0, t1.y), (0, 1, 0), (t1.z, 0, t1.w); uv = (roughness, sqrt(1 - nv)) (63/64) + 0.5/64',
      'clip L_i against z = 0; E = -(1 / 2 pi) sum acos(l_i . l_j) ((l_i x l_j) / |l_i x l_j|).z, l = L / |L|',
      'radiance = L_light (albedo E_identity + (f0 t2.x + (1 - f0) t2.y) E_Minv)',
    ],
    note: 'Written from the paper; the tables are the authors\' fit, copied with their notice. The edge angle is computed as 2 atan(|a - b| / |a + b|), exact for unit vectors and stable in f32, and the polygon is clipped to the horizon, so the sphere form-factor channel of the amplitude table is shipped but not used. The fit is within 7% of GGX where the lobe reaches the light (views up to 60 degrees) and 24 to 77% too dark at grazing views for roughness 0.4 or less (measured by the tests). Line and disc lights (a later paper by Heitz and Hill) are not included.',
  },
  licence: 'MIT, except ltc-tables.ts: BSD-style licence of selfshadow/ltc_code, copyright 2017 Heitz, Dupuy, Hill, Neubelt (notice in the file)',
  provenance:
    'Written by the repository agents on 2026-12-12 for wave 2 of registry/ROADMAP.md, from the paper, with the authors\' fitted tables converted from fit/results/ltc.js of selfshadow/ltc_code to half floats (the precision of their own DDS files): contract first, the CPU twins and the closed-form and quadrature checks from the contract, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [{ searched: 'Heitz, Unity, linearly transformed cosines (Google Patents)', result: 'none found in one search; the authors\' employer at the time files rendering patents' }],
    copied: [
      {
        what: 'the two 64 x 64 fitted LTC tables for GGX (ltc-tables.ts)',
        licence: 'BSD-style, with a request to cite the paper',
        url: 'https://github.com/selfshadow/ltc_code/blob/master/LICENSE',
        notice: 'Copyright (c) 2017, Eric Heitz, Jonathan Dupuy, Stephen Hill and David Neubelt. All rights reserved. (full text in the header of ltc-tables.ts)',
      },
    ],
  },
  // Functions only, no pass of its own; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
