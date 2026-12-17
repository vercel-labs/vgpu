import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'interior-mapping',
  title: 'Interior mapping',
  kind: 'primitive',
  category: 'raytracing',
  description:
    'Trace a sightline through a flat opening. Wall coordinates give the recess depth; a nearer layer carries the floating ring.',
  dependencies: [],
  files: {
    wgsl: 'interior-mapping.wgsl',
    typescript: 'interior-mapping.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/recess.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Interior Mapping',
      authors: ['Joost van Dongen'],
      year: 2008,
      url: 'https://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf',
    },
  ],
  derivation: {
    equations: [
      'At z into the unit opening, xy=entry+slope*z. Take the smallest positive exit depth or zero when pointing out of an edge.',
      'A plane parallel to the opening is visible before the exit, never through a wall.',
    ],
  },
  provenance:
    'Original single-cell local-plane implementation of interior mapping and the furniture plane. No textures or source code copied.',
  licence: 'MIT',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-14',
    patents: [
      {
        searched: 'US10380790B2 / EP3238179B1, procedural window lighting',
        result:
          'No facade cutout texture, floor inference from windows or composited lighting layer; the caller supplies one opening.',
      },
      {
        searched: 'US12293452B2, room shaders',
        result:
          'One ray and an optional plane, without copying, rescaling or joining rooms or offsetting reflections.',
      },
    ],
    copied: [],
  },
  // M5 Max, 1280×720 preview, median of 60 submissions to settled, 2026-12-14.
  frameMs: 0.639,
} as const satisfies PrimitiveItemMeta;
