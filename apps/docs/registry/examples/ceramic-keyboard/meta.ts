import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'ceramic-keyboard',
  title: 'Ceramic keyboard',
  kind: 'example',
  category: 'raytracing',
  description:
    'Press a porcelain key or type on a 67-key aluminium keyboard. The cap and its lettering travel together and cast a moving shadow.',
  uses: ['instanced-bvh', 'mis-path-tracer'],
  dependencies: ['vgpu', 'lil-gui'],
  files: { typescript: 'live.ts', page: ['page.tsx'], demo: ['demo/model.py'], tests: ['scene.test.ts'] },
  licence: 'MIT',
  provenance:
    'Original ceramic keyboard and materials authored in Blender 5.2.3 LTS with demo/model.py. No external assets.',
  sources: [],
  frameMs: null,
  thumb: { warmupFrames: 128 },
} as const satisfies ExampleItemMeta;
