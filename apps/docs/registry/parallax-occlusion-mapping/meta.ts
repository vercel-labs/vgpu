import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'parallax-occlusion-mapping', title: 'Parallax occlusion mapping', kind: 'primitive', category: 'shading',
  description:
    'Real depth on a flat surface from a height map, with self-shadowing, for bricks, stones and tiles.',
  dependencies: [],
  files: {
    wgsl: 'parallax-occlusion-mapping.wgsl', typescript: 'parallax-occlusion-mapping.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/picture.wgsl'],
    tests: ['relief.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Practical Parallax Occlusion Mapping with Approximate Soft Shadows for Detailed Surface Rendering',
      authors: ['Natalya Tatarchuk'], year: 2006, note: 'Source read: chapter 5, sections 5.4.1 and 5.4.2.',
      url: 'https://advances.realtimerendering.com/s2006/Chapter5-Parallax_Occlusion_Mapping_for_detailed_surface_rendering.pdf',
    },
    {
      title: 'Dynamic Parallax Occlusion Mapping with Approximate Soft Shadows',
      authors: ['Natalya Tatarchuk'], year: 2006, note: 'Original I3D publication, not opened.',
      doi: 'https://doi.org/10.1145/1111411.1111423',
    },
  ],
  derivation: { equations: [
    'UV(d) = UV(0) - d scale view.xy / max(view.z, 0.05). Count interpolates from maximum at grazing to minimum overhead.',
    'First zero of gap = 1 - d - H by linear interpolation: previousGap / (previousGap - gap).',
    'Visibility approximation at fractions f toward the light: 1 - max saturate((H - 1 + d (1-f)) / f).',
  ] },
  screening: {
    verdict: 'clear', checked: '2026-12-12', copied: [],
    patents: [{ searched: 'Tatarchuk, parallax occlusion mapping', result: 'None found.' }],
  },
  licence: 'MIT', provenance: 'Original implementation from the chapter. Distance weighting and grazing limit chosen here.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
