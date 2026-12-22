import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'path-traced-sculpture',
  kind: 'example',
  title: 'Path-traced sculpture',
  category: 'raytracing',
  description:
    'Move around a folded bronze loop in a plaster gallery. Each still frame adds a sample to the shadows and reflections.',
  uses: ['sah-bvh', 'mis-path-tracer'],
  dependencies: ['vgpu'],
  files: {
    wgsl: 'film.wgsl',
    passes: ['passes/display.wgsl'],
    typescript: 'gallery.ts',
    page: ['page.tsx', 'demo/live.ts'],
    demo: ['demo/model.py'],
    tests: ['gallery.test.ts'],
  },
  licence: 'MIT',
  provenance:
    'Original Fold mesh (demo/model.py), exported as a single indexed triangle strip in public/models/path-traced-sculpture/fold.glb. No third-party assets.',
  sources: [
    {
      title: 'ACES Filmic Tone Mapping Curve',
      authors: ['Krzysztof Narkowicz'],
      year: 2016,
      url: 'https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/',
    },
  ],
  derivation: {
    equations: [
      'World +Y is up. The orbit camera aims at 1.81 metres. Display only: a 7 by 7 bilateral estimate fades into unfiltered tone-mapped radiance from sample 4 to 64, followed by a radial vignette.',
    ],
  },
  frameMs: null,
  thumb: { warmupFrames: 32 },
} as const satisfies ExampleItemMeta;
