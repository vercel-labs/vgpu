import type { ExampleItemMeta } from '../../../lib/item-meta';

export const meta = {
  slug:'night-street', title:'Night street', kind:'example', category:'post',
  description:'Look past a noodle kiosk down a wet lane. Compare the overhead wires and the spokes of a bicycle with three anti-aliasing methods and half-resolution reconstruction.',
  dependencies:['vgpu'],
  uses:['pcss-shadows','sky-view-lut','froxel-volumetric-fog','ggx-microfacet-brdf','bokeh-gather-dof','pyramid-bloom',
    'temporal-reprojection-aa','luma-edge-aa','subpixel-morphological-aa','edge-adaptive-upscale'],
  files:{
    wgsl:'night-street.wgsl', typescript:'night-street.ts',
    passes:['passes/lamp.wgsl','passes/street.wgsl','passes/depth.wgsl','passes/grade.wgsl','passes/display.wgsl'],
    page:['page.tsx','demo/live.ts'], tests:['gpu.test.ts','night-street.test.ts'],
  },
  derivation:{ equations:[
    'Two orthographic lamp maps store axial metres and drive blocker-dependent soft shadows in both views.',
    'Metres, Y up, view down -Z. Reflect vertex height about the street, then sample the reflection through a world-space slope field.',
    'Depth in metres = 1/fragmentPosition.w. Focus and bloom linear radiance before compressing it with x/(x+0.68).',
    'Temporal mode averages linear tones with a stationary camera, resetting on camera changes. Spatial modes and enlargement operate on encoded tones.',
  ] },
  licence:'MIT', provenance:'Original street model, materials and lighting. Embedded glTF 2.0, one static mesh exported in Blender, no third-party assets.',
} as const satisfies ExampleItemMeta;
