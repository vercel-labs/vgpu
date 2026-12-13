import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the split-sum image-based lighting primitive. */
export const meta = {
  slug: 'split-sum-ibl',
  title: 'Split-sum image-based lighting',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Specular light from an environment on GGX surfaces of any roughness, by the split sum: compute passes that bake the DFG table and prefilter an equirectangular environment into one mip level per roughness, and WGSL functions that combine the two into the reflected light. Functions with no uniforms, the passes and their TypeScript factory, and CPU twins of every function.',
  dependencies: ['vgpu'],
  uses: ['ggx-microfacet-brdf', 'ggx-vndf-sampling', 'sh-irradiance'],
  files: {
    wgsl: 'split-sum-ibl.wgsl',
    passes: ['passes/dfg-table.wgsl', 'passes/source.wgsl', 'passes/downsample.wgsl', 'passes/prefilter.wgsl'],
    typescript: 'split-sum-ibl.ts',
    // The page (`/preview/primitives/split-sum-ibl`) and the card draw the same view.
    page: ['page.tsx', 'demo/spheres-view.ts', 'demo/picture.ts', 'demo/spheres.wgsl'],
    tests: ['split-sum-ibl.test.ts', 'gpu.test.ts', 'probe.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'The split sum: prefiltered environment times the DFG pair (A, B)',
      title: 'Real Shading in Unreal Engine 4',
      authors: ['Brian Karis'],
      year: 2013,
      venue: 'SIGGRAPH 2013 course: Physically Based Shading in Theory and Practice',
      url: 'https://blog.selfshadow.com/publications/s2013-shading-course/',
    },
    {
      term: 'Filtered importance sampling: the source mip of each prefilter sample',
      title: 'GPU-Based Importance Sampling',
      authors: ['Mark Colbert', 'Jaroslav Křivánek'],
      year: 2007,
      venue: 'GPU Gems 3, chapter 20',
      url: 'https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-20-gpu-based-importance-sampling',
    },
  ],
  derivation: {
    equations: [
      'integral L(l) f(v, l) nl dl ~= prefiltered(R) (f0 A + B)',
      'A = (1/N) sum (1 - Fc) G2(V, L) / G1(V), B = (1/N) sum Fc G2(V, L) / G1(V), Fc = (1 - V.H)^5, H from ggxSampleVisibleNormal(V, alpha, Hammersley(i, N)), V = (sqrt(1 - nv^2), 0, nv)',
      'prefiltered(R) = sum L(l_i) nl_i / sum nl_i with N = V = R, alpha = roughness^2',
      'source level of a sample = max(0.5 log2((1 / (N pdf)) / texel(l)) + 1, 0), pdf = D / 4, texel(l) = (2 pi / W)(pi / H) max(sin theta_l, pi / (2 H))',
      'prefiltered level k holds roughness k / (levels - 1)',
    ],
    note: 'Karis samples H in proportion to D cos(theta_h); this item samples the visible normals (ggx-vndf-sampling), whose weight for the specular is G2 / G1 and whose variance is lower; with N = V the two densities are the same. The Hammersley set replaces owen-scrambled-sobol, which is not on canary yet. The CPU test checks the estimator against an independent D-sampled integral and against the closed form A + B = 1 - ln 2 at nv = 1, roughness 1.',
  },
  licence: 'MIT',
  provenance:
    'Written by the repository agents on 2026-12-12 for wave 2 of registry/ROADMAP.md, from the course notes: contract first, the CPU twins and the independent integral from the contract, then the WGSL and the passes, compared on the GPU and checked against a mutation table.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'split sum, prefiltered environment map, BRDF lookup table (Google Patents)', result: 'none found' }],
    copied: [],
  },
  // Not measured. The demo prefilters 256 x 128 with 128 samples per texel every frame.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
