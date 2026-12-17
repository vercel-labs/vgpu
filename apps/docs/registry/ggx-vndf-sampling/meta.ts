import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the GGX visible-normal sampling primitive. */
export const meta = {
  slug: 'ggx-vndf-sampling',
  title: 'GGX visible-normal sampling',
  kind: 'primitive',
  category: 'shading',
  description:
    'Importance sampling of the GGX microfacet normals a view can see, isotropic or anisotropic, with the density of each sample and of the reflected direction, for path tracing and environment prefiltering with less noise than sampling the whole distribution. WGSL functions with no uniforms, plus the same functions in TypeScript.',
  dependencies: [],
  uses: ['ggx-microfacet-brdf'],
  files: {
    wgsl: 'ggx-vndf-sampling.wgsl',
    typescript: 'ggx-vndf-sampling.ts',
    // The page (`/preview/primitives/ggx-vndf-sampling`) and the card draw the same view.
    page: ['page.tsx', 'demo/lobes-view.ts', 'demo/picture.ts', 'demo/lobes.wgsl'],
    tests: ['ggx-vndf-sampling.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      title: 'Sampling the GGX Distribution of Visible Normals',
      authors: ['Eric Heitz'],
      year: 2018,
      venue: 'Journal of Computer Graphics Techniques 7(4)',
      url: 'https://jcgt.org/published/0007/04/01/',
      note: 'The sampler follows the paper\'s construction (stretch, sample what the view sees of a hemisphere, unstretch); the densities are its equations 1 (visible normals) and 17 (reflected directions, with the 1 / (4 V.N) Jacobian of a reflection).',
    },
  ],
  derivation: {
    equations: [
      'Vh = normalize(ax vx, ay vy, vz)',
      'l = |Vh.xy|, E1 = (-Vh.y, Vh.x, 0) / l, E2 = (-Vh.z Vh.xy / l, l) (or x and y when l = 0)',
      '(a, y) = sqrt(u1) (cos 2 pi u2, sin 2 pi u2), c = sqrt(1 - a^2), b = ((1 + Vh.z) y + (1 - Vh.z) c) / 2: the chord at a, from -Vh.z c to c',
      'Nh = a E1 + b E2 + sqrt(max(0, 1 - a^2 - b^2)) Vh, Ne = normalize(ax Nh.x, ay Nh.y, max(0, Nh.z))',
      'G1(V) = 2 vz / (vz + |(ax vx, ay vy, vz)|)',
      'pdf(Ne) = G1(V) max(0, V.Ne) D(Ne) / vz, D the anisotropic GGX of ggx-microfacet-brdf',
      'L = reflect(-V, Ne), pdf(L) = pdf(Ne) / (4 V.Ne)',
    ],
    note: 'Vectors are in the local frame (tangent, bitangent, normal) and alpha = roughness^2 per axis, the convention frozen by ggx-microfacet-brdf. Near the rim of the sampled disc (u1 close to 1) sqrt(1 - t1^2) keeps few f32 digits: a sample there can move by about 1e-4.',
  },
  licence: 'MIT',
  provenance:
    'The sampler was rewritten on 2026-12-17 from the geometry of the paper (what a stretched view sees of a unit hemisphere, sampled chord by chord), replacing an earlier transliteration of its listing 1; the construction fixes the arithmetic, so results agree with the earlier version to rounding. The rest: written by a repository agent for wave 1 of registry/ROADMAP.md on 2026-12-12 against the frozen GGX convention of ggx-microfacet-brdf: contract first, the TypeScript twin from the paper, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'GGX visible normal distribution sampling, VNDF importance sampling, Heitz (Google Patents, Justia)',
        result: 'none found claiming it; WO2021188558A1 (denoising recurrent blurs in ray tracing) uses VNDF sampling as one step and cites it; US10580194B2 cites Heitz and d\'Eon 2014 as prior art',
        url: 'https://patents.google.com/patent/WO2021188558A1/en',
      },
    ],
    copied: [],
  },
  // Functions only, no pass of its own; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
