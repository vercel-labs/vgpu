import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'volume-loop',
  title: 'Volume loop',
  category: 'simulation',
  kind: 'primitive',
  description: 'Record a 3D simulation once and play it back forever, without a seam, for the price of two texture reads.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'volume-loop.wgsl',
    typescript: 'volume-loop.ts',
    passes: ['passes/take.wgsl', 'passes/file.wgsl'],
    page: ['page.tsx', 'demo/view.ts', 'demo/view.wgsl', 'demo/pack.wgsl'],
    tests: ['gpu.test.ts', 'ball.wgsl', 'probe.wgsl'],
  },
  sources: [
    { title: 'Video Textures', authors: ['Arno Schödl', 'Richard Szeliski', 'David H. Salesin', 'Irfan Essa'], year: 2000, venue: 'SIGGRAPH 2000', doi: '10.1145/344779.345012', term: 'loops that cross-fade over their seam, for video' },
  ],
  derivation: {
    equations: [
      'take k < frames: R_k = S_k; take frames + i: R_i ← mix(S_(frames + i), R_i, w), i < overlap',
      'w = smoothstep(0, 1, (i / overlap − order (1 − fade)) / fade), order = how far along from → to this place lies',
      'V(x, t) = mix(R_a(x − u f Δ), R_b(x + u (1 − f) Δ), f), a = ⌊t / Δ⌋, f = the rest, b the frame after a, Δ = seconds / frames',
    ],
    note: 'By hand: 40 frames over 80 s are 2 s apart. At t = 79 s the loop is halfway from frame 39 to frame 0, which holds take 40: the one that followed it.',
  },
  licence: 'MIT',
  provenance: 'Original code. Cross-fading a loop over its seam is known from video; here it is for volumes, and the change-over can travel with the flow.',
  frameMs: null as number | null, // Two reads in the caller's own shader; no pass of its own while playing.
} as const satisfies PrimitiveItemMeta;
