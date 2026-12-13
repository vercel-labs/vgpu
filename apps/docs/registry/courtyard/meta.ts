import type { ExampleItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'courtyard',
  title: 'Courtyard',
  kind: 'example',
  category: 'lighting',
  uses: [
    'pcss-shadows',
    'moment-shadow-mapping',
    'scalable-ambient-obscurance',
    'sky-view-lut',
    'ggx-microfacet-brdf',
  ],
  dependencies: ['vgpu'],
  description:
    'Orbit a citrus tree and a café table under an arcade. Compare contact-hardening and moment shadows as the sun drops, or isolate ambient visibility.',
  files: {
    wgsl: 'courtyard.wgsl',
    typescript: 'courtyard.ts',
    passes: [
      'passes/shadow.wgsl',
      'passes/surfaces.wgsl',
      'passes/visibility.wgsl',
      'passes/lighting.wgsl',
      'passes/resolve.wgsl',
    ],
    demo: ['demo/model.py', 'demo/live.ts'],
    page: ['page.tsx'],
    tests: ['courtyard.test.ts', 'gpu.test.ts'],
  },
  licence: 'MIT',
  provenance: 'Original mesh from demo/model.py, seed 1221. Static metre-scale geometry, no external artwork.',
} as const satisfies ExampleItemMeta;
