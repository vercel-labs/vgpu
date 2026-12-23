import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'baked-subsurface',
  title: 'Baked subsurface scattering',
  kind: 'primitive',
  category: 'lighting',
  description:
    'Wax, skin, jade or marble in real time. The way light travels through a mesh is worked out once, in seconds; after that lights move freely.',
  dependencies: ['vgpu'],
  uses: ['random-walk-subsurface', 'sah-bvh', 'ray-primitive-intersections', 'pcg-hash'],
  files: {
    wgsl: 'types.wgsl',
    typescript: 'baked-subsurface.ts',
    passes: [
      'passes/sketch.wgsl',
      'passes/calibrate.wgsl',
      'passes/walk.wgsl',
      'passes/keep.wgsl',
      'passes/relief.wgsl',
      'passes/carve.wgsl',
      'passes/collect.wgsl',
      'passes/gather.wgsl',
      'passes/smooth.wgsl',
      'passes/spread.wgsl',
      'passes/ease.wgsl',
    ],
    page: [
      'page.tsx',
      'demo/view.ts',
      'demo/shapes.ts',
      'demo/lamp.wgsl',
      'demo/light.wgsl',
      'demo/solid.wgsl',
      'demo/ground.wgsl',
      'demo/shown.wgsl',
      'demo/copy.wgsl',
    ],
    tests: ['gpu.test.ts', 'pack-probe.wgsl'],
  },
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 3 } },
  sources: [
    {
      term: 'storing the light that passes between points of the surface, near and far apart',
      title: 'Interactive Rendering of Translucent Objects',
      authors: [
        'Hendrik P. A. Lensch',
        'Michael Goesele',
        'Philippe Bekaert',
        'Jan Kautz',
        'Marcus A. Magnor',
        'Jochen Lang',
        'Hans-Peter Seidel',
      ],
      year: 2002,
      venue: 'Pacific Graphics',
      url: 'http://graphics.stanford.edu/~lensch/proj/Disco/lensch_PG02.pdf',
    },
    {
      term: 'the walks themselves, through random-walk-subsurface',
      title: 'Practical and Controllable Subsurface Scattering for Production Path Tracing',
      authors: ['Matt Jen-Yuan Chiang', 'Peter Kutz', 'Brent Burley'],
      year: 2016,
      venue: 'SIGGRAPH Talks',
      url: 'https://media.disneyanimation.com/uploads/production/publication_asset/153/asset/siggraph2016SSS.pdf',
    },
  ],
  derivation: {
    equations: [
      'out(v) = Σ link(v, j) · light(j), and Σ link(v, j) is what all walks of v carried: none is left out',
      'j is a vertex within about 3.2 spacings, else a patch of about 8, 64, 512 or 4096 vertex areas, 2.8 times farther each; a patch averages the smaller ones inside it',
      'with too many links, those inside a patch merge into it where width / distance^1.5 is smallest, whatever light they carry, until the row fits',
      'links · (exact / found): what the same walks give on an endless flat surface, against the exact answer',
      'with a finer mesh: (out + beside · (light − coarse light)) · relief, where relief compares both meshes in even light',
    ],
    note: 'Walks start all over the area a vertex stands for. All vertices follow the same walks in their own frame, so what error is left varies smoothly. By hand: a large block of colour 0.5 lit by 1 everywhere gives 0.5.',
  },
  licence: 'MIT',
  provenance:
    'Original design and implementation. The 2002 paper gave the idea of stored transport; its texture filters and dipole model are not used. No third-party code or data.',
  // Per frame, once baked: 45,000 vertices, drawn through a mesh of 280,000. Apple M5 Max, 2026-12-23.
  frameMs: 0.35,
  otherCostsMs: { bakeInAll: 1120, firstPreview: 86 },
} as const satisfies PrimitiveItemMeta;
