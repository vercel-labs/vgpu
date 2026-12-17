import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'strand-anisotropic-highlights',
  title: 'Strand anisotropic highlights',
  category: 'shading',
  kind: 'primitive',
  description: 'Tilt the strand tangent to split a reflection into tip and root highlights on hair, fur or brushed surfaces.',
  dependencies: [],
  files: {
    wgsl: 'strand-anisotropic-highlights.wgsl',
    typescript: 'strand-anisotropic-highlights.ts',
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/study.wgsl', 'demo/noise.wgsl'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Rendering Fur with Three Dimensional Textures',
      authors: ['James T. Kajiya', 'Timothy L. Kay'], year: 1989,
      url: 'https://www.cs.drexel.edu/~deb39/Classes/Papers/p271-kajiya.pdf#page=6',
      note: 'Page 276, equations 14–15: cylindrical diffuse and reflection cone.',
    },
    {
      title: 'Practical Real-Time Hair Rendering and Shading',
      authors: ['Thorsten Scheuermann'], year: 2004,
      url: 'https://history.siggraph.org/wp-content/uploads/2022/12/2004-Talks-Scheuermann_Practical-Real-Time-Hair-Rendering-and-Shading.pdf',
      note: 'Hair shading: two oppositely shifted tangents with texture variation.',
    },
  ],
  derivation: {
    equations: [
      'T′ = normalize(T + s N), with root-to-tip T perpendicular to N; positive s for tip, negative for root.',
      'D = sqrt(max(0, 1 − (T·L)²)) for unit directions.',
      'H = normalize(L + V), c = T′·H, S = smoothstep(−1, 0, c) max(0, 1 − c²)^(p/2), p > 0.',
    ],
    note: 'The half-vector approximation preserves the peak but not the original Kajiya–Kay cone falloff. At c = −0.5, p = 2, S = 0.375.',
  },
  licence: 'MIT',
  provenance: 'Independent implementation of Kajiya–Kay diffuse and the real-time half-vector variant with Scheuermann’s tangent shifts. No copied code or texture data.',
  screening: {
    verdict: 'unsure', checked: '2026-12-16', copied: [],
    patents: [
      { searched: 'ATI/AMD, Scheuermann, shifted tangent (roadmap, 2026-12-13)', result: 'None found.' },
      { searched: 'Microsoft hair shading (roadmap)', result: 'US6940508B2 expired 2021-09-12.',
        url: 'https://patents.google.com/patent/US6940508B2/en' },
      { searched: 'Disney hair lobes (roadmap)', result: 'US8674988B2 and US20130215139A1 describe offline Marschner-based lobes, not used here.' },
      { searched: 'CN106815883B, game hair highlight offset, Google Patents',
        result: 'Listed active, anticipated expiry 2036-12-07. Claims 1 and 6 require two-channel transparency and mesh segmentation; these helpers perform neither.',
        url: 'https://patents.google.com/patent/CN106815883B/en' },
    ],
  },
  frameMs: 0.277, // 2026-12-16, M5 Max Metal, 720p demo median encode to completion after warmup.
} as const satisfies PrimitiveItemMeta;
