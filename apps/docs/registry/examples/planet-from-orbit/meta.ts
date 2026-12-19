import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'planet-from-orbit',
  title: 'Planet from orbit',
  kind: 'example',
  category: 'sky',
  description:
    'Drift over a sunlit cloud deck into the shadow of the planet. Drag to look around, zoom in on the limb, or move the sun to see the glint on the ocean.',
  dependencies: ['vgpu'],
  uses: [
    'bruneton-precomputed-scattering',
    'simplex-noise',
    'ggx-microfacet-brdf',
    'oklab-color',
    'filmic-tone-curves',
    'pcg-hash',
  ],
  files: {
    wgsl: 'orbit.wgsl',
    typescript: 'orbit.ts',
    passes: ['passes/orbit.wgsl'],
    page: ['page.tsx', 'demo/live.ts'],
    tests: ['orbit.test.ts'],
  },
  derivation: {
    equations: [
      'Camera 420 km above a sphere of radius 6360 km; rotate the surface by 0.00113 radians per second.',
      'A thin cloud shell at 6 km mixes two aerial perspective segments. Shadow opacity samples the same noise displaced towards the sun.',
      'Reflect the sun from the ocean with GGX; use a Reinhard curve, channel contrast and one display code of dither.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original procedural scene. Terrain, weather and stars are generated from registry noise and hashes, with no external models or images.',
  frameMs: null,
} as const satisfies ExampleItemMeta;
