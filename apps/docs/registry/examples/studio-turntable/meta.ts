import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'studio-turntable',
  title: 'Studio turntable',
  kind: 'example',
  category: 'lighting',
  description:
    'Turn an amber perfume bottle under two softboxes. Compare film thickness on the stopper and three ways to roll off highlights.',
  uses: [
    'sh-irradiance',
    'split-sum-ibl',
    'ltc-area-lights',
    'multiscatter-energy-compensation',
    'charlie-sheen',
    'thin-film-iridescence',
    'filmic-tone-curves',
  ],
  dependencies: ['vgpu'],
  licence: 'MIT',
  provenance:
    'Original bottle, stopper and cushion from demo/model.py. Embedded metre-scale glTF, no external assets.',
  files: {
    wgsl: 'studio-turntable.wgsl',
    typescript: 'studio-turntable.ts',
    passes: ['passes/room.wgsl', 'passes/product.wgsl', 'passes/finish.wgsl'],
    page: ['page.tsx'],
    demo: ['demo/live.ts', 'demo/model.py'],
    tests: ['studio-turntable.test.ts', 'gpu.test.ts'],
  },
} as const satisfies ExampleItemMeta;
