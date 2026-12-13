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
      note: 'The sampler is listing 1 of the paper; the densities are its equations 1 (visible normals) and 17 (reflected directions, with the 1 / (4 V.N) Jacobian of a reflection).',
    },
  ],
  derivation: {
    equations: [
      'Vh = normalize(ax vx, ay vy, vz)',
      'T1 = (-Vh.y, Vh.x, 0) / |Vh.xy| (or (1, 0, 0)), T2 = Vh x T1',
      'r = sqrt(u1), phi = 2 pi u2, t1 = r cos phi, t2 = r sin phi, s = (1 + Vh.z) / 2, t2 = (1 - s) sqrt(1 - t1^2) + s t2',
      'Nh = t1 T1 + t2 T2 + sqrt(max(0, 1 - t1^2 - t2^2)) Vh, Ne = normalize(ax Nh.x, ay Nh.y, max(0, Nh.z))',
      'G1(V) = 2 vz / (vz + |(ax vx, ay vy, vz)|)',
      'pdf(Ne) = G1(V) max(0, V.Ne) D(Ne) / vz, D the anisotropic GGX of ggx-microfacet-brdf',
      'L = reflect(-V, Ne), pdf(L) = pdf(Ne) / (4 V.Ne)',
    ],
    note: 'Vectors are in the local frame (tangent, bitangent, normal) and alpha = roughness^2 per axis, the convention frozen by ggx-microfacet-brdf. Near the rim of the sampled disc (u1 close to 1) sqrt(1 - t1^2) keeps few f32 digits: a sample there can move by about 1e-4.',
  },
  licence: 'MIT',
  provenance:
    'The sampler is transliterated from listing 1 of the paper (attribution in the installed files and in screening.copied; whether a transliteration of a CC BY-ND listing needs more is for the maintainer). Written by a repository agent for wave 1 of registry/ROADMAP.md on 2026-12-12 against the frozen GGX convention of ggx-microfacet-brdf: contract first, the TypeScript twin from the paper, then the WGSL, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear with attribution',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'GGX visible normal distribution sampling, VNDF importance sampling, Heitz (Google Patents, Justia)',
        result: 'none found claiming it; WO2021188558A1 (denoising recurrent blurs in ray tracing) uses VNDF sampling as one step and cites it; US10580194B2 cites Heitz and d\'Eon 2014 as prior art',
        url: 'https://patents.google.com/patent/WO2021188558A1/en',
      },
    ],
    copied: [
      {
        what: 'The sampler of ggxSampleVisibleNormal is a WGSL transliteration of listing 1 of the paper (about 15 lines)',
        licence: 'CC BY-ND 3.0 (the paper, JCGT)',
        url: 'https://jcgt.org/published/0007/04/01/',
        notice: 'Adapted from listing 1 of E. Heitz, "Sampling the GGX Distribution of Visible Normals", JCGT 7(4), 2018, CC BY-ND 3.0.',
      },
    ],
  },
  // Functions only, no pass of its own; not measured.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
