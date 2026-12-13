import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'radiance-cascades-2d', title: '2D radiance cascades', kind: 'primitive', category: 'lighting',
  description: 'Light a plane from an emitter texture and an opaque mask, with soft shadows from extended sources.',
  dependencies: ['vgpu'], uses: ['jump-flood'],
  files: {
    wgsl: 'radiance-cascades-2d.wgsl', typescript: 'radiance-cascades-2d.ts',
    passes: ['passes/mask.wgsl','passes/trace.wgsl','passes/merge.wgsl','passes/average.wgsl','passes/resolve.wgsl'],
    page: ['page.tsx','demo/picture.ts','demo/scene.wgsl','demo/show.wgsl'],
    tests: ['gpu.test.ts','visibility.test.ts','reference.ts','demo/errors.png'],
  },
  sources: [{title: 'Radiance Cascades: A Novel Approach to Calculating Global Illumination',
    authors: ['Alexander Sannikov'], year: 2023, url: 'https://github.com/Raikiri/RadianceCascadesPaper'}],
  derivation: {equations: [
    'Level i samples 8·2^i clockwise midpoint angles at pitch s·2^i pixels over [s(2^i−1), s(2^(i+1)−1)).',
    'Average two far directions at the near probe. Compose (L,T) with (M,U) as (L + T M,T U); resolve the angular mean over visible, unoccupied probes. The overlap check retains 1/8 of far light when the centre ray is blocked.',
  ]},
  licence: 'MIT', provenance: 'Independent derivation from the draft, using jump flooding for empty-space skipping.',
  screening: {verdict: 'clear', checked: '2026-12-12', patents: [{searched: 'Sannikov, radiance cascades', result: 'none found'}], copied: []},
  // M5 Max, 2026-12-13: 1280×720 card scene at default spacing 4. Median union of native GPU
  // timestamps from mask to resolve, 3 runs of 65 frames after 20 warmups each; p95 3.146 ms.
  frameMs: 2.490 as number | null,
} as const satisfies PrimitiveItemMeta;
