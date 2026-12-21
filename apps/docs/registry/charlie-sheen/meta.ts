import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the Charlie sheen primitive. */
export const meta = {
  slug: 'charlie-sheen',
  title: 'Charlie sheen',
  kind: 'primitive',
  category: 'shading',
  description:
    'A sheen lobe for cloth and velvet: the soft rim of light that fabric fibres catch at grazing angles. WGSL functions for the Charlie distribution, its Smith visibility and the dimming of the layer below, plus a table of Smith Lambda and the sheen albedo that the item computes itself, its upload, and CPU twins of every function.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'charlie-sheen.wgsl',
    typescript: 'charlie-sheen.ts',
    // The page (`/preview/primitives/charlie-sheen`) and the card draw the same view.
    page: ['page.tsx', 'demo/spheres-view.ts', 'demo/picture.ts', 'demo/cloth.wgsl'],
    tests: ['charlie-sheen.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'The Charlie sheen distribution and its use with a microfacet visibility',
      title: 'Production Friendly Microfacet Sheen BRDF',
      authors: ['Alejandro Conty Estevez', 'Christopher Kulla'],
      year: 2017,
      venue: 'Sheen supplemental of the SIGGRAPH 2017 course Physically Based Shading in Theory and Practice',
      url: 'https://blog.selfshadow.com/publications/s2017-shading-course/',
    },
    {
      term: 'Smith Lambda by projected area, height-correlated G2',
      title: 'Understanding the Masking-Shadowing Function in Microfacet-Based BRDFs',
      authors: ['Eric Heitz'],
      year: 2014,
      venue: 'Journal of Computer Graphics Techniques 3(2)',
      url: 'https://jcgt.org/published/0003/02/03/',
    },
  ],
  derivation: {
    equations: [
      'D = (2 + 1 / alpha) sin(theta_h)^(1 / alpha) / (2 pi), alpha kept above 0.01',
      'Lambda(mu) = (1 / mu) integral max(0, w.m) D(m) dm - 1 (midpoint rule, steps x 2 steps)',
      'Vis = 1 / ((1 + Lambda(nv) + Lambda(nl)) 4 nv nl)',
      'E(mu) = integral D Vis nl dw_l; base scale = 1 - max(sheenColor) E(nv)',
    ],
    note: 'The supplemental fits Lambda and the albedo with formulas whose coefficients state no licence. This item uses neither: Lambda is the Smith projected-area integral of the distribution, computed by the item, and the albedo the integral of the resulting BRDF. The published Lambda fit approximates this Smith Lambda within about 4% at alpha 1 and about 15% at alpha 0.25 (measured by the review); it is not used because its coefficients state no licence. The supplemental\'s terminator softening is not included.',
  },
  licence: 'MIT',
  provenance:
    'Written by the repository agents on 2026-12-12 for wave 2 of registry/ROADMAP.md, from the supplemental\'s distribution and Heitz 2014\'s Smith relations: contract first, the CPU twins and the integration checks from the contract, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'Imageworks, Estevez, sheen microfacet BRDF (Google Patents)', result: 'none found' }],
    copied: [],
  },
  // Functions only, no pass of its own; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
