import type { PrimitiveItemMeta } from '../../lib/item-meta';

const font = 'https://github.com/vercel/geist-font/tree/1.2.0';
export const meta = {
  slug: 'quadratic-glyph-coverage', title: 'Quadratic glyph coverage', kind: 'primitive', category: 'text',
  description: 'Draw directly from quadratic outlines at any zoom. Two orthogonal rays evaluate fractional winding without an atlas.',
  dependencies: [],
  files: {
    wgsl: 'quadratic-glyph-coverage.wgsl', typescript: 'quadratic-glyph-coverage.ts',
    page: ['page.tsx','demo/picture.ts','demo/outline.ts','demo/ofl.txt','demo/glyph.wgsl'],
    tests: ['gpu.test.ts','reference.ts','alphabet.test.ts','demo/alphabet.ts'],
  },
  sources: [{title: 'GPU-Centered Font Rendering Directly from Glyph Outlines',
    authors: ['Eric Lengyel'], year: 2017, url: 'https://jcgt.org/published/0006/02/02/paper.pdf'}],
  derivation: {equations: [
    'B(t) = (1−t)²P + 2t(1−t)Q + t²R. Solve By(t) = sample.y. The signs of the three translated ordinates select eligible roots.',
    'Accumulate signed saturate(0.5 + (Bx(t) − sample.x) × pixelsPerEm.x); swap axes and average the absolute winding fractions.',
  ]},
  licence: 'MIT', provenance: 'Written from the paper without reference shader code. The demo uses one Geist SemiBold 1.2.0 outline (SIL OFL 1.1, demo/ofl.txt).',
  screening: {
    verdict: 'clear', checked: '2026-12-12',
    patents: [{searched: 'Quadratic glyph outlines, Lengyel', result: 'US10373352 dedicated to the public domain by terminal disclaimer on 2026-03-17 per author.', url: 'https://terathon.com/blog/decade-slug.html'}],
    copied: [{what:'Demo and tests: Geist SemiBold ampersand and Regular alphabet',licence:'SIL OFL 1.1',url:font,notice:'demo/ofl.txt'}],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
