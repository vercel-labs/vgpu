import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the GGX microfacet BRDF primitive. */
export const meta = {
  slug: 'ggx-microfacet-brdf',
  title: 'GGX microfacet BRDF',
  kind: 'primitive',
  category: 'shading',
  description:
    'The terms of a physically based BRDF: the GGX distribution (isotropic and anisotropic), height-correlated Smith visibility and masking, Schlick Fresnel, Burley diffuse, and the isotropic and anisotropic specular they make together. WGSL functions with no uniforms, plus the same functions in TypeScript. Extracted from microfacet-water, which now uses it.',
  dependencies: [],
  files: {
    wgsl: 'ggx-microfacet-brdf.wgsl',
    typescript: 'ggx-microfacet-brdf.ts',
    // The page (`/preview/primitives/ggx-microfacet-brdf`) and the card draw the same view.
    page: ['page.tsx', 'demo/spheres-view.ts', 'demo/picture.ts', 'demo/spheres.wgsl'],
    tests: ['ggx-microfacet-brdf.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'GGX distribution D and the microfacet BRDF',
      title: 'Microfacet Models for Refraction through Rough Surfaces',
      authors: ['Bruce Walter', 'Stephen R. Marschner', 'Hongsong Li', 'Kenneth E. Torrance'],
      year: 2007,
      venue: 'Eurographics Symposium on Rendering',
      doi: 'https://doi.org/10.2312/EGWR/EGSR07/195-206',
    },
    {
      term: 'Height-correlated Smith masking-shadowing G2, G1, and the anisotropic forms',
      title: 'Understanding the Masking-Shadowing Function in Microfacet-Based BRDFs',
      authors: ['Eric Heitz'],
      year: 2014,
      venue: 'Journal of Computer Graphics Techniques 3(2)',
      url: 'https://jcgt.org/published/0003/02/03/',
    },
    {
      term: 'Fresnel reflectance (Schlick approximation)',
      title: 'An Inexpensive BRDF Model for Physically-based Rendering',
      authors: ['Christophe Schlick'],
      year: 1994,
      venue: 'Eurographics (Computer Graphics Forum 13(3))',
      doi: 'https://doi.org/10.1111/1467-8659.1330233',
    },
    {
      term: 'Diffuse term and the roughness remapping alpha = roughness^2',
      title: 'Physically-Based Shading at Disney',
      authors: ['Brent Burley'],
      year: 2012,
      venue: 'SIGGRAPH 2012 course notes: Practical Physically Based Shading in Film and Game Production',
      url: 'https://media.disneyanimation.com/uploads/production/publication_asset/48/asset/s2012_pbs_disney_brdf_notes_v3.pdf',
    },
  ],
  derivation: {
    extractedFrom: 'apps/docs/registry/microfacet-water',
    equations: [
      'alpha = roughness^2',
      'D = alpha^2 / (pi ((1 - nh^2) + nh^2 alpha^2)^2), 1 - nh^2 = |N x H|^2; 0 when N.H <= 0',
      'Vis = G2 / (4 nl nv) = 0.5 / (nl sqrt(nv^2 (1 - alpha^2) + alpha^2) + nv sqrt(nl^2 (1 - alpha^2) + alpha^2))',
      'G1(v) = 2 nv / (nv + sqrt(alpha^2 + (1 - alpha^2) nv^2))',
      'F(c) = f0 + (1 - f0) (1 - sat(c))^5',
      'diffuse = (1 / pi) (1 + (F90 - 1)(1 - nl)^5)(1 + (F90 - 1)(1 - nv)^5), F90 = 0.5 + 2 roughness lh^2',
      'specular = D Vis F(vh), nv = max(N.V, 1e-4), 0 when N.L <= 0 or V = -L',
      'D_aniso = 1 / (pi ax ay ((hx/ax)^2 + (hy/ay)^2 + hz^2)^2), 0 when hz <= 0',
      'Vis_aniso = 0.5 / (lz sqrt((ax vx)^2 + (ay vy)^2 + vz^2) + vz sqrt((ax lx)^2 + (ay ly)^2 + lz^2))',
      'specular_aniso = D_aniso Vis_aniso F(vh), vz = max(vz, 1e-4), 0 when lz <= 0 or V = -L',
    ],
    note: 'D is 0 for N.H <= 0, as in the paper. microfacet-water, extracted from here, used D(0) = alpha^2 / pi in that case (a view below the water surface) and keeps that value locally, so its demo pictures are byte-identical. Burley\'s diffuse takes the perceptual roughness, as in his notes; every other function takes alpha.',
  },
  licence: 'MIT',
  provenance:
    'Extracted from microfacet-water (written by the repository agents on 2026-12-02) for wave 1 of registry/ROADMAP.md on 2026-12-12, with Burley diffuse, G1 and the anisotropic terms added: contract first, the TypeScript twin and the paper identities from the contract, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'GGX, Trowbridge-Reitz, height-correlated Smith visibility (Google Patents, Justia)',
        result: 'none found claiming them; US10776985B2 (denoising) only names GGX as an example',
        url: 'https://patents.google.com/patent/US10776985B2/en',
      },
    ],
    copied: [],
  },
  // Functions only, no pass of its own; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
