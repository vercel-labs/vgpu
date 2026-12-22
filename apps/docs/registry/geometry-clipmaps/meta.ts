import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'geometry-clipmaps', title: 'Geometry clipmaps', kind: 'primitive', category: 'terrain',
  description:
    'Nested terrain grids that follow the camera: full detail underfoot, fewer triangles in the distance.',
  dependencies: ['vgpu'], uses: [],
  files: {
    wgsl: 'clipmap.wgsl', typescript: 'clipmap.ts',
    page: ['page.tsx','demo/terrain-view.ts','demo/terrain.wgsl'], tests: ['gpu.test.ts','probe.wgsl'],
  },
  sources: [{ title: 'Geometry Clipmaps: Terrain Rendering Using Nested Regular Grids',
    authors: ['Frank Losasso','Hugues Hoppe'], year: 2004, url: 'https://www.hhoppe.com/geomclipmap.pdf' }],
  derivation: {
    equations: ['s = 2^level', 'center = 2s floor(camera / (2s))', 'xz = mix(p, 2s floor(p / (2s)), blend)'],
    note: 'Unlike §6.2, morph xz before sampling height rather than blending heights, use smoothstep over N/8−2 cells instead of a linear N/10 ramp, and collapse perimeter vertices instead of adding stitch triangles. No geometry cache: a procedural vertex stream skips each child square.',
  },
  licence: 'MIT', provenance: 'Original procedural implementation of nested regions with a collapsing perimeter.',
  screening: { verdict: 'clear', checked: '2026-12-13', patents: [{searched: 'Losasso, Hoppe geometry clipmaps',
    result: 'US7436405B2 expired 2024-09-27', url: 'https://patents.google.com/patent/US7436405B2/en'}], copied: [] },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
