import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the Jacobian foam primitive. */
export const meta = {
  slug: 'jacobian-foam',
  title: 'Jacobian foam',
  kind: 'primitive',
  category: 'water',
  description:
    'Foam that appears where waves break and stays for a few seconds while it fades. A pass turns a displacement texture that repeats (the one `fft-ocean` produces, or any other) into a foam map that repeats over the same patch, 0 (no foam) to 1 (full foam): WGSL functions for the Jacobian of the horizontal displacement, the coverage of an instant, the fade, the two-part packing and the sampling of the map, with no bindings; an internal accumulate pass; and TypeScript that owns the pair of rg16float maps, encodes one pass per call into the experience\'s own frame and exposes the map written by the last call. A second part, `jacobianFoamLace` with its `JacobianFoamLace` uniform and `jacobianFoamLaceUniform`, turns the density the map holds into visible foam: threads and holes that erode as the foam thins, stretched along the wind, fading to a coarser lace and then to their mean with distance so nothing aliases.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'jacobian-foam.wgsl',
    passes: ['passes/accumulate.wgsl'],
    typescript: 'jacobian-foam.ts',
    demo: ['demo/view.wgsl', 'demo/render.ts'],
    // The page (`/preview/primitives/jacobian-foam`) and the card draw the same view.
    page: ['page.tsx', 'demo/foam-view.ts', 'demo/foam-view.wgsl', 'demo/picture.ts'],
    tests: ['jacobian-foam.test.ts', 'gpu.test.ts', 'reference.ts', 'reference.test.ts', 'sample-probe.wgsl', 'lace-probe.wgsl'],
  },
  sources: [
    {
      title: 'Simulating Ocean Water',
      authors: ['Jerry Tessendorf'],
      year: 2004,
      venue: 'SIGGRAPH course notes (2001, reissued 2004), section 4.6 "Choppy waves"',
      url: 'https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf',
    },
  ],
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
      // The lace is this repository\'s own design, tuned by eye in the realistic-ocean example, not a paper\'s model.
      // Its cell noise is S. Worley, "A Cellular Texture Basis Function", SIGGRAPH 1996: F1 and F2 of a jittered 3 x 3 grid.
      'lace: q = (p . wind, p . perp(wind)) / (cellSize (stretch, 1)) + 1.4 warp; structure = saturate(0.55 smoothstep(0.08, 0.62, F1(q)) + 0.2 smoothstep(0.1, 0.6, F1(2.1 q + 5.1)) + 0.45 noise(p / (2.2 cellSize)) - 0.1); need = mix(1.15, 0.3, structure)',
      'shown = smoothstep(need - softness, need + softness, density) smoothstep(0.18, 0.4, density); lace = shown (0.55 + 0.45 smoothstep(need, need + 0.35, density)): thin foam keeps threads, dense foam keeps a few holes',
      'with footprint f: resolved = 1 - smoothstep(0.1, 0.4, f / cellSize); beyond it the same erosion on cells 4 times larger (thinner: opacity 0.35 to 0.6), and past 0.4 of those cells the mean 0.4 smoothstep(0.45, 1, density)',
    ],
    note: 'The threshold sits above zero so foam starts before the surface folds. The Jacobian here is by central differences and the ramp is linear, so its values are close to, not equal to, `FftOceanSample.foam`. Foam is stored per rest position and rides with the water: there is no advection, so give `jacobianFoamSample` the same rest position given to `fftOceanSample`. Pass `scale` as [-choppy, height, -choppy], the signs `fftOceanDisplacement` applies; with the sign wrong foam appears in the troughs. The item accumulates over frames: `encode` takes the seconds since its previous call. On the default `fft-ocean` sea the lowest Jacobian is about 0.745, so foam peaks near (0.9 - 0.745) / 0.325 = 0.48, not 1: a shader that mixes white by this value gets sparse, half-strength foam unless it lowers `softness` or multiplies the value. `jacobianFoamLace` takes that density (multiplied to reach 0..1) at the same rest position with `footprint`, the metres one pixel covers (grow it at grazing angles: sqrt(sqrt(pixel area) * long axis)); `JacobianFoamLace` is 32 bytes (windDirection vec2f, cellSize, stretch, softness, three pads) and the integer hash is identical on every GPU.',
  },
  licence: 'MIT',
  provenance:
    'Written from the frozen contract of 2026-12-02 by the repository agents in the registry-lane test: shader, TypeScript wiring and GPU tests written by separate agents against that contract and a frozen interface, compared by the native GPU tests against a CPU reference written from the contract. The lace is an extraction of the code of the realistic-ocean example (`realisticJacobianFoam`, tuned by eye there, picture unchanged: the example\'s demo PNGs are byte-identical before and after) into this item, of 2026-12-03: the TypeScript, tests and preview were written by an agent apart from the one that moved the shader; its tests are properties (no CPU twin of a look), shown to fail on broken variants of the shader.',
  // Median of 120 frames (after 10 of warm-up) of one `foam.encode` into a 256 x 256 map (`demo/render.ts`),
  // wall-clock around encode and `gpu.settled()`, so it includes the submit latency (an empty frame took
  // 0.032 ms); not a GPU timestamp. Apple M5 Max (Metal, macOS 27.2.1), measured 2026-12-02.
  frameMs: 0.29 as number | null,
  // The preview (`render-thumbnail.ts`) shows the foam after the demo's 5 simulated seconds: 300 frames at 60 per second.
  thumb: { warmupFrames: 300 },
} as const satisfies PrimitiveItemMeta;
