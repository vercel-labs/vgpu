import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'concentric-shells',
  title: 'Concentric shells',
  kind: 'primitive',
  category: 'terrain',
  description:
    'Grow short fur, moss or grass by stacking translucent copies of a surface. Turn the bee and lower Shells to see the individual layers.',
  dependencies: ['vgpu'],
  uses: ['pcg-hash'],
  files: {
    wgsl: 'concentric-shells.wgsl',
    typescript: 'concentric-shells.ts',
    passes: ['passes/bake.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/bee.wgsl', 'demo/garden.wgsl', 'demo/bee.json'],
    demo: ['demo/model.py'],
    tests: ['gpu.test.ts', 'model.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Real-Time Fur over Arbitrary Surfaces',
      authors: ['Jerome Lengyel', 'Emil Praun', 'Adam Finkelstein', 'Hugues Hoppe'],
      year: 2001,
      url: 'https://people.csail.mit.edu/ericchan/bib/pdf/p227-lengyel.pdf',
    },
  ],
  derivation: {
    equations: [
      'For layer i = 1..N use P + (i/N) normal, with length encoded in the normal. Layer 16 of 32 on a 2 cm coat sits 1 cm above the base.',
      'One root per 4 × 4 texels, jittered in the middle half of its cell. Height H in [16,33) slices. At slice k ≤ H, coverage = clamp(1.5(1 − k/H) + 0.5 − distance to root, 0, 1); zero above. Sample z = i/N − 0.5/32.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original implementation of the 2001 shell construction with straight strands, a PCG bake and an original Blender mesh with baked vertex occlusion. No fins or borrowed assets.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'Registry ROADMAP: concentric-shells',
        result: 'US6940508B2 and US7233337B2 expired in 2021. Only straight strands; no bent strand shell maps.',
      },
    ],
    copied: [],
  },
  // Apple M5 Max, 2026-12-17, 1280×720, 32 shells. Median frame through settled, 60 samples after 10 warmups.
  frameMs: 1.308,
} as const satisfies PrimitiveItemMeta;
