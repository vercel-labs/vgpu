import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'warm-cool-tone-shading',
  title: 'Warm-cool tone shading',
  kind: 'primitive',
  category: 'shading',
  description:
    'Illustration-style shading that turns warm toward the light and cool away from it, so shape reads even in shadow.',
  dependencies: [],
  files: {
    wgsl: 'warm-cool-tone-shading.wgsl',
    typescript: 'warm-cool-tone-shading.ts',
    demo: ['demo/render.ts', 'demo/picture.ts', 'demo/study.wgsl'],
    page: ['page.tsx'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{
    title: 'A Non-Photorealistic Lighting Model For Automatic Technical Illustration',
    authors: ['Amy Gooch', 'Bruce Gooch', 'Peter Shirley', 'Elaine Cohen'],
    venue: 'SIGGRAPH', year: 1998,
    url: 'https://users.cs.northwestern.edu/~ago820/SIG98/gooch98.pdf',
  }],
  derivation: {
    equations: [
      'cool = (0, 0, b) + alpha × baseColor',
      'warm = (y, y, 0) + beta × baseColor',
      'tone = mix(cool, warm, (1 + N·L) / 2)',
    ],
  },
  licence: 'MIT',
  provenance: 'Original implementation of Eq. 3 with Figure 8 defaults. With L toward the light, §4.4 gives warm at +1, reversing the weights printed in Eq. 2.',
  screening: {
    verdict: 'clear', checked: '2026-12-13', copied: [],
    patents: [{
      searched: 'Gooch, Shirley, Cohen, University of Utah, cool-to-warm, tone-based shading',
      result: 'None found. Published in 1998; a US filing would have expired by 2019.',
    }],
  },
  frameMs: 0.27, // 720p demo, median encode to completion, M5 Max Metal, 2026-12-16.
} as const satisfies PrimitiveItemMeta;
