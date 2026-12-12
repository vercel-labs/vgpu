import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'bezier-blade-grass',
  title: 'Bézier blade grass',
  kind: 'primitive',
  category: 'geometry',
  description:
    'Place curved blades on a height grid, bend them in gusts and draw the visible strips at two levels of detail.',
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 2 } },
  dependencies: ['vgpu'],
  uses: ['pcg-hash', 'improved-perlin-noise'],
  files: {
    wgsl: 'bezier-blade-grass.wgsl',
    typescript: 'bezier-blade-grass.ts',
    passes: ['passes/place.wgsl', 'passes/simulate.wgsl', 'passes/draw.wgsl'],
    page: ['page.tsx', 'demo/view.ts'],
    tests: ['gpu.test.ts', 'passes.test.ts', 'probe.wgsl', 'reference.ts'],
  },
  sources: [
    {
      title: 'Responsive Real-Time Grass Rendering for General 3D Scenes',
      authors: ['Klemens Jahrmann', 'Michael Wimmer'],
      year: 2017,
      url: 'https://www.cg.tuwien.ac.at/research/publications/2017/JAHRMANN-2017-RRTG/JAHRMANN-2017-RRTG-draft.pdf',
    },
  ],
  derivation: {
    equations: [
      'P(t)=root+2t(1-t)middle+t²tip; width factor 1-t².',
      'Tip velocity = stiffness(rest-tip) + h(front/4-up) + wind(1-|cos(angle)|)tip.y/h.',
      'Scale both offsets by 3h/(2 chord + control polygon length).',
    ],
    note: 'Y up, metres, seconds. Wind only on a height grid; symmetric taper about the centreline instead of the one-sided profile of eq. 23; fixed strips replace tessellation. Use the rejection direction in the text of section 6.',
  },
  licence: 'MIT',
  provenance: 'Independent implementation from sections 5 and 6, without demonstration code.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Bézier grass blade simulation and indirect drawing',
        result: 'None found for wind-only blades; US10839587B2 describes a different interaction.',
      },
    ],
    copied: [],
  },
  // M5 Max, 2026-12-12, 200k blades at 720p, median of 40 GPU timestamp intervals after warmup.
  frameMs: 1.18,
} as const satisfies PrimitiveItemMeta;
