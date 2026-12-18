import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug: 'after-rain', title: 'After rain', kind: 'example', category: 'post',
  description: 'A sunset on the water through wet glass. Focus travels between the drops on the pane and the clouds over the horizon.',
  dependencies: ['vgpu'],
  uses: ['adaptive-cloud-layer','sky-view-lut','microfacet-water','gerstner-waves','raymarched-cloud-layer','bokeh-gather-dof','pyramid-bloom'],
  files: {
    wgsl: 'after-rain.wgsl', typescript: 'after-rain.ts',
    passes: ['passes/coast.wgsl','passes/glass.wgsl','passes/grade.wgsl'],
    page: ['page.tsx','demo/live.ts'], tests: ['gpu.test.ts','after-rain.test.ts'],
  },
  derivation: { equations: [
    'Sample two wave scales on the ray intersection with y=0. Combine slopes before reflecting the sky and hemispherical cloud chart.',
    'Each camera-space cell has one warped cap. Its local coordinates reverse the background image. The pane sits at 0.55 m and the backdrop at 200 m.',
    'Interpolate reciprocal focus distance between glass and infinity over ten seconds. Apply bloom after the lens and a contrast curve after bloom.',
  ] },
  licence: 'MIT', provenance: 'Original procedural scene. No models or external textures. The bead field uses the existing cloud PCG helper.',
} as const satisfies ExampleItemMeta;
