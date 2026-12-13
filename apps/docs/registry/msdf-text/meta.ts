import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'msdf-text',
  title: 'Multi-channel distance field text',
  kind: 'primitive',
  category: 'text',
  description:
    'Compare a single distance on the left with three on the right. Lay out a line of type with advances and optional kerning when the atlas supplies pairs.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'msdf-text.wgsl',
    typescript: 'msdf-text.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/study-view.ts', 'demo/study.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Shape decomposition for multi-channel distance fields',
      authors: ['Viktor Chlumský'],
      year: 2015,
      url: 'https://hdl.handle.net/10467/62770',
    },
  ],
  derivation: { equations: ['coverage = clamp(0.5 + (median(rgb) − 0.5) max(1, screenPxRange), 0, 1)'] },
  licence: 'MIT; Geist SemiBold atlas and test outline: SIL OFL 1.1 (OFL.txt)',
  provenance:
    'Original reconstruction and layout. Geist SemiBold from apps/docs/app/[lang]/og/[...slug]/geist-sans-semibold.ttf (https://github.com/vercel/geist-font). Offline msdf-atlas-gen 1.4, -chars "[32,90]" -size 32 -pxrange 5 -type mtsdf -yorigin top. Raw RGBA encoded as base64 alongside the metrics.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'Chlumský multi-channel distance fields', result: 'None found' }],
    copied: [
      {
        what: 'Geist SemiBold atlas and outline',
        licence: 'SIL OFL 1.1',
        url: 'https://github.com/vercel/geist-font/blob/main/OFL.txt',
        notice: 'OFL.txt',
      },
    ],
  },
  // M5 Max, 2026-12-13: 1280×720 study, median of 100 settled frames after 10 warmups.
  frameMs: 0.484 as number | null,
} as const satisfies PrimitiveItemMeta;
