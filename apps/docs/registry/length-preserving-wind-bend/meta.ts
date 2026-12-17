import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'length-preserving-wind-bend',
  title: 'Length-preserving wind bend',
  kind: 'primitive',
  category: 'terrain',
  description:
    'Bend a plant in a gust without stretching it away from its root. Add separate motion to leaves and their edges.',
  dependencies: [],
  files: {
    wgsl: 'length-preserving-wind-bend.wgsl',
    page: [
      'page.tsx',
      'demo/picture.ts',
      'demo/garden.wgsl',
      'demo/meadow.ts',
      'demo/model.py',
      'demo/plants.json',
      'demo/noise.wgsl',
      'demo/radiance.wgsl',
      'demo/shadow.wgsl',
      'demo/sky.wgsl',
      'demo/valley.wgsl',
      'demo/wind.wgsl',
    ],
    tests: ['gpu.test.ts', 'meadow.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Vegetation Procedural Animation and Shading, GPU Gems 3, chapter 16',
      authors: ['Tiago Sousa'],
      year: 2008,
      url: 'https://developer.nvidia.com/gpugems/gpugems3',
    },
  ],
  derivation: {
    equations: [
      'Y up, h = max(y,0) × bendScale. Our variant offsets XZ by wind × ((1+h)²−1)² and rescales to the original radius. Unlike (1+h)⁴−(1+h)², this response has zero slope at the root. At (0,1,0), scale 1 and wind (1/9,0), the tip moves to (1,1,0)/√2.',
      'Smooth the unit triangle T = 1−|2 fract(cycles)−1| with T²(3−2T). Sum two waves minus one per channel: 1.975 and 0.793 Hz along the normal, 0.375 and 0.193 Hz vertically.',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original WGSL variant of the chapter’s bend, with a flatter response near the root, centered wave pairs, independent phases and Y up. No listings reused.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-17',
    patents: [
      {
        searched: 'Registry ROADMAP: length-preserving-wind-bend',
        result: 'Cleared in the roadmap; no separate search.',
      },
    ],
    copied: [],
  },
  // Apple M5 Max, 2026-12-17. 1280×720 preview, median frame through settled, 60 frames after 10 warmups.
  frameMs: 1.628,
} as const satisfies PrimitiveItemMeta;
