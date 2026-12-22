import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'adaptive-cloud-layer', title: 'Adaptive cloud layer', category: 'sky', kind: 'primitive',
  description:
    'A layer of volumetric clouds and their reflection, drawn from one weather map without relying on previous frames.',
  uses: ['raymarched-cloud-layer', 'sky-view-lut'], dependencies: ['vgpu'],
  files: {
    wgsl: 'adaptive-cloud-layer.wgsl', typescript: 'adaptive-cloud-layer.ts', passes: ['passes/march.wgsl', 'passes/smooth.wgsl'],
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/sky.wgsl'], page: ['page.tsx'],
    tests: ['march.test.ts', 'cache.test.ts', 'gpu.test.ts', 'reference.ts', 'probe.wgsl'],
  },
  sources: [{ title: 'The Real-Time Volumetric Cloudscapes', authors: ['Andrew Schneider', 'Nathan Vos'], year: 2015, url: 'https://advances.realtimerendering.com/s2015/index.html' }],
  derivation: { equations: [
    'Y up, km. Empty probes advance 4h. A hit refines the three interior samples and the probe, then checks one sample beyond it. A four-tap tent smooths the current view before bilinear enlargement.',
    'T = exp(-32 density h); artistic powder multiplier = 1 - 0.25 exp(-2 sunDepth), independent of step length. Integrate (1-T) times incident light times remaining transmission. Stop below 0.015.',
    'Sky gain = 0.8 + 0.2 normalizedHeight. Broad bounce = 0.18 (1-exp(-sunDepth)) exp(-0.13 sunDepth). Sun shadow uses one base probe for adjacent occupied steps, fading to a column estimate from 9 to 16 km. At most 17 march iterations. Artistic haze = 1-exp(-0.023 entryKm).',
    'Cache the chart at half-second absolute wind ticks; refresh on 0.25 degree light or 0.01 illuminance bin, position or weather changes. Upper hemisphere UV = (0.5+atan2(z,x)/(2π), 2 asin(y)/π).',
  ] },
  screening: { verdict: 'unsure', checked: '2026-12-12', copied: [], patents: [
    { searched: 'Schneider, Vos, real-time volumetric clouds, bilinear upsample, static ray offsets, coarse and fine steps, base density', result: 'Clear for these five only: plain bilinear enlargement, fixed offsets, base-density skipping, two strides with rollback and early exit with distance-based light taps. No matching claim found. US7242401B2 expired 2025; no octree used.' },
    { searched: 'Camera-motion reprojection versus directional cache', result: 'CN118037920A concerns overlapping frames. The chart cache uses world directions, no screen pixels or scene depth; this technical distinction is not legal clearance.' },
    { searched: 'Early termination and distance-based light taps; Yang, Bordoloi, Xie, rendering sampling rates', result: 'US8049752B2 active to 2030-03-01 concerns combined regional variation and opacity adjustment, not used.', url: 'https://patents.google.com/patent/US8049752B2/en' },
  ] },
  licence: 'MIT', provenance: 'Original stateless marcher and directional chart importing the existing noise bakes, density and scattering phase octaves.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
