import type { ExampleItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'courtyard',
  title: 'Courtyard',
  kind: 'example',
  category: 'lighting',
  uses: ['depth-footprint', 'ggx-microfacet-brdf', 'luma-edge-aa', 'pcss-shadows', 'moment-shadow-mapping', 'scalable-ambient-obscurance', 'sky-view-lut'],
  dependencies: ['vgpu'],
  description:
    'Orbit a potted orange tree and a café table under an arcade. Compare contact-hardening and moment shadows as the sun drops, or isolate ambient visibility.',
  files: {
    wgsl: 'courtyard.wgsl',
    typescript: 'courtyard.ts',
    passes: ['passes/shadow.wgsl', 'passes/surfaces.wgsl', 'passes/lighting.wgsl'],
    demo: ['demo/model.py', 'demo/live.ts'],
    page: ['page.tsx'],
    tests: ['courtyard.test.ts', 'gpu.test.ts'],
  },
  licence: 'MIT',
  provenance: 'Original mesh from demo/model.py, seed 587. Static metre-scale geometry, no external artwork.',
} as const satisfies ExampleItemMeta;
