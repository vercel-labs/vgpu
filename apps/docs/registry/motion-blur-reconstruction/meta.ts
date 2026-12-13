import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'motion-blur-reconstruction',
  title: 'Motion blur reconstruction',
  kind: 'primitive',
  category: 'post',
  description:
    'Spread moving colours beyond their silhouettes using linear depth and screen-space velocity. A tile search finds motion even where the background is static.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'motion-blur-reconstruction.wgsl',
    typescript: 'motion-blur-reconstruction.ts',
    passes: ['passes/maximum.wgsl', 'passes/gather.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/lights.wgsl'],
    tests: ['gpu.test.ts', 'fixture.wgsl', 'weight.wgsl'],
  },
  sources: [
    {
      title: 'A Reconstruction Filter for Plausible Motion Blur',
      authors: ['Morgan McGuire', 'Padraic Hennessy', 'Michael Bukowski', 'Brian Osman'],
      year: 2012,
      url: 'https://casual-effects.com/research/McGuire2012Blur/McGuire12Blur.pdf',
    },
  ],
  derivation: {
    equations: [
      'Half displacement in pixels; longest velocity in a 16-pixel tile then a 3 by 3 neighbourhood.',
      'F(a,b)=clamp(1+(a-b)/extent,0,1) for positive forward metres. C(r)=max(0,1-d/r), H(r)=1-smoothstep(0.95r,1.05r,d).',
      'Weight = F(x,y) C(ry) + F(y,x) C(rx) + 2 H(rx) H(ry), centre 1/rx.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original derivation from Listing 1 and Figure 4, with deterministic stratified offsets and a half-pixel minimum radius.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'McGuire tile max and neighbour max', result: 'None found.' }],
    copied: [],
  },
  // M5 Max, 2026-12-13, 1280×720 moving field, median encode through settled.
  frameMs: 1.871,
} as const satisfies PrimitiveItemMeta;
