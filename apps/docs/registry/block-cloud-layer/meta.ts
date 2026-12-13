import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'block-cloud-layer',
  title: 'Block cloud layer',
  kind: 'primitive',
  category: 'sky',
  description:
    'Build drifting banks from solid stacked boxes. Trace the closest face and light it with a flat directional palette.',
  dependencies: [],
  uses: ['ray-primitive-intersections'],
  files: {
    wgsl: 'block-cloud-layer.wgsl',
    typescript: 'block-cloud-layer.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/cloud.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [],
  derivation: {
    equations: [
      'Original stacked slab model: center(t) = center + velocity * seconds, half-size constant.',
      'Use the nearest nonnegative entry from the ray primitive; the latest entering slab gives the outward normal.',
      'Face tint = shade + (lit-shade) clamp(dot(normal,toSun),0,1).',
    ],
  },
  provenance:
    'Original box profiles, motion and flat-face shading. Slab intersection from the registry; no copied data or code.',
  licence: 'MIT',
  screening: {
    verdict: 'clear',
    checked: '2026-12-13',
    patents: [
      {
        searched: 'Box and voxel cloud rendering, drifting sky layers',
        result: 'None found for opaque slabs. Does not use the textured multiscattering model in CN104143205A.',
      },
    ],
    copied: [],
  },
  // M5 Max, 1280×720 preview, median of 60 submissions to settled, 2026-12-13.
  frameMs: 0.893,
} as const satisfies PrimitiveItemMeta;
