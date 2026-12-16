import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'card-grass',
  title: 'Card grass',
  kind: 'primitive',
  category: 'terrain',
  description:
    'Draw a tuft of grass with three crossing planes. Move the tips together in the wind and cut out the blades without a texture.',
  dependencies: [],
  files: {
    wgsl: 'card-grass.wgsl',
    page: ['page.tsx', 'demo/picture.ts', 'demo/card.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Rendering Countless Blades of Waving Grass',
      authors: ['Kurt Pelzer'],
      year: 2004,
      url: 'https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-7-rendering-countless-blades-waving-grass',
    },
  ],
  derivation: {
    equations: [
      'Y up. Width axis = (cos(a),0,sin(a)), a = yaw + floor(i/6) π/3. Offset at height v = v times horizontal wind displacement.',
      'Seven tapered blades in a fan of width 0.64 + 0.36 v². Positive mask keeps the fragment.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original WGSL from the crossed-quad-grass description in the registry roadmap; procedural cutout, no listings or textures reused.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-16',
    patents: [
      {
        searched: 'Registry ROADMAP: crossed-quad-grass',
        result: 'Cleared there as a 2002 effect published in 2004. No separate search.',
      },
    ],
    copied: [],
  },
  // Apple M5 Max, 2026-12-16, 1280×720 preview: median submit to settled over 60 frames after 10 warmups.
  frameMs: 0.734,
} as const satisfies PrimitiveItemMeta;
