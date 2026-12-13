import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the multiple-scattering energy compensation primitive. */
export const meta = {
  slug: 'multiscatter-energy-compensation',
  title: 'Multiple-scattering energy compensation',
  kind: 'primitive',
  category: 'shading',
  description:
    'Rough metals that keep their brightness: the energy single-scattering GGX loses between microfacets, added back as a second, energy-preserving lobe with its own Fresnel colour, for direct light and for split-sum image-based light. WGSL functions with no uniforms, the average-albedo integral and its CPU table, and CPU twins of every function.',
  dependencies: [],
  uses: ['split-sum-ibl'],
  files: {
    wgsl: 'multiscatter-energy-compensation.wgsl',
    typescript: 'multiscatter-energy-compensation.ts',
    // The page (`/preview/primitives/multiscatter-energy-compensation`) and the card draw the same view.
    page: ['page.tsx', 'demo/spheres-view.ts', 'demo/picture.ts', 'demo/spheres.wgsl'],
    tests: ['multiscatter-energy-compensation.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'The multiple-scattering lobe f_ms, E_avg and the Fresnel term F_ms',
      title: 'Revisiting Physically Based Shading at Imageworks',
      authors: ['Christopher Kulla', 'Alejandro Conty'],
      year: 2017,
      venue: 'SIGGRAPH 2017 course: Physically Based Shading in Theory and Practice',
      url: 'https://blog.selfshadow.com/publications/s2017-shading-course/',
    },
  ],
  derivation: {
    equations: [
      'E(mu) = A + B of splitSumDfg (single-scattering GGX albedo with F = 1)',
      'E_avg = 2 integral_0^1 E(mu) mu dmu (midpoint rule)',
      'f_ms(mu_o, mu_i) = (1 - E(mu_o)) (1 - E(mu_i)) / (pi (1 - E_avg))',
      'F_avg = f0 + (1 - f0) / 21 (Schlick), F_ms = F_avg^2 E_avg / (1 - F_avg (1 - E_avg))',
      'integral f_ms cos dw_i = 1 - E(mu_o); image-based: specular = prefiltered (f0 A + B + F_ms (1 - E(mu_o)))',
    ],
    note: 'The roadmap proposed multiscatterCompensation(dfg, f0); the Fresnel term of the course needs E_avg, so the function takes it as a third argument (a table over roughness, computed by the item, not copied). For image-based light the bounced energy is assumed to come from the same prefiltered lobe. The CPU test checks the white furnace by integrating the lobe, not by its closed form.',
  },
  licence: 'MIT',
  provenance:
    'Written by the repository agents on 2026-12-12 for wave 2 of registry/ROADMAP.md, from the course notes, against the frozen splitSumDfg of split-sum-ibl: contract first, the CPU twins and the furnace test from the contract, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'multiple scattering energy compensation microfacet, searched with split-sum-ibl (Google Patents)', result: 'none found' }],
    copied: [],
  },
  // Functions only, no pass of its own; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
