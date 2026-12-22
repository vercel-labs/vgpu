import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'perlin-worley-cloud-noise', title: 'Perlin–Worley cloud noise', kind: 'primitive', category: 'noise',
  description: 'Tiling 3D noise for volumetric clouds: billowing shapes with fine detail along their edges.',
  dependencies: ['vgpu'], uses: ['cellular-noise','improved-perlin-noise'],
  files: {
    wgsl: 'cloud.wgsl', typescript: 'cloud.ts', passes: ['passes/base.wgsl','passes/detail.wgsl'],
    page: ['page.tsx','demo/volume-view.ts','demo/volume.wgsl'], tests: ['gpu.test.ts','probe.wgsl'],
  },
  sources: [{ title: 'Real-time volumetric cloudscapes (modeling slides)', authors: ['Andrew Schneider','Nathan Vos'],
    year: 2015, url: 'https://advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf' }],
  derivation: {
    equations: ['Wk = saturate(1 - F1(kp))', 'P = saturate(0.5 + 0.5 Perlin(4p))',
      'B = dot(W, (4,2,1))/7', 'shape = P + (1-P) B', 'density = saturate((d-B/2)/(1-B/2))'],
    note: 'Unit box. The octave weights, remaps and frequencies are our choices: 8/16/32 for shape, 4/8/16 for detail.',
  },
  licence: 'MIT', provenance: 'Original derivation from the presentation using registry gradient and feature-point functions.',
  screening: { verdict: 'clear', checked: '2026-12-13', patents: [{searched: 'Schneider, volumetric clouds', result: 'None found in roadmap screening.'}], copied: [] },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
