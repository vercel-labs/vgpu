import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'tonal-art-map-hatching',
  title: 'Tonal art map hatching',
  kind: 'primitive',
  category: 'shading',
  description:
    'Shade a surface with ink strokes that stay in place as the light and camera move. Build nested tiled textures in TypeScript and blend six ink samples in WGSL.',
  dependencies: [],
  uses: ['pcg-hash'],
  files: {
    wgsl: 'hatching.wgsl',
    typescript: 'hatching.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/picture.wgsl'],
    tests: ['hatching.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Real-Time Hatching',
      authors: ['Emil Praun', 'Hugues Hoppe', 'Matthew Webb', 'Adam Finkelstein'],
      year: 2001,
      venue: 'SIGGRAPH',
      url: 'https://hhoppe.com/hatching.pdf',
    },
  ],
  derivation: {
    equations: [
      'Sections 3–4: copy the lighter layer; at each successive doubling of resolution replay all coarser marks in UV space at constant texel width. Target mean ink for layer j (one-based) = 0.84 j / tones.',
      'Section 5: x = 6 clamp(darkness,0,1); w_j = max(0,1−|x−j|); paper = 1−Σ w_j ink_j. Darkness 0.25 mixes the first two layers equally.',
    ],
    note: 'Toroidal line rasterization with maximum coverage. Score candidates at the current level rather than over image pyramids. Six R8 layers instead of two RGB textures; use caller UVs and per-fragment lighting.',
  },
  licence: 'MIT',
  provenance:
    'Original implementation from sections 3–5 of the paper, using the registry PCG hash for candidate placement. No copied textures or code.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-13',
    patents: [
      {
        searched: 'Praun, Hoppe, Webb, Finkelstein, Microsoft, tonal art maps, lapped textures',
        result:
          'None found. Citing Microsoft texture patents US7161601B2, US7477794B2 and US7400330B2 have lapsed. Paper published in 2001.',
      },
    ],
    copied: [],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
