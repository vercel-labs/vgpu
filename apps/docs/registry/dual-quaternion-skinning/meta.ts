import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'dual-quaternion-skinning',
  title: 'Dual quaternion skinning',
  kind: 'primitive',
  category: 'geometry',
  description:
    'Blend four rigid joints without pinching a twisted limb. Compare linear blending on the left with the same twist on the right.',
  dependencies: [],
  files: {
    wgsl: 'dual-quaternion-skinning.wgsl',
    typescript: 'dual-quaternion-skinning.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/study-view.ts', 'demo/study.wgsl'],
    tests: ['reference.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Skinning with Dual Quaternions',
      authors: ['Ladislav Kavan', 'Steven Collins', 'Jiří Žára', 'Carol O’Sullivan'],
      year: 2007,
      url: 'https://users.cs.utah.edu/~ladislav/kavan07skinning/kavan07skinning.pdf',
    },
  ],
  derivation: {
    equations: [
      'd = (t,0) r / 2; (a,b) = Σ sign(dot(r_i,r_max)) w_i (r_i,d_i), taking sign(0)=1',
      'r = a/|a|; d = (b-r dot(r,b))/|a|; p′ = r p r* + 2 d r*',
    ],
  },
  licence: 'MIT',
  provenance: 'Original derivation from the paper, using scalar-last Hamilton quaternions.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'Kavan, dual quaternion skinning', result: 'None found' }],
    copied: [],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
