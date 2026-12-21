import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the FFT ocean primitive. */
export const meta = {
  slug: 'fft-ocean',
  title: 'FFT ocean',
  kind: 'primitive',
  category: 'water',
  description:
    'A 256 x 256 ocean displacement field from a Phillips spectrum and an inverse FFT, computed in the experience\'s own frame and baked to an rgba16float texture that repeats; or three such fields of different patch size (wave cascades), each carrying one band of wave numbers, added in the shader for short waves near the camera. WGSL functions that sample the field for displaced position, normal and foam with no bindings, the slope variance of each field (CPU, from its spectrum) and the part of it a shader no longer draws (for the roughness of the glitter), internal compute and bake passes, and TypeScript that creates the buffers, encodes the passes and, on request, reads the field to the CPU at a low rate so TypeScript can ask for the water height and normal at a world point.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'fft-ocean.wgsl',
    passes: [
      'passes/params.wgsl',
      'passes/spectrum-init.wgsl',
      'passes/spectrum-update.wgsl',
      'passes/fft-core.wgsl',
      'passes/fft-row.wgsl',
      'passes/fft-col.wgsl',
      'passes/bake.wgsl',
    ],
    typescript: 'fft-ocean.ts',
    demo: ['demo/surface.wgsl', 'demo/cascades-surface.wgsl', 'demo/buoys.wgsl', 'demo/render.ts', 'demo/readback-cost.ts'],
    // The page (`/preview/primitives/fft-ocean`) and the card draw the same height view.
    page: ['page.tsx', 'demo/height-view.ts', 'demo/height-view.wgsl'],
    tests: ['external-spectrum.test.ts', 'fft-ocean.test.ts', 'gpu.test.ts', 'cascades-continuity.test.ts', 'reference.ts', 'sample-probe.wgsl', 'cascades-probe.wgsl', 'lost-variance-probe.wgsl', 'fixtures/spectrum-init-today.wgsl'],
  },
  sources: [
    {
      title: 'Empirical Directional Wave Spectra for Computer Graphics',
      authors: ['Christopher J. Horvath'],
      year: 2015,
      doi: 'https://doi.org/10.1145/2791261.2791267',
    },
    {
      title: 'Simulating Ocean Water',
      authors: ['Jerry Tessendorf'],
      year: 2004,
      venue: 'SIGGRAPH course notes (2001, reissued 2004)',
      url: 'https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf',
    },
  ],
  derivation: {
    // Extracted from this repository's own example, not written from the paper alone. N = 256, g = 9.81,
    // cell (x, z) has wave vector k = 2 pi (x - N/2, z - N/2) / patchSize.
    extractedFrom: 'apps/docs/registry/examples/fft-ocean-surface',
    equations: [
      'P(k) = A exp(-1 / (|k|^2 L^2)) / |k|^4 * (k^ . w^)^2 * exp(-|k|^2 (patchSize / 2000)^2), L = windSpeed^2 / g; times 0.07 when k^ . w^ < 0; 0 when |k| < 1e-4',
      'h0(k) = sqrt(P(k) / 2) * gauss(k); h0m(k) = conj(sqrt(P(-k) / 2) * gauss(-k))',
      'h(k, t) = h0 e^(i w t) + h0m e^(-i w t), w = sqrt(g |k|) in deep water, sqrt(g |k| tanh(|k| depth)) otherwise',
      'specY = h; specX = -i h k.x / |k|; specZ = -i h k.z / |k|',
      'f(x, z) = (-1)^(x + z) Re( 1 / N^2 * sum over (a, b) of spec(a, b) e^(2 pi i (a x + b z) / N) ), by 256-point FFTs along rows, then columns',
      'displaced point = (p.x + choppy * X, height * Y, p.z + choppy * Z); normal from finite differences one texel apart; foam = Jacobian of the horizontal displacement',
      // Wave cascades (this item's design; Tessendorf section 4.3 gives equations 36, 40 and 41 for one field only).
      'band: P(k) = 0 unless kMin <= |k| < kMax; smallWaveCutoff l replaces patchSize / 2000; seed s adds s * 0x9e3779b9 (wrapping) to the hash input',
      'cascade i of three (patchSizes largest first): patchSize_i, amplitude_i = amplitude * (265 / patchSize_i)^2, seed i, band [b_i, b_(i+1)) with b_0 = 0, b_i = 13 pi / patchSize_i for i = 1, 2 and b_3 = infinity, one smallWaveCutoff (default patchSizes[2] / 400)',
      'energy per unit area of wave numbers of cascade i: D_i(k) = amplitude_i * P_1(k) * (patchSize_i / (2 pi))^2, P_1 the formula above for amplitude 1; D_i and D_(i+1) are equal at b_(i+1)',
      'cascade displacement = sum over i of weight_i * (-X_i choppy, Y_i height, -Z_i choppy) of field i at p / patchSize_i; normal and Jacobian from the sum of each field\'s own forward differences, step patchSize_i / 256; fade_i = 1 - smoothstep(start, end, footprint / (patchSize_i / 256)), with (start, end) = (4, 32) texels for `fftOceanCascadesFade` and any pair for `fftOceanCascadesFadeRange`',
      // Slope variance (`fftOceanSlopeVariance`, `fftOceanCascadesLostVariance`).
      'E|h(k, t)|^2 = P(k) + P(-k) (h0 = sqrt(P / 2) g, g two independent N(0, 1) numbers); mean per-axis slope variance of the scaled height of one field: v = height^2 / N^4 * sum over the 65,536 cells of 0.5 |k|^2 (P(k) + P(-k)), P(-k) evaluated at the true -k (1 / N^4 is Parseval for the 1 / N^2 inverse transform; half the total slope variance, the two axes are not equal)',
      'lost variance of cascades drawn at the fractions w_i of full strength (the fade, 0..1): sum over i of v_i (1 - clamp(w_i, 0, 1)^2); added to the microfacet roughness by microfacet-water (alpha\'^2 = alpha^2 + 2 v)',
    ],
    note: 'Cells with |k| < 1e-4 carry no energy, so the field has a mean of zero. The field repeats every patchSize metres. Random numbers come from an integer hash, so the field is the same up to float rounding for the same options. Cascades: splitting the spectrum into bands and the `1 / patchSize^2` factor (equation 42 has no factor for the area of a cell of wave numbers; here it sits in `amplitude_i`) are this item\'s design, and so are the 0.07 against the wind and `patchSize / 2000`, which come from the example and not from the paper; the cascades add the short waves near the camera and do not remove the repeat of the swell seen from far away, which needs a larger `patchSizes[0]`. The three fields use seeds 0, 1 and 2 so that they are independent, and the 7 m field\'s fastest wave turns at 39.9 rad/s against 6.49 for the 265 m field, so the time it is given needs about ten minutes of float precision instead of an hour. The waves travel along `windDirection` (the spectrum is given the negated direction), and a positive choppy scale pulls points together on the crests. The slope variance is an expectation over the random numbers (any seed), computed from the options last given to `set`, in doubles, and cached per field; it is the variance of the exact derivative, 1 to 7% above that of the forward differences the shader draws, and the horizontal (choppy) displacement is ignored. `passes/bake.wgsl` reads a storage buffer in a fragment shader and was not run in WebGPU compatibility mode.',
  },
  licence: 'MIT',
  provenance:
    'Extracted from apps/docs/registry/examples/fft-ocean-surface (this repository, MIT) by the repository agents in the registry-lane test of 2026-12-02: scaffold and shader written by separate agents against a frozen interface, compared by the native GPU tests against a CPU reference written from the contract. `passes/params.wgsl` and `passes/spectrum-init.wgsl` no longer match the example\'s: `SimParams` carries `band`, `smallWaveCutoff` and `seed`, and the initial spectrum applies them (with the defaults the field is equal to the example\'s up to rounding: at most one half-float step in under 1% of texels, because the compiler rounds a few texels differently when the seed and the cutoff come from a uniform). The other passes are unchanged copies. The wave cascades were added afterwards in the same lane.',
  // Median of 120 frames at 1280 x 720 (`demo/render.ts`), wall-clock around encode and
  // `gpu.settled()`, Apple M5 Max (Metal), measured 2026-12-02.
  frameMs: 0.337 as number | null,
  // The CPU reader (`createFftOceanReader`). It reads the 256 x 256 rgba16float `ocean.texture` as raw bytes
  // (`texture.color.read`, 512 KiB, rows not padded, little endian) and decodes half floats only for the
  // texels a query touches, from a 65,536-entry table. Taken with `demo/readback-cost.ts` on an Apple M5 Max
  // (Metal, macOS 27.2.1, native `vgpu/node` adapter), 2026-12-02, wall-clock, loop paced at 60 frames per
  // second running the reader, 20 s per run, two passes each:
  //  - one raw read takes 0.30 ms on an idle GPU (p95 0.41) and 0.39 ms (p95 0.72) when started right after
  //    a frame; inside the loop it arrives after 0.6 to 1.0 ms (p95 1.1 to 1.4).
  //  - one query with two copies and a time between them (batches of 1000 at spread world points): `heightAt`
  //    0.64 us (p95 0.67), `normalAt` 0.87 us (p95 0.98).
  //  - frame completion (`frame.done`): median 1.01 and 1.12 ms with no reader, 1.14 and 1.00 ms at 10 reads
  //    per second; p95 1.55 and 1.86 ms with no reader, 1.59 and 1.44 ms at 10 reads per second (1.38 and
  //    1.51 ms at 30). A frame that overlaps a read finishes as fast as one that does not.
  //  - the main thread: `frame()` takes 0.22 to 0.29 ms median in every run, and the frame interval is 17.0 ms
  //    at the 95th percentile in every run. A scene whose frames already take most of the budget was not measured.
  //  - before (reading with `readFloats`, which decodes every texel in JavaScript on the main thread): one read
  //    took 4.0 ms (p95 4.4) and frames that overlapped a read completed in about 5 ms: p95 of `frame.done` 4.8 to
  //    4.9 ms at 10 reads per second against 1.4 to 1.5 ms with none.
  //  - accuracy (`gpu.test.ts`, 3 simulated seconds at 60 frames per second, `rate: 10`, heights against the CPU
  //    reference at the true time): rms 0.0089 m, 0.32% of the sea's rms height (2.78 m); worst 0.0436 m, 1.57%.
  //    Against the surface the shader draws (`fftOceanSample` positions at 1024 grid probes and the 8 texels with
  //    the lowest Jacobian, lowest 0.763): worst height error 2.2 um.
  otherCostsMs: { readIdle: 0.298, readAfterSubmit: 0.389 },
} as const satisfies PrimitiveItemMeta;
