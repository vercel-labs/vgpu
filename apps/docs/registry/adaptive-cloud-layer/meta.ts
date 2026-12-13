import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'adaptive-cloud-layer', title: 'Adaptive cloud layer', category: 'sky', kind: 'primitive',
  description: 'March a reduced cloud view and a reflection table from the same weather, without a history buffer.',
  uses: ['raymarched-cloud-layer', 'sky-view-lut'], dependencies: ['vgpu'],
  files: {
    wgsl: 'adaptive-cloud-layer.wgsl', typescript: 'adaptive-cloud-layer.ts', passes: ['passes/march.wgsl'],
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/sky.wgsl'], page: ['page.tsx'],
    tests: ['gpu.test.ts', 'reference.ts', 'probe.wgsl'],
  },
  sources: [{ title: 'The Real-Time Volumetric Cloudscapes', authors: ['Andrew Schneider', 'Nathan Vos'], year: 2015, url: 'https://advances.realtimerendering.com/s2015/index.html' }],
  derivation: { equations: [
    'Y up, km. A coarse base-density probe advances 3h in empty air and backs up 3h on entry. Five empty full samples resume coarse stepping.',
    'T = exp(-32 density h); powder = 1-T². Integrate (1-T) times incident light times remaining transmission. Stop below 0.015.',
    'Sky gain = 0.85 + 0.8 normalizedHeight. Sun shadow uses three samples up to 15 km and one beyond. Artistic haze = 1-exp(-0.023 entryKm).',
    'Upper hemisphere UV = (0.5+atan2(z,x)/(2π), 2 asin(y)/π).',
  ] },
  screening: { verdict: 'clear', checked: '2026-12-12', copied: [], patents: [
    { searched: 'Schneider, Vos, real-time volumetric clouds, bilinear upsample, static ray offsets, coarse and fine steps, base density', result: 'No matching claim found. US7242401B2 expired 2025; no octree used.' },
    { searched: 'Early termination and distance-based light taps; Yang, Bordoloi, Xie, rendering sampling rates', result: 'US8049752B2 active to 2030-03-01 concerns combined regional variation and opacity adjustment, not used.', url: 'https://patents.google.com/patent/US8049752B2/en' },
  ] },
  licence: 'MIT', provenance: 'Original stateless marcher and directional chart importing the existing noise bakes, density and scattering phase octaves.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
