import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'articulated-lamp',
  title: 'Articulated lamp',
  kind: 'example',
  category: 'raytracing',
  description:
    'Point a red enamel lamp across the desk. The bulb moves with its reflector, changing the pool of light, shadows and reflections.',
  uses: ['instanced-bvh', 'mis-path-tracer'],
  dependencies: ['vgpu', 'lil-gui'],
  files: { typescript: 'live.ts', page: ['page.tsx'], demo: ['demo/model.py'], tests: ['scene.test.ts'] },
  licence: 'MIT',
  provenance:
    'Original articulated lamp and materials authored in Blender 5.2.3 LTS with demo/model.py. No external assets.',
  sources: [],
  frameMs: null,
  thumb: { warmupFrames: 128 },
} as const satisfies ExampleItemMeta;
