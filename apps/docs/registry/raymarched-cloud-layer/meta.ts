import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the raymarched cloud layer primitive. */
export const meta = {
  slug: 'raymarched-cloud-layer',
  title: 'Raymarched cloud layer',
  kind: 'primitive',
  category: 'sky',
  uses: ['sky-view-lut'],
  description:
    'One layer of ray-marched cumulus and stratus between 1.6 and 4.2 km, lit by the sun and the sky of sky-view-lut, drawn at a reduced resolution into an rgba16float texture (premultiplied light and transmittance) that the experience composes behind its scene. WGSL functions for the noise, the density, the light and the march with no bindings, internal compute passes that generate the four noise textures on the first frame and a render pass that marches every texel every frame, and TypeScript that creates them and encodes the passes into the experience\'s own frame.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'raymarched-cloud-layer.wgsl',
    passes: [
      'passes/shape-noise.wgsl',
      'passes/detail-noise.wgsl',
      'passes/weather-map.wgsl',
      'passes/curl-noise.wgsl',
      'passes/march.wgsl',
    ],
    typescript: 'raymarched-cloud-layer.ts',
    demo: ['demo/sky.wgsl', 'demo/picture.ts', 'demo/render.ts'],
    // The page (`/preview/primitives/raymarched-cloud-layer`) and the card draw the same view.
    page: ['page.tsx', 'demo/clouds-view.ts', 'demo/picture.ts', 'demo/sky.wgsl'],
    tests: ['raymarched-cloud-layer.test.ts', 'gpu.test.ts', 'extraction.test.ts', 'reference.test.ts', 'reference.ts', 'sample-probe.wgsl', 'extraction-probe.wgsl'],
  },
  sources: [
    {
      title: 'The Real-Time Volumetric Cloudscapes of Horizon Zero Dawn',
      authors: ['Andrew Schneider', 'Nathan Vos'],
      year: 2015,
      venue: 'SIGGRAPH 2015, Advances in Real-Time Rendering in Games',
      url: 'https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn',
    },
  ],
  derivation: {
    // Extracted from this repository's own example, not written from the paper alone. Kilometres, planet
    // centre at the origin, eye at (0, groundRadius + max(y, 1) / 1000, 0); the caller works in metres, y up.
    extractedFrom: 'apps/docs/registry/examples/atmosphere',
    equations: [
      'layer: bottom 1.6 km, top 4.2 km; heightFraction hf = saturate((alt - bottom) / (top - bottom)); wind w = 0.03 time (the weather lookup advances by (0.004 w, 0.001 w) UV, so the field moves towards -x at 9.6 m/s and -z at 2.4 m/s)',
      'noise (rgba8unorm, all repeat): shape 128^3 = Perlin-Worley (R) and three Worley octaves at 5, 10, 20 cells (GBA); detail 32^3 = Worley at 2, 4, 8 cells; weather 1024^2 = coverage, cloud type and height scale from Perlin fbm; curl 128^2 = curl of a Perlin fbm. Hashes are integer (pcg3d), so every GPU makes the same textures',
      'density: cov = saturate(remap(w.r, 0.3, 0.75, 0, 1) coverage 1.2); a domain warp of the shape lookup; hf / (mix(0.7, 1, w.b) relief); base = saturate(remap(s.r, lowFbm - 1, 1, 0, 1)) heightGradient(hf, type); base = saturate(remap(base, 1 - cov, 1, 0, 1)); erosion by two detail octaves and the curl noise, fading with the view distance (rings at 0.6 L, 1.5 L, 3 L, L = 32 km)',
      'march: budget = mix(160, 80, |dir.y|) steps (fine step = (end - start) / budget, at least 20 m), coarse steps of twice that after three empty samples, march noise from pcg2d(texel), at most 70 km from where the ray enters the layer; rays that hit the planet are empty',
      'step integration (Hillaire 2016, section 5.6.3): Lum += T (S - S Ts) / sigma_t, Ts = exp(-sigma_t step), sigma_t = 32 density per km, S = 0.97 sigma_t (E Tsun multiScatter(od) + ambient)',
      'multiple scattering (Wrenninge 2013): sum over i < 6 of 0.5^i dualLobe(c, 0.5^i) exp(-od 0.5^i), dualLobe(c, k) = mix(HG(c, 0.75 k), HG(c, -0.3 k), 0.3); od is the optical depth of six samples towards the sun at doubling steps from 20 m',
      'sky light: sun transmittance, ambient and ground bounce are read from the tables of sky-view-lut; aerial perspective: Tair = T(r0, mu0) / T(rd, mud), haze = (1 - Tair) / (1 - T(r0, mu0)), colour = Lum Tair + skyLuminance haze',
    ],
    note: 'Not the example: no temporal accumulation (every texel is marched every frame, the example\'s frame right after a change, with a static per-texel grain), no scene-distance clip, no cloud shadows, no aerial-perspective table (replaced by the approximation above, which changes the colour of far clouds), and a planet-hit test that empties rays below the horizon. The camera\'s x and z only move the lookups. Radiance is relative to `sunIlluminance` and is not tone mapped; the view is clamped to the largest half float. Keep `time` and `seed` below 1e7: past it the weather offset loses sub-texel precision. Cameras inside or above the layer are not supported, and neither are objects inside the layer. The noise is generated on the first `encode`, in the caller\'s frame: if that frame is discarded the clouds stay empty.',
  },
  licence: 'MIT',
  provenance:
    'Extracted from apps/docs/registry/examples/atmosphere (this repository, MIT) by the repository agents: contract written first and reviewed, then scaffold, shaders and tests written by separate agents against it. The noise passes keep the example\'s arithmetic, with imports and names renamed; the march keeps its constants and drops the temporal lattice, the scene clip and the shadow maps.',
  // The cost of the item at 1280 x 720 output (view 640 x 360, renderScale 2), measured by `demo/render.ts` on
  // an Apple M5 Max (apple metal-3 apple-m5-max, Metal, macOS 27.2.1, native `vgpu/node` adapter), 2026-12-03,
  // sun 20 degrees, camera 4 m, median of 120 frames after 10 warm-up frames, one frame at a time on an idle GPU.
  // `frameMs` is the GPU time of the item's one render pass (the `timer(gpu)` span the item's own `frame.pass`
  // carries, contract 9.1), the largest median of the four gate configurations: 2.294 ms against the 3.0 ms
  // budget. It is not a wall-clock number. The four medians (ms), in the order coverage 0.45 / 0.85:
  //  - GPU span, preview view (pitch 8): 2.097 / 2.032; horizon centred (pitch 0): 2.294 / 2.294
  //  - wall clock around `encode` and `gpu.settled()` (includes the submit latency, not the gate), the same
  //    four: 2.948 / 2.716; 3.009 / 2.925
  //  - first `encode` of a new item (sky tables, four noise passes, first march), wall clock: 17.3 ms in this
  //    run (7.5 to 14 ms in earlier ones; the noise passes have no GPU timer span)
  //  - the 90th percentile of the span was 2.75 to 2.82 ms in an earlier run of the developer's copy of the
  //    pass (2.03 to 2.42 ms medians); each frame is alone on an idle GPU, which a real frame is not.
  frameMs: 2.294 as number | null,
  // Measured by the tests, Apple M5 Max (Metal), 2026-12-03 (the printed `measured ...` lines of `gpu.test.ts` and
  // `extraction.test.ts`). The item's tolerance is in brackets.
  //  - noise: 4 textures, 0 of 65,536 sampled values off by a step; bytes of the four textures identical to the
  //    example's passes (SHA-256 pinned in `gpu.test.ts`).
  //  - density against the CPU on the read-back textures: absolute error p99 1.4e-3 to 2.0e-3, largest 3.6e-3
  //    ([0.02] and [0.05]); against the example's `cloudDensity`: 0 difference at 3 x 4096 points ([1e-6]).
  //  - light optical depth: worst error 0.68 of the tolerance (3% or 0.05).
  //  - march against the CPU reference: alpha within 0.01 for 97.7 to 100% of the rays, largest 0.029 ([90%], [0.1]);
  //    rgb within 5% for 98.7 to 100% of the cloudy rays, worst relative error 0.142, median luminance error
  //    at most 1.3e-3 ([90%], [0.5], [0.01]).
  //  - alpha against the example's first frame (noon, 384 x 216, 9002 sky texels): 10 texels outside 2^-10 =
  //    99.889%, largest difference 0.0098. THE CONTRACT ASKED FOR 99.9% (at most 9 texels): one texel more. The
  //    test (`extraction.test.ts`) asserts at least 99.8% and 0.01, and says so in its name. A verbatim copy of
  //    the example's loop in another shader misses by more (64 texels), so one ulp of difference flips a few
  //    thresholded step decisions; no shader was changed to reach the number. The colour differs by design
  //    (median 5.1%, 95th percentile 6.9%).
  //  - grain (mean absolute alpha difference between adjacent view texels, cloudy, 5 to 30 degrees): the example's
  //    noon view, sky texels, 1280 x 720: item 0.0567, the example's converged still 0.0499, ratio 1.14 (limit 2,
  //    asserted). The demo's own pictures: noon 0.0330, turned by 1 degree 0.0337, correlation of the high-pass
  //    alpha 0.47 (the clouds move with the yaw and stay partly correlated).
  //  - the clip: with `sunIlluminance` 1e5 the largest texel is 34,048, so the brightest edges clip (at 65,504)
  //    above about 190,000.
} as const satisfies PrimitiveItemMeta;
