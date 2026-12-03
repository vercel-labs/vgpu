/** Registry record of the volumetric clouds util. */
export const meta = {
  name: 'volumetric-clouds',
  title: 'Volumetric clouds',
  kind: 'util',
  category: 'sky',
  description:
    'One layer of ray-marched cumulus and stratus between 1.6 and 4.2 km, lit by the sun and the sky of sky-atmosphere, drawn at a reduced resolution into an rgba16float texture (premultiplied light and transmittance) that the experience composes behind its scene. WGSL functions for the noise, the density, the light and the march with no bindings, internal compute passes that generate the four noise textures on the first frame and a render pass that marches every texel every frame, and TypeScript that creates them and encodes the passes into the experience\'s own frame.',
  files: {
    wgsl: 'volumetric-clouds.wgsl',
    passes: [
      'passes/shape-noise.wgsl',
      'passes/detail-noise.wgsl',
      'passes/weather-map.wgsl',
      'passes/curl-noise.wgsl',
      'passes/march.wgsl',
    ],
    typescript: 'volumetric-clouds.ts',
    demo: ['demo/sky.wgsl', 'demo/picture.ts', 'demo/render.ts'],
    tests: ['volumetric-clouds.test.ts', 'gpu.test.ts', 'extraction.test.ts', 'reference.ts', 'sample-probe.wgsl'],
  },
  paper: {
    title: 'The Real-Time Volumetric Cloudscapes of Horizon Zero Dawn',
    authors: ['Andrew Schneider', 'Nathan Vos'],
    year: 2015,
    venue: 'SIGGRAPH 2015, Advances in Real-Time Rendering in Games',
    url: 'https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn',
  },
  derivation: {
    // Extracted from this repository's own example, not written from the paper alone. Kilometres, planet
    // centre at the origin, eye at (0, groundRadius + max(y, 1) / 1000, 0); the caller works in metres, y up.
    extractedFrom: 'apps/docs/examples/atmosphere',
    equations: [
      'layer: bottom 1.6 km, top 4.2 km; heightFraction hf = saturate((alt - bottom) / (top - bottom)); wind w = 0.03 time (the weather lookup advances by (0.004 w, 0.001 w) UV, so the field moves towards -x at 9.6 m/s and -z at 2.4 m/s)',
      'noise (rgba8unorm, all repeat): shape 128^3 = Perlin-Worley (R) and three Worley octaves at 5, 10, 20 cells (GBA); detail 32^3 = Worley at 2, 4, 8 cells; weather 1024^2 = coverage, cloud type and height scale from Perlin fbm; curl 128^2 = curl of a Perlin fbm. Hashes are integer (pcg3d), so every GPU makes the same textures',
      'density: cov = saturate(remap(w.r, 0.3, 0.75, 0, 1) coverage 1.2); a domain warp of the shape lookup; hf / (mix(0.7, 1, w.b) relief); base = saturate(remap(s.r, lowFbm - 1, 1, 0, 1)) heightGradient(hf, type); base = saturate(remap(base, 1 - cov, 1, 0, 1)); erosion by two detail octaves and the curl noise, fading with the view distance (rings at 0.6 L, 1.5 L, 3 L, L = 32 km)',
      'march: budget = mix(160, 80, |dir.y|) steps (fine step = (end - start) / budget, at least 20 m), coarse steps of twice that after three empty samples, march noise from pcg2d(texel), at most 70 km from where the ray enters the layer; rays that hit the planet are empty',
      'step integration (Hillaire 2016, section 5.6.3): Lum += T (S - S Ts) / sigma_t, Ts = exp(-sigma_t step), sigma_t = 32 density per km, S = 0.97 sigma_t (E Tsun multiScatter(od) + ambient)',
      'multiple scattering (Wrenninge 2013): sum over i < 6 of 0.5^i dualLobe(c, 0.5^i) exp(-od 0.5^i), dualLobe(c, k) = mix(HG(c, 0.75 k), HG(c, -0.3 k), 0.3); od is the optical depth of six samples towards the sun at doubling steps from 20 m',
      'sky light: sun transmittance, ambient and ground bounce are read from the tables of sky-atmosphere; aerial perspective: Tair = T(r0, mu0) / T(rd, mud), haze = (1 - Tair) / (1 - T(r0, mu0)), colour = Lum Tair + skyLuminance haze',
    ],
    note: 'Not the example: no temporal accumulation (every texel is marched every frame, the example\'s frame right after a change, with a static per-texel grain), no scene-distance clip, no cloud shadows, no aerial-perspective table (replaced by the approximation above, which changes the colour of far clouds), and a planet-hit test that empties rays below the horizon. The camera\'s x and z only move the lookups. Radiance is relative to `sunIlluminance` and is not tone mapped; the view is clamped to the largest half float. Keep `time` and `seed` below 1e7: past it the weather offset loses sub-texel precision. Cameras inside or above the layer are not supported, and neither are objects inside the layer. The noise is generated on the first `encode`, in the caller\'s frame: if that frame is discarded the clouds stay empty.',
  },
  licence: 'MIT',
  provenance:
    'Extracted from apps/docs/examples/atmosphere (this repository, MIT) by the repository agents: contract written first and reviewed, then scaffold, shaders and tests written by separate agents against it. The noise passes keep the example\'s arithmetic, with imports and names renamed; the march keeps its constants and drops the temporal lattice, the scene clip and the shadow maps.',
  // Median of 120 frames of `encode` at 1280 x 720, renderScale 2 (`demo/render.ts`), wall-clock around
  // encode and `gpu.settled()`. Not measured yet.
  frameMs: null as number | null,
} as const;
