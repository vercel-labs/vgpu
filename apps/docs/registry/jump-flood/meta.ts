import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'jump-flood', title: 'Jump flood', kind: 'primitive', category: 'lighting',
  description: 'Approximate signed and unsigned distances to a mask, in pixels, in one texture.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'jump-flood.wgsl',
    typescript: 'jump-flood.ts',
    passes: ['passes/seed.wgsl', 'passes/step.wgsl', 'passes/distance.wgsl'],
    page: ['page.tsx','demo/picture.ts','demo/mask.wgsl','demo/contours.wgsl'],
    tests: ['gpu.test.ts','reference.ts'],
  },
  sources: [{title: 'Jump Flooding in GPU with Applications to Voronoi Diagram and Distance Transform',
    authors: ['Guodong Rong','Tiow-Seng Tan'], year: 2006, url: 'https://www.comp.nus.edu.sg/~tants/jfa/i3d06.pdf'}],
  derivation: {equations: [
    'At integer centres p from top left (+y down), choose the seed minimizing |p-s|² among p+k(i,j), i,j in {-1,0,1}. Halve k through 1, optionally repeat 1.',
    'Seed foreground (red >= 0.5) and background independently. R = dF, G = dF - dB, missing class distance = image diagonal.',
  ]},
  licence: 'MIT',
  provenance: 'Written from the paper, extending propagation to a pair of complementary seed sets.',
  screening: {verdict: 'clear', checked: '2026-12-12', patents: [{searched: 'Rong, Tan, jump flooding', result: 'none found'}], copied: []},
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
