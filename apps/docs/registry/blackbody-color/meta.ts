import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'blackbody-color',
  title: 'Blackbody color',
  category: 'shading',
  kind: 'primitive',
  description: 'The colour and brightness of anything hot enough to glow, from embers at 900 K to stars at 20,000 K.',
  dependencies: [],
  files: {
    wgsl: 'blackbody-color.wgsl',
    typescript: 'blackbody-color.ts',
    page: ['page.tsx', 'demo/view.ts', 'demo/view.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl', 'reference.ts'],
  },
  sources: [{ title: 'Simple Analytic Approximations to the CIE XYZ Color Matching Functions', authors: ['Chris Wyman', 'Peter-Pike Sloan', 'Peter Shirley'], year: 2013, url: 'https://jcgt.org/published/0002/02/01/', term: 'the observer behind the fit' }],
  derivation: {
    equations: [
      'XYZ(T) = ∫ B(λ, T) x̄ȳz̄(λ) dλ, 360 to 830 nm; rgb = M_709 XYZ / Y',
      'log2 Y(T) = p3(1000/T) − log2(exp(c2 / (0.56 µm · T)) − 1), p3 a cubic',
      'r, g, b(T) = polynomials of degree 6, 5, 5 in 1000/T, clipped at 0',
    ],
    note: 'Least-squares fits over 700 to 20000 K, evenly spaced in 1/T. 2000 K is 59.8 times as bright as 1500 K.',
  },
  licence: 'MIT',
  provenance: 'Original fit to Planck’s law. The integrator that checks it reads the observer from thin-film-iridescence, which carries its notice.',
  frameMs: null, // Inline functions, no pass.
} as const satisfies PrimitiveItemMeta;
