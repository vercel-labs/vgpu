import type { ExampleItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'rocky-coast', title: 'Rocky coast', kind: 'example', category: 'water',
  description: 'A cold morning on a basalt shelf. Change water depth and wind to see how the swell breaks around the rocks.',
  dependencies: ['vgpu'],
  uses: ['tma-wave-spectrum', 'fft-ocean', 'jacobian-foam', 'microfacet-water', 'sky-view-lut', 'raymarched-cloud-layer',
    'pcg-hash', 'simplex-noise', 'octahedral-encoding', 'parallax-occlusion-mapping', 'histogram-preserving-tiling', 'ggx-microfacet-brdf'],
  files: {
    typescript: 'rocky-coast.ts', wgsl: 'rocky-coast.wgsl',
    passes: ['passes/land.wgsl', 'passes/sky.wgsl', 'passes/rock.wgsl', 'passes/sea.wgsl', 'passes/spray.wgsl', 'passes/grade.wgsl'],
    page: ['page.tsx', 'demo/live.ts'], tests: ['rocky-coast.test.ts', 'gpu.test.ts'],
  },
  derivation: { equations: [
    'Bake rock heights, signed octahedral normals and curvature in a fan spaced exponentially in distance.',
    'Displace a second fan with the directional wave field. Combine the Jacobian history with water clearance above the shelf.',
    'Shade near stone with caller-stepped relief on a height map generated from noise on a torus.',
  ] },
  licence: 'MIT', provenance: 'Original procedural headland and basalt. No imported models or image assets.',
} as const satisfies ExampleItemMeta;
