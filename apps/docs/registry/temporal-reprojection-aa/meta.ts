import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'temporal-reprojection-aa', title: 'Temporal reprojection AA', category: 'post', kind: 'primitive',
  description: 'Resolve jittered frames with motion vectors and a neighbourhood colour bound, or average a stationary progressive render.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'temporal-reprojection-aa.wgsl', typescript: 'temporal-reprojection-aa.ts', passes: ['passes/resolve.wgsl','passes/accumulate.wgsl'],
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/filament.wgsl', 'demo/display.wgsl'], page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  thumb: { warmupFrames: 15 },
  sources: [{ title: 'High-Quality Temporal Supersampling', authors: ['Brian Karis'], year: 2014,
    url: 'https://advances.realtimerendering.com/s2014/epic/TemporalAA.pptx' }],
  derivation: { equations: [
    'Sample pixel centre + Halton(index+1,2:3) - 0.5. Bilinear history at centre + unjittered displacement in pixels (+right,+down).',
    'Y=(R+2G+B)/4, Co=(R-B)/2, Cg=G-Y. Clamp transformed history to component extrema of the current 3x3 box.',
    'RGB=(Y-Cg+Co,Y+Cg,Y-Cg-Co). Mix current towards history by feedback; reject missing correspondence and out-of-bounds centres.',
    'Stationary rgba32float mean += (sample-mean)/(n+1), no motion lookup or neighbourhood bound.',
  ] },
  screening: { verdict: 'unsure', checked: '2026-12-12', copied: [], patents: [
    { searched: 'Karis, temporal supersampling, neighbourhood bounds', result: 'No matching claim found for basic min/max. Refinements in US10116916 and US11216916 excluded.' },
  ] },
  licence: 'MIT', provenance: 'Original implementation from the 2014 talk, slides 13–15, 25, 30 and 33.',
  frameMs: 0.444, // M5 Max, 2026-12-13, 1280x720 resolve only, median encode through completion.
} as const satisfies PrimitiveItemMeta;
