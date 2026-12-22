import type { ExampleItemMeta } from '../../../lib/item-meta';
export const meta = {
  slug: 'reef', title: 'Reef', kind: 'example', category: 'water',
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 4 } },
  uses: ['boids','curl-noise','pyramid-bloom','stable-fluids'], dependencies: ['vgpu'],
  description: 'A school of 2,304 yellow-tailed fusiliers passes a grey shark over a coral garden. Drag to circle the reef, scroll to swim closer.',
  files: {
    wgsl:'reef.wgsl',typescript:'reef.ts',passes:['passes/fauna.wgsl','passes/water.wgsl','passes/garden.wgsl','passes/dust.wgsl','passes/track.wgsl','passes/light.wgsl','passes/grade.wgsl'],
    page:['page.tsx','demo/picture.ts','demo/orbit-controls.ts'],demo:['demo/model.py','demo/render.ts'],tests:['gpu.test.ts','reef.test.ts'],
  },
  provenance:'Original ring lofts and fin profiles in demo/model.py. The two embedded glTF meshes are generated locally; no external assets.',
  licence:'MIT',
} as const satisfies ExampleItemMeta;
