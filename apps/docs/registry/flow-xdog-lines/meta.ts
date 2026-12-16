import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'flow-xdog-lines',
  title: 'Flow XDoG lines',
  kind: 'primitive',
  category: 'post',
  description: 'Draw ink contours and two-tone shading from an image. Adjust line width, edge emphasis and the transition from black to white.',
  dependencies: ['vgpu'],
  uses: ['anisotropic-kuwahara'],
  files: {
    wgsl: 'flow-xdog-lines.wgsl',
    typescript: 'flow-xdog-lines.ts',
    passes: ['passes/gradient.wgsl', 'passes/flow.wgsl', 'passes/threshold.wgsl'],
    demo: ['demo/picture.ts', 'demo/scene.wgsl', 'demo/render.ts'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [{
    title: 'XDoG: An eXtended difference-of-Gaussians compendium including advanced image stylization',
    authors: ['Holger Winnemöller', 'Jan Eric Kyprianidis', 'Sven C. Olsen'],
    venue: 'Computers & Graphics 36(6)',
    year: 2012,
    url: 'https://users.cs.northwestern.edu/~sco590/winnemoeller-cag2012.pdf',
  }],
  derivation: {
    equations: [
      '§2.6: use the Kuwahara RGB structure tensor smoothed at σc = 2 px and its minor eigenvector t (x right, y down).',
      'Across n = (−t.y,t.x), blur linear Rec.709 luminance at σ and kσ. Each Gaussian uses integer |i| < 2 standard deviations and unit mass.',
      'Eq. 7: S = g₁ + p(g₁ − g₂); g₁ = 0.5, g₂ = 0.4 and p = 2 give 0.7.',
      'Smooth S with a Gaussian of width flowSigma along both directions of t. Take one-pixel steps and flip each new tangent to agree with the last.',
      'Eq. 5: T(u) = 1 + tanh(φ min(0, u − ε)). Copy the original alpha.',
    ],
    note: 'Unlike Appendix A, use RGB and luminance in [0,1] instead of Lab and L* in [0,100]. Clamp samples to the border. Seven passes, three rgba16float targets.',
  },
  licence: 'MIT',
  provenance: 'Original implementation from sections 2.4–2.6 and Appendix A. The authors state no code licence; no external code or images copied.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-13',
    patents: [
      { searched: 'Winnemöller, Adobe drawing assistance', result: 'US9495581B2 and US9305382B2 use XDoG as a step, not a claim on the filter itself.' },
      { searched: 'Difference of Gaussians along edge flow', result: 'Thomson EP2034436A1 deemed withdrawn in 2009; CN102800063B lapsed.' },
      { searched: 'Flow DoG applications', result: 'CN111583286A and CN104820963A concern medical images and woodcuts respectively. Neither use is included.' },
    ],
    copied: [],
  },
  // Apple M5 Max, 2026-12-16, 1280×720 split demo at defaults. Median wall time
  // from encode through queue completion over 61 frames after 10 warmups, not GPU time.
  frameMs: 1.351,
} as const satisfies PrimitiveItemMeta;
