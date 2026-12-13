import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'scalable-ambient-obscurance',
  title: 'Scalable ambient obscurance',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Ground objects with a nine-point spiral over a camera depth pyramid. The result attenuates ambient light, not direct illumination.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'obscurance.wgsl',
    typescript: 'scalable-ambient-obscurance.ts',
    passes: ['passes/reduce.wgsl', 'passes/estimate.wgsl', 'passes/prefilter.wgsl', 'passes/blur.wgsl'],
    demo: ['demo/picture.ts', 'demo/still-life.wgsl', 'demo/picture.wgsl'],
    page: ['page.tsx'],
    tests: ['reference.test.ts', 'gpu.test.ts', 'fixture.wgsl', 'checker.wgsl'],
  },
  sources: [
    {
      title: 'Scalable Ambient Obscurance',
      authors: ['Morgan McGuire', 'Michael Mara', 'David Luebke'],
      year: 2012,
      url: 'https://research.nvidia.com/sites/default/files/pubs/2012-06_Scalable-Ambient-Obscurance/McGuire12SAO.pdf',
    },
  ],
  derivation: {
    equations: [
      'For positive axial depth d, P = ((pixel + 0.5 - size/2) (1,-1) d / focal, -d); n = normalize(dP/dy × dP/dx).',
      'Nine spiral points: a=(i+0.5)/9, h=a radius focal/d, angle=14πa + low 16 bits of ((30x XOR y) + 10xy). Depth level = clamp(floor(log2(h/8)),0,3).',
      'With v=Q-P inside radius, A=max(0,1-2 strength Σ max(0,v·n-d bias)/(9 (v·v+0.0001)))^contrast.',
      'Two seven-tap filters with weight exp(-i²/4.5) max(0,1-|Δd|/edge).',
    ],
    note: 'Linear input replaces equation 2. Table 1 rotated-grid reduction. Closer one-sided differences at depth edges; 2×2 bilateral quad prefilter followed by stride-three blur.',
  },
  licence: 'MIT',
  provenance:
    'Original implementation from the paper, equations 1 and 3–10 and section 2.4. No source code or data copied.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'McGuire, scalable ambient obscurance, Alchemy',
        result: 'None found for point sampling. No horizon search or volume integration.',
      },
    ],
    copied: [],
  },
  // Apple M5 Max, 2026-12-13: 1280 × 720 still life, seven passes including submission, median of five 400-frame blocks after 20 warmups.
  frameMs: 0.183 as number | null,
} as const satisfies PrimitiveItemMeta;
