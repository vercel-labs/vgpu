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
      's = tip.xz / tip.y; drive = front.xz/4 + wind.xz (1−|cos(angle)|) tip.y/h² + unit(tip).xz.',
      's′ = (s + dt drive)/(1 + dt stiffness); d = unit((s′.x, 1, s′.y)); m = max(0.05, 1 − |d.xz|).',
      'For chord c, (2c + cm + c|d − m up|)/3 = h. Set middle = cm up, tip = c d.',
    ],
    note: 'Y up, metres, seconds. Wind only on a height grid; symmetric taper about the centreline instead of the one-sided profile of eq. 23; fixed strips replace tessellation. Use the rejection direction in the text of section 6.',
  },
  licence: 'MIT',
  provenance: 'Original slope dynamics and curve construction. Wind, length estimate and visibility from sections 5 and 6; no demonstration code.',
  screening: {
    verdict: 'unsure',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'Position-based dynamics, estimated next position, plurality of constraints (roadmap and Google Patents)',
        result:
          'US7616204B2 (Nvidia), claim 1 includes updating an estimated next position using multiple constraints. The simulation advances a two-component slope, then constructs the control point and tip from an upward direction and a chord length. It stores no tip velocity.',
        url: 'https://patents.google.com/patent/US7616204B2/en',
      },
      {
        searched: 'Bézier grass blade simulation and indirect drawing',
        result: 'US10839587B2 describes interaction through a ripple image. These blades use a procedural wind field.',
      },
    ],
    copied: [],
  },
  // Apple M5 Max, Node/Metal, 2026-12-17. Wall ms/frame, 1280×720 demo at dt=1/60, including draw.
  // Median of 12 interleaved runs per build (30 warmups, median of three 120-frame batches, queue drained
  // per batch). Canary 1.244. Large run-to-run variation; not isolated GPU time.
  frameMs: 1.312,
} as const satisfies PrimitiveItemMeta;
