import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the spherical-harmonics irradiance primitive. */
export const meta = {
  slug: 'sh-irradiance',
  title: 'Spherical harmonics irradiance',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Diffuse light from an environment in nine numbers per colour: a compute pass that projects an equirectangular environment onto the spherical harmonics up to band 2, and WGSL functions that turn those nine coefficients into the irradiance for any normal, for ambient light and light probes. Functions with no uniforms, the pass and its TypeScript factory, and CPU twins of every function.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'sh-irradiance.wgsl',
    passes: ['passes/sh-project.wgsl'],
    typescript: 'sh-irradiance.ts',
    // The page (`/preview/primitives/sh-irradiance`) and the card draw the same view.
    page: ['page.tsx', 'demo/spheres-view.ts', 'demo/picture.ts', 'demo/spheres.wgsl', 'demo/studio.wgsl'],
    tests: ['sh-irradiance.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'Irradiance from nine spherical-harmonic coefficients (equations 7, 8, 12, 13)',
      title: 'An Efficient Representation for Irradiance Environment Maps',
      authors: ['Ravi Ramamoorthi', 'Pat Hanrahan'],
      year: 2001,
      venue: 'SIGGRAPH 2001',
      url: 'https://cseweb.ucsd.edu/~ravir/papers/envmap/envmap.pdf',
    },
  ],
  derivation: {
    equations: [
      'Y00 = sqrt(1 / 4pi); Y1-1, Y10, Y11 = sqrt(3 / 4pi) (y, z, x); Y2-2, Y2-1, Y21 = sqrt(15 / 4pi) (xy, yz, xz); Y20 = sqrt(5 / 16pi) (3z^2 - 1); Y22 = sqrt(15 / 16pi) (x^2 - y^2); index l (l + 1) + m',
      'L_lm = integral over the sphere of L(w) Y_lm(w) dw',
      'E(n) = sum A_l L_lm Y_lm(n), A_0 = pi, A_1 = 2 pi / 3, A_2 = pi / 4',
      'E(n) = c1 L22 (x^2 - y^2) + c3 L20 z^2 + c4 L00 - c5 L20 + 2 c1 (L2-2 xy + L21 xz + L2-1 yz) + 2 c2 (L11 x + L1-1 y + L10 z); c1 = 0.429043, c2 = 0.511664, c3 = 0.743125, c4 = 0.886227, c5 = 0.247708',
      'equirectangular: theta = pi v, phi = 2 pi (u - 0.5), d = (sin theta sin phi, cos theta, -sin theta cos phi); texel solid angle (2 pi / W)(cos theta0 - cos theta1)',
    ],
    note: 'The shader evaluates the expanded equation 13 with the constants derived in double precision; the CPU twin sums A_l L_lm Y_lm with the closed-form basis, so the GPU test compares two different forms of the same irradiance. The projection pass uses the texel centre for the direction and the exact band area for the solid angle, as shProjectCpu does.',
  },
  licence: 'MIT',
  provenance:
    'Written by the repository agents on 2026-12-12 for wave 2 of registry/ROADMAP.md, from the paper: contract first, the CPU twins and the paper identities (orthonormal basis, exact irradiance for a band-2 environment) from the contract, then the WGSL and the projection pass, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Ramamoorthi, Hanrahan, spherical harmonics irradiance (Google Patents)',
        result:
          'none found claiming it; US7262770B2 (precomputed radiance transfer, filed 2002) cites the paper and covers transfer, not irradiance',
        url: 'https://patents.google.com/patent/US7262770B2/en',
      },
    ],
    copied: [],
  },
  // One compute pass per projection, one workgroup; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
