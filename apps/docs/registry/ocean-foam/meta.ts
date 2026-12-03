/** Registry record of the ocean foam util. */
export const meta = {
  name: 'ocean-foam',
  title: 'Ocean foam',
  kind: 'util',
  category: 'water',
  description:
    'Foam that appears where waves break and stays for a few seconds while it fades. A pass turns a displacement texture that repeats (the one `fft-ocean` produces, or any other) into a foam map that repeats over the same patch, 0 (no foam) to 1 (full foam): WGSL functions for the Jacobian of the horizontal displacement, the coverage of an instant, the fade, the two-part packing and the sampling of the map, with no bindings; an internal accumulate pass; and TypeScript that owns the pair of rg16float maps, encodes one pass per call into the experience\'s own frame and exposes the map written by the last call.',
  files: {
    wgsl: 'ocean-foam.wgsl',
    passes: ['passes/accumulate.wgsl'],
    typescript: 'ocean-foam.ts',
    demo: ['demo/view.wgsl', 'demo/render.ts'],
    tests: ['ocean-foam.test.ts', 'gpu.test.ts', 'reference.ts', 'reference.test.ts', 'sample-probe.wgsl'],
  },
  paper: {
    title: 'Simulating Ocean Water',
    authors: ['Jerry Tessendorf'],
    year: 2004,
    venue: 'SIGGRAPH course notes (2001, reissued 2004), section 4.6 "Choppy waves"',
    url: 'https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf',
  },
  derivation: {
    // Where foam appears is from the paper; how long it stays is this item's own design (an exponential
    // fade kept in a texture), not taken from a paper. World: y up, metres; rest position p = (x, z); the
    // patch covers `patchSize` metres and repeats; uv = p / patchSize. D = (scale.x * r, scale.z * b) of
    // the displacement texture sampled at uv (level 0, linear, repeat). d = patchSize / displacement width.
    equations: [
      'dDx/dx = (D(p + (d, 0)).x - D(p - (d, 0)).x) / (2 d); dDx/dz = (D(p + (0, d)).x - D(p - (0, d)).x) / (2 d); dDz/dx and dDz/dz the same with D.z',
      'J = (1 + dDx/dx) (1 + dDz/dz) - (dDx/dz) (dDz/dx); J = 1 on a flat sea, below 1 where the surface is compressed, at or below 0 where it folds (Tessendorf, section 4.6)',
      'c = saturate((threshold - J) / softness): 0 for J >= threshold, 1 for J <= threshold - softness',
      'foam(t + dt) = max(c, foam(t) * exp(-dt / lifetime)); with c = 0, foam falls to 1/e after `lifetime` seconds',
      'stored as r = floor(foam * 1024 + 0.5) / 1024 and g = foam - r in rg16float; foam = r + g, before and after filtering',
    ],
    note: 'The threshold sits above zero so foam starts before the surface folds. The Jacobian here is by central differences and the ramp is linear, so its values are close to, not equal to, `FftOceanSample.foam`. Foam is stored per rest position and rides with the water: there is no advection, so give `oceanFoamSample` the same rest position given to `fftOceanSample`. Pass `scale` as [-choppy, height, -choppy], the signs `fftOceanDisplacement` applies; with the sign wrong foam appears in the troughs. The item accumulates over frames: `encode` takes the seconds since its previous call. On the default `fft-ocean` sea the lowest Jacobian is about 0.745, so foam peaks near (0.9 - 0.745) / 0.325 = 0.48, not 1: a shader that mixes white by this value gets sparse, half-strength foam unless it lowers `softness` or multiplies the value.',
  },
  licence: 'MIT',
  provenance:
    'Written from the frozen contract of 2026-12-02 by the repository agents in the registry-lane test: shader, TypeScript wiring and GPU tests written by separate agents against that contract and a frozen interface, compared by the native GPU tests against a CPU reference written from the contract.',
  // Median of 120 frames (after 10 of warm-up) of one `foam.encode` into a 256 x 256 map (`demo/render.ts`),
  // wall-clock around encode and `gpu.settled()`, so it includes the submit latency (an empty frame took
  // 0.032 ms); not a GPU timestamp. Apple M5 Max (Metal, macOS 27.2.1), measured 2026-12-02.
  frameMs: 0.29 as number | null,
  // The preview (`render-thumbnail.ts`) shows the foam after the demo's 5 simulated seconds: 300 frames at 60 per second.
  thumb: { warmupFrames: 300 },
} as const;
