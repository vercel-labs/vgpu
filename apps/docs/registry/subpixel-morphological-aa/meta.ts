import type { PrimitiveItemMeta } from '../../lib/item-meta';

const url = 'https://github.com/iryoku/smaa/tree/71c806a838bdd7d517df19192a20f0c61b3ca29d/Textures';
export const meta = {
  slug: 'subpixel-morphological-aa', title: 'Subpixel morphological AA', category: 'post', kind: 'primitive',
  description:
    'High-quality post-process anti-aliasing that recognises edges, diagonals and corners and blends across them.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'subpixel-morphological-aa.wgsl', typescript: 'subpixel-morphological-aa.ts',
    passes: ['passes/edges.wgsl','passes/weights.wgsl','passes/blend.wgsl'],
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/compare.wgsl', 'demo/prism.wgsl'], page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.ts', 'fixture.png'],
  },
  sources: [{ title: 'Enhanced Subpixel Morphological Antialiasing',
    authors: ['Jorge Jimenez','Jose I. Echevarria','Tiago Sousa','Diego Gutierrez'], year: 2012,
    url: 'https://www.iryoku.com/smaa/downloads/SMAA-Enhanced-Subpixel-Morphological-Antialiasing.pdf' },
    { title: 'Area and search tables', authors: ['Jorge Jimenez et al.'], year: 2013, url }],
  derivation: { equations: [
    'North and west luma differences at least max(0.1,0.5 times the shared six-difference maximum) mark edges. Positive y points down.',
    'Use diagonal tiles at x=80+20e+d for connected runs. Otherwise decode two steps per search texel and use 16e+sqrt(d) on each axis.',
    'Nearest extended corners reduce coverage by 75%, shared equally between tied ends. On the dominant axis, add (a²(left-centre)+b²(right-centre))/(a+b) when a+b>0.',
  ] },
  screening: { verdict: 'clear with attribution', checked: '2026-12-12',
    copied: [{ what: 'AreaTex.h and SearchTex.h byte arrays', licence: 'MIT', url, notice: 'tables.ts header' }],
    patents: [{ searched: 'Jimenez, enhanced and original morphological antialiasing', result: 'No matching claims found.' }],
  },
  licence: 'MIT', provenance: 'Original passes from sections 4.1 and 4.2, using the published shared contrast maximum and symmetric corner rule. Author lookup bytes repacked losslessly in tables.ts with the MIT notice.',
  frameMs: 0.779, // M5 Max, 2026-12-13, median 720p encode through completion.
} as const satisfies PrimitiveItemMeta;
