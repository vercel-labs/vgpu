import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'histogram-preserving-tiling', title: 'Histogram-preserving tiling', kind: 'primitive', category: 'noise',
  description: 'Blend three translated patches of a scalar map while retaining its distribution of light and dark values.',
  dependencies: ['vgpu'], uses: ['pcg-hash'],
  files: {
    wgsl: 'histogram-preserving-tiling.wgsl', typescript: 'histogram-preserving-tiling.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/maps.ts', 'demo/stone.ts', 'demo/picture.wgsl'],
    tests: ['tiling.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [{
    title: 'High-Performance By-Example Noise using a Histogram-Preserving Blending Operator',
    authors: ['Eric Heitz', 'Fabrice Neyret'], year: 2018, url: 'https://hal.science/hal-01824773/document',
  }],
  derivation: { equations: [
    'Scalar transport T(x) = 1/2 + inverseNormalCDF(midrank(x))/6, clipped to bytes.',
    'For triangle weights w and translated samples X, output inverseT(1/2 + dot(w,T(X)-1/2)/length(w)).',
  ] },
  screening: {
    verdict: 'clear', checked: '2026-12-12', copied: [],
    patents: [{ searched: 'Heitz, Neyret, histogram-preserving blending, by-example noise', result: 'None found.' }],
  },
  licence: 'MIT', provenance: 'Original scalar derivation and procedurally generated stone. No third-party data.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
