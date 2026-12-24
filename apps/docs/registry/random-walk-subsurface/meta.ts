import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'random-walk-subsurface',
  title: 'Random walk subsurface scattering',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'Light that enters wax, skin or marble, bounces around inside and comes out somewhere else. For path tracers: you trace the rays, it decides where they go.',
  dependencies: [],
  uses: ['ray-primitive-intersections', 'pcg-hash'],
  files: {
    wgsl: 'random-walk-subsurface.wgsl',
    typescript: 'random-walk-subsurface.ts',
    page: ['page.tsx', 'demo/view.ts', 'demo/balls.wgsl', 'demo/view.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts', 'probe.wgsl'],
  },
  sources: [
    {
      term: 'following light through the volume, with distances drawn per colour channel',
      title: 'Practical and Controllable Subsurface Scattering for Production Path Tracing',
      authors: ['Matt Jen-Yuan Chiang', 'Peter Kutz', 'Brent Burley'],
      year: 2016,
      venue: 'SIGGRAPH Talks',
      url: 'https://media.disneyanimation.com/uploads/production/publication_asset/153/asset/siggraph2016SSS.pdf',
    },
    {
      term: 'the colour a medium shows, from the H function',
      title: 'Radiative Transfer',
      authors: ['Subrahmanyan Chandrasekhar'],
      year: 1950,
      venue: 'Oxford University Press, chapter V',
    },
    {
      term: 'the angle of a bounce',
      title: 'Diffuse radiation in the Galaxy',
      authors: ['Louis G. Henyey', 'Jesse L. Greenstein'],
      year: 1941,
      venue: 'The Astrophysical Journal 93',
      doi: '10.1086/144246',
    },
  ],
  derivation: {
    equations: [
      't = −ln(1 − u) / σ of a channel drawn with odds w ∝ throughput · albedo; throughput *= albedo σ exp(−σt) / Σ w σ exp(−σt), or exp(−σd) / Σ w exp(−σd) at the surface',
      '1 / H(μ) = √(1 − α) + (α / 2) ∫₀¹ ν H(ν) / (μ + ν) dν; colour = 1 − 2 √(1 − α) ∫₀¹ μ H(μ) dμ, solved for α by bisection',
      'cos θ = (1 + g² − ((1 − g²) / (1 + g − 2 g u))²) / 2g',
    ],
    note: 'The surface is diffuse and does not reflect inwards. With g ≠ 0 the similarity relation keeps the colour to within 0.03. By hand: albedo 1 shows white, albedo 0 black; an albedo of 0.8 shows 0.342.',
  },
  licence: 'MIT',
  provenance:
    'Original implementation from the equations. The curve fits of the 2016 talk are not used: the colour is solved exactly. No third-party code or tables.',
  frameMs: null,
  thumb: { warmupFrames: 96 },
} as const satisfies PrimitiveItemMeta;
