import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'luma-edge-aa', title: 'Luma edge AA', category: 'post', kind: 'primitive',
  description: 'Smooth stair steps by following each edge in both directions, with a second blend for detail just one pixel wide.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'luma-edge-aa.wgsl', typescript: 'luma-edge-aa.ts', passes: ['passes/filter.wgsl'],
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/compare.wgsl', 'demo/paper.wgsl'], page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [{ title: 'White paper on approximate antialiasing', authors: ['Timothy Lottes'], year: 2009,
    url: 'https://developer.download.nvidia.com/assets/gamedev/files/sdk/11/FXAA_WhitePaper.pdf' }],
  derivation: { equations: [
    'L=R+587G/299 in perceptual RGB. Skip if cross range D < max(1/16, peak/8).',
    'Compare 1:2:1 sums of absolute second differences. Pair across the edge with the stronger contrast.',
    'Search pair means up to eight pixels both ways for a quarter-contrast change. Shift by 0.5-near/(near+far) for opposite polarity.',
    'Mix toward the 3x3 box by clamp((abs(L-mean of cardinal neighbours)/D-0.25)/0.75,0,0.75).',
  ] },
  screening: { verdict: 'clear', checked: '2026-12-12', copied: [], patents: [
    { searched: 'Lottes, single-pass luma edge antialiasing', result: 'None found for this filter alone. US11113790B2 requires a combination with ray tracing.' },
  ] },
  licence: 'MIT', provenance: 'Independent implementation from the eight steps of the white paper, without search acceleration.',
  frameMs: 0.427, // M5 Max, 2026-12-13, median 720p encode through completion.
} as const satisfies PrimitiveItemMeta;
