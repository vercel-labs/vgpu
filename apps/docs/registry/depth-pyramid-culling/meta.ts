import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'depth-pyramid-culling',
  title: 'Depth pyramid culling',
  kind: 'primitive',
  category: 'utility',
  description:
    'Discard hidden screen rectangles and keep a packed list of surviving indices. Crossed boxes behind the grey wall disappear from the right-hand draw; mint outlines survive.',
  dependencies: ['vgpu'],
  uses: ['blelloch-scan'],
  files: {
    wgsl: 'depth-pyramid-culling.wgsl',
    typescript: 'depth-pyramid-culling.ts',
    passes: ['passes/copy.wgsl', 'passes/reduce.wgsl', 'passes/cull.wgsl', 'passes/scatter.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/wall.wgsl', 'demo/screen.wgsl'],
    tests: ['gpu.test.ts', 'fixture.wgsl', 'projection.wgsl'],
  },
  sources: [
    {
      title: 'Hierarchical Z-Buffer Visibility',
      authors: ['Ned Greene', 'Michael Kass', 'Gavin Miller'],
      year: 1993,
      url: 'https://www.cs.cmu.edu/afs/cs/academic/class/15869-f11/www/readings/greene93_hierarchicalz.pdf',
    },
  ],
  derivation: {
    equations: [
      'Z(l+1,x,y) = max Z(l,2x+i,2y+j) for i,j in {0,1}, clamped to the image.',
      'At level ceil(log2(max(width,height))) keep if nearest <= maximum of the four corner cells.',
    ],
  },
  licence: 'MIT',
  provenance: 'Original implementation of section 3.2 with a four-cell cover instead of recursive refinement.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Hierarchical depth visibility',
        result: 'US5579455A expired 2013-11-26; US6480205B1 and US6894689B1 expired in 2018.',
      },
    ],
    copied: [],
  },
  // 2026-12-13, M5 Max, median wall time to settled for 100k boxes at 1280×720.
  frameMs: 1.266,
} as const satisfies PrimitiveItemMeta;
