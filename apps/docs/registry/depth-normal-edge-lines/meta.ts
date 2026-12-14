import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'depth-normal-edge-lines', title: 'Depth and normal edge lines', kind: 'primitive', category: 'post',
  description: 'Ink silhouettes and folds from screen-space neighbours, using the colour beneath each line.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'depth-normal-edge-lines.wgsl', typescript: 'depth-normal-edge-lines.ts', passes: ['passes/ink.wgsl'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/study.wgsl'], tests: ['gpu.test.ts', 'probe.wgsl', 'coverage-probe.wgsl'],
  },
  sources: [
    { title: 'Blueprint Rendering and Sketchy Drawings', authors: ['Marc Nienhaus','Jürgen Döllner'], year: 2005,
      url: 'https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-15-blueprint-rendering-and-sketchy' },
    { title: 'Comprehensible Rendering of 3-D Shapes', authors: ['Takafumi Saito','Tokiichiro Takahashi'], year: 1990,
      doi: '10.1145/97879.97901', note: 'Original G-buffer publication, cited via the chapter.' },
  ],
  derivation: { equations: ['depth = 2 − z/z− − z/z+', 'crease = 1 − dot(n0,n1)', 'stroke = width * min(1,taperZ/z)'] },
  licence: 'MIT', provenance: 'Original signed curvature stencil and coverage rule using the chapter’s intermediate buffers.',
  screening: { verdict: 'clear', checked: '2026-12-13', copied: [], patents: [
    { searched: 'Neighbouring screen depths and normal edges', result: 'US6747642B1 expired 2019, EP2034436A1 withdrawn; US7206449B2 concerns multiple flashes, not these inputs.' },
  ] }, frameMs: 1.91, // Full demo, M5 Max Metal, 2026-12-14.
} as const satisfies PrimitiveItemMeta;
