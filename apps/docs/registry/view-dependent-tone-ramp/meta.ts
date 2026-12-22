import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'view-dependent-tone-ramp', title: 'View-dependent tone ramp', kind: 'primitive', category: 'shading',
  description:
    'Toon shading with a second axis: fade detail with distance or add a rim light without moving the light.',
  dependencies: [], uses: ['banded-diffuse-ramp'],
  files: {
    wgsl: 'view-dependent-tone-ramp.wgsl', typescript: 'view-dependent-tone-ramp.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/study.wgsl'], tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{ title: 'X-Toon: An Extended Toon Shader', authors: ['Pascal Barla','Joëlle Thollot','Lee Markosian'],
    year: 2006, url: 'https://maverick.inria.fr/Publications/2006/BTM06a/x-toon.pdf' }],
  derivation: { equations: ['D = 1 − log(z/near)/log(far/near)', 'D = |N·V|^r or |R·V|^s',
    'normal = normalize(mix(simple, detailed, D))', 'tone = bandedDiffuse(x, mix thresholds and levels by D, width)'] },
  licence: 'MIT', provenance: 'Original four-column, two-row implementation of the detail maps in sections 3 and 4.',
  screening: { verdict: 'clear', checked: '2026-12-13', copied: [], patents: [
    { searched: 'Two-dimensional lighting and detail texture', result: 'None found; related US6975328B2 expired.' },
  ] }, frameMs: 0.60, // Full demo, M5 Max Metal, 2026-12-14.
} as const satisfies PrimitiveItemMeta;
