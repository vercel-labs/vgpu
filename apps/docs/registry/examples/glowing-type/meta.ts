import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'glowing-type', title: 'Glowing type', kind: 'example', category: 'text',
  description: 'A neon sign in rolling fog. Drag two discs through its light to cast soft shadows.',
  uses: ['quadratic-glyph-coverage','jump-flood','radiance-cascades-2d','oklab-color','pyramid-bloom','pcg-hash','improved-perlin-noise'],
  dependencies: ['react', 'vgpu'],
  files: [
    'page.tsx','glowing-type.ts','outline.ts','ofl.txt',
    'passes/letters.wgsl','passes/lamps.wgsl','passes/discs.wgsl','passes/scatter.wgsl','passes/fog.wgsl',
  ],
  licence: 'MIT; font outlines SIL OFL 1.1 (ofl.txt)',
  provenance: 'Original composition. Geist SemiBold 1.2.0 outline subset, https://github.com/vercel/geist-font/tree/1.2.0.',
} as const satisfies ExampleItemMeta;
