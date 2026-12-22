import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'undertow',
  title: 'Undertow',
  kind: 'example',
  category: 'geometry',
  description:
    'A vermilion octopus curls over a turquoise reef. Switch between ink and soft light or compare two ways to bend the arms.',
  dependencies: ['vgpu'],
  uses: [
    'filtered-stripe-mask',
    'banded-diffuse-ramp',
    'depth-normal-edge-lines',
    'view-dependent-tone-ramp',
    'stylised-highlight-shapes',
    'dual-quaternion-skinning',
    'ggx-microfacet-brdf',
    'pcss-shadows',
    'thickness-translucency',
    'improved-perlin-noise',
    'froxel-volumetric-fog',
    'sky-view-lut',
  ],
  files: {
    wgsl: 'undertow.wgsl',
    typescript: 'undertow.ts',
    passes: ['passes/reef.wgsl', 'passes/shadow.wgsl', 'passes/water.wgsl'],
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['undertow.test.ts', 'gpu.test.ts'],
  },
  licence: 'MIT; original octopus model, rig and clip CC0 1.0.',
  provenance:
    'Original embedded glTF, one six-second clip and 42 rigid joints. The first UV component stores a finish index divided by eight. Sand, rock and sea ribbons are generated from a fixed seed.',
  derivation: {
    equations: [
      'joint = world × inverse bind',
      'positive light depth = 6 − dot(p − (0,1,0), sun)',
      'fogged = radiance × transmittance + inscatter',
    ],
  },
} as const satisfies ExampleItemMeta;
