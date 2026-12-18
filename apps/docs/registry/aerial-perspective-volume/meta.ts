import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the aerial-perspective volume primitive. */
export const meta = {
  slug: 'aerial-perspective-volume',
  title: 'Aerial perspective volume',
  kind: 'primitive',
  category: 'sky',
  description:
    'The air between the camera and a surface, from the same atmosphere as sky-view-lut: a 32 x 32 x 32 volume laid over the picture holds the light the air adds and the fraction of the surface\'s light it lets through, per colour, for each view ray and distance. One compute pass per frame; WGSL functions to read it and composite (surface * transmittance + inscatter) with no bindings. Distant hills turn blue, and warm towards a low sun.',
  dependencies: ['vgpu'],
  uses: ['sky-view-lut'],
  files: {
    wgsl: 'aerial-perspective-volume.wgsl',
    passes: ['passes/aerial-perspective-volume.wgsl'],
    typescript: 'aerial-perspective-volume.ts',
    // The page (`/preview/primitives/aerial-perspective-volume`) and the card draw the same view.
    page: ['page.tsx', 'demo/terrain-view.ts', 'demo/terrain.wgsl'],
    tests: ['reference.test.ts', 'gpu.test.ts', 'reference.ts', 'sample-probe.wgsl'],
  },
  sources: [
    {
      term: 'The aerial-perspective volume, and the in-scattering integral with multiple scattering it stores',
      title: 'A Scalable and Production Ready Sky and Atmosphere Rendering Technique',
      authors: ['Sébastien Hillaire'],
      year: 2020,
      venue: 'Eurographics Symposium on Rendering (Computer Graphics Forum 39(4))',
      url: 'https://sebh.github.io/publications/',
      note: 'The paper\'s section and equation numbers are not cited: the contract\'s review could not check them against the PDF, and neither was it checked here.',
    },
  ],
  derivation: {
    extractedFrom: 'apps/docs/registry/examples/atmosphere',
    equations: [
      'texel (i, j, k) of W x H x D: the ray through screen point ((i + 0.5) / W, (j + 0.5) / H), v down, to the distance maxDistance ((k + 0.5) / D)^2 metres',
      'ray: normalize(forward + right (2u - 1) tan(fov / 2) aspect + up (1 - 2v) tan(fov / 2)), from the observer (0, observerHeight, 0) km',
      'the air ends at the nearer of the ground and the top of the atmosphere; each slice segment [d(k-1), d(k)] is cut there',
      'one midpoint step per segment: x = o + t direction, S = E (shadow T(r, muS) (mie pM(c) + rayleigh pR(c)) + Psi(r, muS) scattering), k = max(extinction, 1e-7), L += through (S - S e^(-k dt)) / k, through *= e^(-k dt)',
      'read: w = sqrt(distance / maxDistance); trilinear at (u, v, max(w, 0.5 / D)); under the first slice, inscatter and 1 - transmittance scaled by (w D / 0.5)^2; distance <= 0 gives no air',
      'composite: seen = surface * transmittance + inscatter',
    ],
    note: 'Contract: issue 518 of this repository (a per-call function for sky-view-lut), with its review applied and moved into a volume as the roadmap row asks. From the review: midpoint steps instead of 0.3-offset steps (finding 5); distance <= 0 answered before the direction is read (finding 7); worked values with the f32 observer height (finding 3); Beer-Lambert checked at the observer\'s height (finding 8); transmittance in [0, 1] (finding 11); no claim that a surface meets the sky without a seam (finding 1): the volume ends at maxDistance and a sea horizon from a low camera stays a line in clear air (finding 2). The ground hit uses the observer\'s radius directly: near the planet\'s radius length(vec3f(0, observerHeight, 0)) can be one f32 step (0.49 m) off, at about a quarter of camera heights (the review measured 475 of 2101 heights from 0 to 1025 m), which in sky-view-lut\'s ray-sphere moves a ground hit seen from 1 to 3 m up by 15 to 35%. Against 1024 midpoint steps the volume\'s march stays within 0.7% (inscatter) and 3.5e-4 (transmittance) for cameras at 2 m and 1500 m, suns from 60 to -3 degrees, rays from -3 to +20 degrees.',
  },
  licence: 'MIT',
  provenance:
    'Written for this repository on 2026-12-12 from the contract and review of issue 518, applied: the shared WGSL and the pass, then the CPU reference from the contract on top of sky-view-lut\'s CPU tables, compared on a native adapter by `gpu.test.ts`.',
  // The item has no frame of its own; the demo's frame is not its cost.
  frameMs: null as number | null,
  // `gpu.test.ts` ("the pass costs"): one 32^3 volume pass alone, median of 60 frames after 10 of warm-up,
  // wall-clock around frame() and gpu.settled(), so submit and wait are included: an upper bound.
  // Apple M5 Max (Metal, macOS 27.2.1), 2026-12-12.
  otherCostsMs: { volumePassUpperBound: 1.23 },
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'Hillaire, Epic, sky atmosphere lookup tables, aerial perspective volume', result: 'none found' }],
    copied: [],
  },
} as const satisfies PrimitiveItemMeta;
