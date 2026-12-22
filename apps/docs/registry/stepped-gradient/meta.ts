import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'stepped-gradient',
  title: 'Stepped gradient',
  kind: 'primitive',
  category: 'shading',
  description:
    'Turn a smooth gradient into a fixed number of bands, for contours, toon light falloff and posterised colour.',
  dependencies: [],
  files: {
    wgsl: 'stepped-gradient.wgsl',
    typescript: 'stepped-gradient.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/card.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [],
  derivation: {
    equations: [
      'Original composition: q(x)=floor(clamp(x,0,1)*(levels-1)+0.5)/(levels-1).',
      'Box coverage = q(1-max(abs(offset)-halfSize)/falloff); at zero falloff include the boundary.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original scalar rounding and rectangular distance arithmetic, without lookup tables or borrowed code.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-13',
    patents: [
      {
        searched: 'Uniform quantisation of shading ramps, posterisation, rectangular light gradients',
        result: 'None found for the scalar operation. Image reconstruction in US7639872B1 is not used.',
      },
    ],
    copied: [],
  },
  // M5 Max, 1280×720 preview, median of 60 submissions to settled, 2026-12-14.
  frameMs: 0.41,
} as const satisfies PrimitiveItemMeta;
