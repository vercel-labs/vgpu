import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'bruneton-precomputed-scattering',
  title: 'Precomputed atmospheric scattering',
  kind: 'primitive',
  category: 'sky',
  description:
    'Look through the atmosphere from the surface or from orbit. Precompute up to four scattering orders once, then move the camera and sun freely.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'bruneton.wgsl',
    typescript: 'bruneton.ts',
    passes: [
      'passes/transmission.wgsl',
      'passes/single.wgsl',
      'passes/zero.wgsl',
      'passes/density.wgsl',
      'passes/integrate.wgsl',
      'passes/irradiance.wgsl',
    ],
    page: ['page.tsx', 'demo/picture.ts', 'demo/view.wgsl'],
    tests: ['reference.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Precomputed Atmospheric Scattering',
      authors: ['Eric Bruneton', 'Fabrice Neyret'],
      year: 2008,
      doi: '10.1111/j.1467-8659.2008.01245.x',
    },
    {
      title: 'Precomputed atmospheric scattering: a new implementation',
      authors: ['Eric Bruneton'],
      year: 2017,
      url: 'https://ebruneton.github.io/precomputed_atmospheric_scattering/',
    },
  ],
  derivation: {
    equations: [
      'T = exp(-integral of molecular, aerosol and triangular ozone extinction along a chord in km).',
      'At each sample, multiply the molecular and aerosol densities by the phase functions at dot(view, sun) and by T to the sun and eye. Store the phase-free terms separately.',
      'L(n) = L(1) + integral T integral phase times scattering times incoming L(n-1), with Lambertian ground albedo E(n-2)/pi. E integrates the cosine-weighted upper hemisphere.',
      'Interpolate over sqrt(height), horizon-split view cosine, signed square root of solar cosine and relative azimuth. Segment light is L(start) - T L(end).',
    ],
  },
  licence: 'MIT; the Earth defaults, the solar radius, the ozone layer and the table sizes follow Eric Bruneton\'s 2017 implementation, BSD-3-Clause, with its notice in bruneton.ts and bruneton.wgsl',
  provenance:
    'Independent implementation of the transport equations and atlas mapping. Earth parameters, solar disc radius, selected texture dimensions, horizon visibility and the tilted-sky approximation follow Eric Bruneton’s 2017 demo. Only numerical settings and formulas were used, not source code or tabulated spectra.',
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Bruneton and Neyret precomputed atmospheric scattering',
        result: 'No claim found on the method. WO2018227305A1 and CN109783862B use or extend it.',
      },
    ],
    copied: [
      {
        what: 'Earth defaults: RGB scattering and ozone absorption at 680/550/440 nm, 6360/6420 km radii, 8/1.2 km scale heights, 25 ± 15 km ozone, Mie extinction and albedo, g = 0.8, ground albedo 0.1, solar radius 0.004675 rad (values only).',
        licence: 'BSD-3-Clause',
        url: 'https://github.com/ebruneton/precomputed_atmospheric_scattering/blob/34f14e745cff948f4ca3157d1b62a445ffa7286f/atmosphere/demo/demo.cc',
        notice: 'Copyright (c) 2017 Eric Bruneton. All rights reserved. (full BSD-3-Clause text in the headers of bruneton.ts and bruneton.wgsl)',
      },
      {
        what: 'Transmission 256 × 64, irradiance 64 × 16, 32 solar and 8 angular samples (dimensions only; our view and altitude counts and angle mapping differ).',
        licence: 'BSD-3-Clause',
        url: 'https://github.com/ebruneton/precomputed_atmospheric_scattering/blob/34f14e745cff948f4ca3157d1b62a445ffa7286f/atmosphere/constants.h',
        notice: 'Copyright (c) 2017 Eric Bruneton. All rights reserved. (full BSD-3-Clause text in the headers of bruneton.ts and bruneton.wgsl)',
      },
    ],
  },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
