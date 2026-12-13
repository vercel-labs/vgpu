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
  licence: 'MIT',
  provenance:
    'Independent quadrature from the transport equations, with separate aerosol RGB and ozone absorption. No third-party implementation or tables copied.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Bruneton and Neyret precomputed atmospheric scattering',
        result: 'No claim found on the method. WO2018227305A1 and CN109783862B use or extend it.',
      },
    ],
    copied: [],
  },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
