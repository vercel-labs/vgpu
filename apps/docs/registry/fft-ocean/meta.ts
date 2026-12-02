/** Registry record of the FFT ocean util. */
export const meta = {
  name: 'fft-ocean',
  title: 'FFT ocean',
  kind: 'util',
  category: 'water',
  description:
    'A 256 x 256 ocean displacement field from a Phillips spectrum and an inverse FFT, computed in the experience\'s own frame and baked to an rgba16float texture that repeats. WGSL functions that sample the field for displaced position, normal and foam with no bindings, internal compute and bake passes, and TypeScript that creates the buffers and encodes the passes.',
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
    demo: ['demo/surface.wgsl', 'demo/render.ts'],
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
} as const;
