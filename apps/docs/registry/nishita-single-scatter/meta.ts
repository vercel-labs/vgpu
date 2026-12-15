import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'nishita-single-scatter',
  title: 'Nishita single scattering',
  kind: 'primitive',
  category: 'sky',
  description: 'Trace sunlight through a spherical atmosphere from orbit or inside the air. A binding-free WGSL integral and a TypeScript reference return linear RGB without lookup tables.',
  dependencies: [],
  files: {
    wgsl: 'nishita-single-scatter.wgsl',
    typescript: 'nishita-single-scatter.ts',
    demo: ['demo/render.ts'],
    page: ['page.tsx', 'demo/view.ts', 'demo/picture.ts', 'demo/limb.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{
    title: 'Display of the Earth Taking into Account Atmospheric Scattering',
    authors: ['Tomoyuki Nishita', 'Takao Sirai', 'Katsumi Tadamura', 'Eihachiro Nakamae'],
    year: 1993,
    venue: 'SIGGRAPH',
    url: 'http://nishitalab.org/user/nis/cdrom/sig93_nis.pdf',
  }],
  derivation: {
    equations: [
      'Eq. 2: rho_i = exp(-(length(p) - ground) / H_i), i = air, aerosol. Planet centred at zero, distances in km.',
      'Eqs. 1, 5: c = dot(view, sun), P_R = 3(1+c²)/(16π), P_M = P_R 2(1-g²)/((2+g²)(1+g²-2gc)^(3/2)).',
      'Eqs. 4, 6–8: tau = sum_i beta_i integral rho_i ds over both paths; L = integral exp(-tau) sum_i beta_i rho_i P_i ds along the visible sunlit ray.',
    ],
    note: 'Midpoint segments on both paths instead of shell sampling and a lookup table. Unit solar irradiance, RGB coefficients, grey aerosols with no absorption. No surface reflection or multiple scattering.',
  },
  licence: 'MIT',
  provenance: 'Original implementation from section 4 of the paper. The CPU integrates in signed chord coordinates; WGSL samples Cartesian positions.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-15',
    patents: [{ searched: 'Registry roadmap screening for Nishita single scattering', result: 'Not searched separately (1993 publication).' }],
    copied: [],
  },
  // M5 Max, Metal, 960×540 demo including presentation, 32×16 steps. Median wall time
  // through gpu.settled() over 120 frames after 10 warmups (demo/render.ts, 2026-12-15).
  frameMs: 2.007 as number | null,
} as const satisfies PrimitiveItemMeta;
