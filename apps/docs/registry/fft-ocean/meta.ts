/** Registry record of the FFT ocean util. */
export const meta = {
  name: 'fft-ocean',
  title: 'FFT ocean',
  kind: 'util',
  category: 'water',
  description:
    'A 256 x 256 ocean displacement field from a Phillips spectrum and an inverse FFT, computed in the experience\'s own frame and baked to an rgba16float texture that repeats. WGSL functions that sample the field for displaced position, normal and foam with no bindings, internal compute and bake passes, and TypeScript that creates the buffers, encodes the passes and, on request, reads the field to the CPU at a low rate so TypeScript can ask for the water height and normal at a world point.',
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
    demo: ['demo/surface.wgsl', 'demo/buoys.wgsl', 'demo/render.ts', 'demo/readback-cost.ts'],
    tests: ['fft-ocean.test.ts', 'gpu.test.ts', 'sample-probe.wgsl'],
  },
  paper: {
    title: 'Simulating Ocean Water',
    authors: ['Jerry Tessendorf'],
    year: 2004,
    venue: 'SIGGRAPH course notes (2001, reissued 2004)',
    url: 'https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf',
  },
  derivation: {
    // Extracted from this repository's own example, not written from the paper alone. N = 256, g = 9.81,
    // cell (x, z) has wave vector k = 2 pi (x - N/2, z - N/2) / patchSize.
    extractedFrom: 'apps/docs/examples/fft-ocean-surface',
    equations: [
      'P(k) = A exp(-1 / (|k|^2 L^2)) / |k|^4 * (k^ . w^)^2 * exp(-|k|^2 (patchSize / 2000)^2), L = windSpeed^2 / g; times 0.07 when k^ . w^ < 0; 0 when |k| < 1e-4',
      'h0(k) = sqrt(P(k) / 2) * gauss(k); h0m(k) = conj(sqrt(P(-k) / 2) * gauss(-k))',
      'h(k, t) = h0 e^(i w t) + h0m e^(-i w t), w = sqrt(g |k|)',
      'specY = h; specX = -i h k.x / |k|; specZ = -i h k.z / |k|',
      'f(x, z) = (-1)^(x + z) Re( 1 / N^2 * sum over (a, b) of spec(a, b) e^(2 pi i (a x + b z) / N) ), by 256-point FFTs along rows, then columns',
      'displaced point = (p.x + choppy * X, height * Y, p.z + choppy * Z); normal from finite differences one texel apart; foam = Jacobian of the horizontal displacement',
    ],
    note: 'Cells with |k| < 1e-4 carry no energy, so the field has a mean of zero. The field repeats every patchSize metres. Random numbers come from an integer hash, so the field is the same up to float rounding for the same options. The waves travel along `windDirection` (the spectrum is given the negated direction), and a positive choppy scale pulls points together on the crests. `passes/bake.wgsl` reads a storage buffer in a fragment shader and was not run in WebGPU compatibility mode.',
  },
  licence: 'MIT',
  provenance:
    'Extracted from apps/docs/examples/fft-ocean-surface (this repository, MIT) by the repository agents in the registry-lane test of 2026-12-02: scaffold and shader written by separate agents against a frozen interface, compared by the native GPU tests against a CPU reference written from the contract.',
  // Median of 120 frames at 1280 x 720 (`demo/render.ts`), wall-clock around encode and
  // `gpu.settled()`, Apple M5 Max (Metal), measured 2026-12-02.
  frameMs: 0.328 as number | null,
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
  readMs: { idle: 0.298, afterSubmit: 0.389 } as { idle: number | null; afterSubmit: number | null },
} as const;
