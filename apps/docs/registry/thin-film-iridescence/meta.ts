import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the thin-film iridescence primitive. */
export const meta = {
  slug: 'thin-film-iridescence',
  title: 'Thin-film iridescence',
  kind: 'primitive',
  category: 'shading',
  description:
    'Soap-bubble, oil and anodised-metal colours from a thin transparent layer over a surface: the two-interface interference of the light reflected by the film, for dielectric and metal bases, integrated over the visible spectrum into an RGB Fresnel term that replaces Schlick in a specular. WGSL functions with no uniforms, and CPU twins of every function.',
  dependencies: [],
  files: {
    wgsl: 'thin-film-iridescence.wgsl',
    typescript: 'thin-film-iridescence.ts',
    // The page (`/preview/primitives/thin-film-iridescence`) and the card draw the same view.
    page: ['page.tsx', 'demo/spheres-view.ts', 'demo/picture.ts', 'demo/spheres.wgsl'],
    tests: ['thin-film-iridescence.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'The air / film / base stack: two-interface Airy summation with polarised, complex Fresnel amplitudes',
      title: 'A Practical Extension to Microfacet Theory for the Modeling of Varying Iridescence',
      authors: ['Laurent Belcour', 'Pascal Barla'],
      year: 2017,
      venue: 'ACM Transactions on Graphics 36(4), SIGGRAPH 2017',
      url: 'https://belcour.github.io/blog/research/publication/2017/05/01/brdf-thin-film.html',
    },
    {
      term: 'The CIE 1931 colour matching functions (multi-lobe analytic fit, equation 2)',
      title: 'Simple Analytic Approximations to the CIE XYZ Color Matching Functions',
      authors: ['Chris Wyman', 'Peter-Pike Sloan', 'Peter Shirley'],
      year: 2013,
      venue: 'Journal of Computer Graphics Techniques 2(2)',
      url: 'https://jcgt.org/published/0002/02/01/',
    },
  ],
  derivation: {
    equations: [
      'r_s = (n_i c_i - n_j c_j) / (n_i c_i + n_j c_j), r_p = (n_j c_i - n_i c_j) / (n_j c_i + n_i c_j), complex n and c',
      'cos(theta_film) = sqrt(1 - sin^2(theta) / etaFilm^2); cos(theta_base) = sqrt(1 - (etaFilm / n_base)^2 sin^2(theta_film)), complex',
      'delta = 4 pi etaFilm thickness cos(theta_film) / lambda',
      'r = (r12 + r23 e^(i delta)) / (1 + r12 r23 e^(i delta)), R(lambda) = (|r_s|^2 + |r_p|^2) / 2',
      'rgb = M sum R(lambda) cmf(lambda) / M sum cmf(lambda), 32 midpoint wavelengths over 380..780 nm, M = XYZ to linear sRGB',
    ],
    note: 'Written from the paper; its supplemental code states no licence and is not used. The paper integrates over the spectrum in Fourier space with Gaussian fits of the colour matching functions, which removes wavelength aliasing for thick films; this item samples 32 wavelengths instead, exact for films up to about 1500 nm and aliased beyond. The colour matching functions are the published analytic fit of Wyman, Sloan and Shirley (the equation, cited, not code).',
  },
  licence: 'MIT',
  provenance:
    'Written by the repository agents on 2026-12-12 for wave 2 of registry/ROADMAP.md, from the paper: contract first, the CPU twins with a complex type and the optics identities (quarter-wave cancellation, soap-film peak, conductor limit) from the contract, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'Belcour, Barla, thin-film microfacet BRDF, iridescence rendering (Google Patents)', result: 'none found' }],
    copied: [
      {
        what: 'the 24 coefficients of the analytic colour matching function fit (equation 2 of Wyman, Sloan, Shirley 2013), in thin-film-iridescence.wgsl and .ts',
        licence: 'published equation; the paper is CC BY-ND 3.0 (JCGT); cited in both files',
        url: 'https://jcgt.org/published/0002/02/01/',
      },
    ],
  },
  // Functions only, no pass of its own; 32 wavelengths per call. Not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
