import type { ExampleItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'a-dancer',
  title: 'A dancer',
  kind: 'example',
  category: 'geometry',
  description:
    'A turning figure in a pool of amber light. Pause the four-second loop and compare the two ways of blending joints.',
  dependencies: ['vgpu'],
  uses: [
    'dual-quaternion-skinning',
    'msdf-text',
    'loop-blinn-curves',
    'ggx-microfacet-brdf',
    'charlie-sheen',
    'pcss-shadows',
  ],
  files: {
    wgsl: 'a-dancer.wgsl',
    typescript: 'a-dancer.ts',
    passes: ['passes/figure.wgsl', 'passes/stage.wgsl', 'passes/lettering.wgsl'],
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['a-dancer.test.ts', 'gpu.test.ts'],
  },
  licence: 'MIT; original model and animation CC0 1.0; type atlas under SIL OFL 1.1 in msdf-text.',
  provenance:
    'Original mesh, rig and four-second clip. The embedded glTF uses the first UV coordinate to select one of four finishes.',
  derivation: {
    equations: [
      'joint = world × inverse bind',
      'key axial depth = 4 − dot(p − (0,1,0), key); PCSS radius grows with blocker separation',
    ],
  },
} as const satisfies ExampleItemMeta;
