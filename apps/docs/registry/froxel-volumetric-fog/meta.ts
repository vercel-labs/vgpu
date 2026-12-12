import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the froxel volumetric fog primitive. */
export const meta = {
  slug: 'froxel-volumetric-fog',
  title: 'Froxel volumetric fog',
  kind: 'primitive',
  category: 'sky',
  description:
    'Ground and height fog with the sun\'s light shafts, in a volume aligned with the camera: an inject pass puts the fog\'s light in each cell, from sky-view-lut\'s sun and sky and the caller\'s sun shadow map, and an integrate pass accumulates it front to back. WGSL with no bindings reads the result and composites (surface * transmittance + inscatter).',
  dependencies: ['vgpu'],
  uses: ['sky-view-lut'],
  files: {
    wgsl: 'froxel-volumetric-fog.wgsl',
    passes: ['passes/froxel-volumetric-fog-inject.wgsl', 'passes/froxel-volumetric-fog-integrate.wgsl'],
    typescript: 'froxel-volumetric-fog.ts',
    // The page (`/preview/primitives/froxel-volumetric-fog`) and the card draw the same view.
    page: ['page.tsx', 'demo/sun-view.ts', 'demo/view.wgsl', 'demo/shadow-map.wgsl', 'demo/scene.wgsl'],
    tests: ['fog.test.ts', 'gpu.test.ts', 'reference.ts', 'sample-probe.wgsl', 'shadow-fixture.wgsl'],
  },
  sources: [
    {
      term: 'The froxel volume, inject then integrate',
      title: 'Volumetric Fog: Unified Compute Shader-Based Solution to Atmospheric Scattering',
      authors: ['Bartlomiej Wronski'],
      year: 2014,
      venue: 'SIGGRAPH 2014 course: Advances in Real-Time Rendering in Games',
      url: 'https://advances.realtimerendering.com/s2014/index.html',
    },
    {
      term: 'The energy-conserving integration of each slice, (S - S e^(-sigma dt)) / sigma',
      title: 'Physically-based and Unified Volumetric Rendering in Frostbite',
      authors: ['Sébastien Hillaire'],
      year: 2015,
      venue: 'SIGGRAPH 2015 course: Advances in Real-Time Rendering in Games',
      url: 'https://www.ea.com/frostbite/news/physically-based-unified-volumetric-rendering-in-frostbite',
    },
    {
      term: 'Phase function',
      title: 'Diffuse radiation in the Galaxy',
      authors: ['Louis G. Henyey', 'Jesse L. Greenstein'],
      year: 1941,
      venue: 'Astrophysical Journal 93',
      doi: 'https://doi.org/10.1086/144246',
    },
  ],
  derivation: {
    equations: [
      'cell (i, j, k) of W x H x D: the camera ray through ((i + 0.5) / W, (j + 0.5) / H), v down, over [d(k - 1), d(k)], d(k) = maxDistance ((k + 0.5) / D)^2 m, d(-1) = 0',
      'inject, at the segment midpoint p: sigma = density exp(-max(p.y - baseHeight, 0) / falloff); S = albedo sigma (sun sunLight shadow(p) HG(g, d . s) + ambient skyAmbient / 2)',
      'HG(g, c) = (1 - g^2) / (4 pi (1 + g^2 - 2 g c)^(3/2)); sunLight = skyViewLutSunLight, skyAmbient = skyViewLutAmbient (sky irradiance / pi)',
      'shadow(p): the 2 x 2 texels of the sun\'s depth map around p, each 1 when depth(p) - bias <= the map, blended bilinearly (the GPU\'s less-equal comparison filter); 1 outside the map or when there is none',
      'integrate, front to back: L += T (S - S e^(-sigma dt)) / sigma, T *= e^(-sigma dt); the cell stores (L, T)',
      'read: w = sqrt(distance / maxDistance), trilinear at (u, v, max(w, 0.5 / D)), scaled by (w D / 0.5)^2 under the first slice; distance <= 0 gives no fog',
    ],
    note: 'The sky\'s light is taken as filling the upper half of the sphere with the radiance skyAmbient, so an even phase gives it half its weight; it is not shadowed. Extinction is grey: one transmittance for the three channels; the albedo tints only the scattered light. The injected volume is rgba16float: extinction below about 1e-4 per metre (height fog far above its base) becomes a half-float subnormal, with a few percent error. The sun\'s light and the sky\'s are read once per workgroup of 64 cells. No jitter and no temporal filtering: the result for a frame does not depend on earlier frames, so the roadmap\'s `pcg-hash` (for jitter) is not used, and it is not on canary yet. Against 2048 midpoint steps the 64 slices stay within 1e-4 for height fog and rays from -10 to +20 degrees.',
  },
  licence: 'MIT',
  provenance:
    'Written for this repository on 2026-12-12: the shared WGSL and the two passes, then the CPU reference from the contract (the pull request description), compared on a native adapter by `gpu.test.ts`.',
  frameMs: null as number | null,
  // `gpu.test.ts` ("the two passes cost"): inject and integrate of the default 64 x 36 x 64 volume alone,
  // median of 60 frames after 10 of warm-up, wall-clock around frame() and gpu.settled(), so submit and
  // wait are included: an upper bound. Apple M5 Max (Metal, macOS 27.2.1), 2026-12-12.
  otherCostsMs: { passesUpperBound: 1.03 },
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      { searched: 'Wronski, Ubisoft, Hillaire, Electronic Arts, froxel, frustum-aligned volume', result: 'none found' },
      { searched: 'older fog patents', result: 'those from 2000 are past twenty years' },
    ],
    copied: [],
  },
} as const satisfies PrimitiveItemMeta;
