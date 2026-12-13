import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'bokeh-gather-dof', title: 'Bokeh gather depth of field', kind: 'primitive', category: 'post',
  description: 'Focus a linear HDR image with a thin lens. Highlights outside focus take the shape of a round or bladed aperture.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'bokeh-gather-dof.wgsl', typescript: 'bokeh-gather-dof.ts',
    passes: ['passes/coc.wgsl', 'passes/gather.wgsl', 'passes/composite.wgsl'],
    demo: ['demo/render.ts'],
    page: ['page.tsx', 'demo/picture.ts', 'demo/display.wgsl', 'demo/lights.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [{ title: 'Next Generation Post Processing', authors: ['Jorge Jimenez'], year: 2014, url: 'https://advances.realtimerendering.com/s2014/index.html' }],
  derivation: { equations: [
    'Signed pixel radius = width * f² * (1 - focus/depth) / (2 * sensorWidth * fNumber * (focus - f)), all lengths in mm. Near is negative.',
    'Each source contributes clamp((radius+1-distance)/2,0,1) / max(4, apertureArea) to its field; normalized near colour covers the far field with the saturated sum of weights.',
  ] },
  screening: { verdict: 'clear', checked: '2026-12-12', patents: [{ searched: 'Jimenez, bokeh gather, circular separable depth of field (roadmap)', result: 'None found' }], copied: [] },
  licence: 'MIT', provenance: 'Independent thin-lens and two-field gather implementation from the talk, with analytic polygon coverage.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
