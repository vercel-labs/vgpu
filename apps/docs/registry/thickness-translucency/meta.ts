import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'thickness-translucency',
  title: 'Thickness translucency',
  kind: 'primitive',
  category: 'shading',
  description:
    'Light glowing through thin things like leaves and grass blades when they are lit from behind.',
  dependencies: [],
  files: {
    wgsl: 'thickness-translucency.wgsl',
    typescript: 'thickness-translucency.ts',
    page: ['page.tsx', 'demo/view.ts', 'demo/leaf.wgsl'],
    tests: ['reference.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Approximating Translucency for a Fast, Cheap and Convincing Subsurface Scattering Look',
      authors: ['Colin Barré-Brisebois', 'Marc Bouchard'],
      year: 2011,
      url: 'https://colinbarrebrisebois.com/wp-content/uploads/2022/06/gdc2011-approximatingtranslucency-1.pdf',
    },
  ],
  derivation: {
    equations: ['H = L + distortion N; transmitted fraction = mask (ambient + scale saturate(−V · H)^power).'],
    note: 'L and V point from the surface to the light and eye. Bright masks transmit more.',
  },
  licence: 'MIT',
  provenance: 'Independent implementation from the GDC presentation, with a procedural mask on the card.',
  screening: {
    checked: '2026-12-12',
    verdict: 'clear',
    patents: [
      {
        searched: 'Local thickness translucency and inverted ambient occlusion',
        result: 'None found; US10970913 and US11620786 concern texture-space tracing instead.',
      },
    ],
    copied: [],
  },
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
