import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'eroded-island', title: 'Eroded island', kind: 'example', category: 'terrain',
  description: 'Fly over the sea to a volcanic island where runoff carves channels through the mountain ridges.',
  dependencies: ['vgpu'],
  uses: ['improved-perlin-noise','cellular-noise','perlin-worley-cloud-noise','geometry-clipmaps','virtual-pipe-erosion',
    'fft-ocean','shoreline-mask','jacobian-foam','microfacet-water','sky-view-lut','aerial-perspective-volume','raymarched-cloud-layer'],
  files: {
    wgsl: 'island.wgsl', typescript: 'island.ts', passes: ['passes/shadow.wgsl','passes/soil.wgsl','passes/ground.wgsl','passes/display.wgsl'],
    page: ['page.tsx','demo/live.ts'], tests: ['gpu.test.ts','island.test.ts'],
  },
  licence: 'MIT', provenance: 'Original procedural volcanic terrain. No imported assets.',
} as const satisfies ExampleItemMeta;
