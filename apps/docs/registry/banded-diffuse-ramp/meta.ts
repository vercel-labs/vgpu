import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'banded-diffuse-ramp', title: 'Banded diffuse ramp', kind: 'primitive', category: 'shading',
  description:
    'Cartoon lighting: split diffuse light into two, three or four flat tones with crisp edges between them.',
  dependencies: [],
  files: {
    wgsl: 'banded-diffuse-ramp.wgsl', typescript: 'banded-diffuse-ramp.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/study.wgsl'], tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{ title: 'Stylized Rendering Techniques for Scalable Real-Time 3D Animation',
    authors: ['Adam Lake', 'Carl Marshall', 'Mark Harris', 'Marc Blackstein'], year: 2000,
    url: 'https://markmark.net/npar/npar2000_lake_et_al.pdf' }],
  derivation: { equations: ['x = clamp(N·L + offset, 0, 1)', 'w = length(gradient(x))',
    'level[0] + sum(deltaLevel * clamp(0.5 + (x - threshold)/w, 0, 1))'],
    note: 'Section 3.1, evaluated per fragment with an added offset and box filter. Zero width selects the upper band at equality.' },
  licence: 'MIT', provenance: 'Original implementation from the diffuse texture coordinate and a box integral.',
  screening: { verdict: 'unsure', checked: '2026-12-13', copied: [], patents: [
    { searched: 'Diffuse texture and threshold shading', result: 'Expired: US7098925B1 (2018), US6975328B2 (same 2000 filing), US7190374B2 (2019), US6593924B1 (2019), US5966134A (2016), US7446767B2 (2025).' },
    { searched: 'Coupled offset maps', result: 'CN107749077B active in China to 2037; no map offsets both diffuse and highlight.' },
  ] }, frameMs: 0.43, // Full demo, M5 Max Metal, 2026-12-13.
} as const satisfies PrimitiveItemMeta;
