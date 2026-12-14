import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'stylised-highlight-shapes', title: 'Stylised highlight shapes', kind: 'primitive', category: 'shading',
  description: 'Shape a hard reflection by moving, rotating, stretching, splitting or squaring the halfway vector.',
  dependencies: [],
  files: {
    wgsl: 'stylised-highlight-shapes.wgsl', typescript: 'stylised-highlight-shapes.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/study.wgsl'], tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{ title: 'Stylized Highlights for Cartoon Rendering and Animation', authors: ['Ken-ichi Anjyo','Katsuaki Hiramitsu'],
    year: 2003, url: 'http://dalab.se.sjtu.edu.cn/gp2019/reference/stylized_highlight.pdf' }],
  derivation: { equations: ['H = normalize(L + V) in the local tangent frame', 'mask = N·H > 1 − size',
    'split.xy = h.xy − sign(h.xy) * split', 'square.xy = h.xy * (1 − 4 k m² (1−m²)), m = max(|x|,|y|)'],
    note: 'Normalize after each deformation; the squaring term mirrors the exponent-two form into all quadrants.' },
  licence: 'MIT', provenance: 'Original tangent-frame formulation based on the paper’s vector operators.',
  screening: { verdict: 'clear', checked: '2026-12-13', copied: [], patents: [
    { searched: 'Highlight vector field and stylistic transforms', result: 'None found; CN101477705A only cites the paper. Japanese filings not searched.' },
  ] }, frameMs: 0.44, // Full demo, M5 Max Metal, 2026-12-13.
} as const satisfies PrimitiveItemMeta;
