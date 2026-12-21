# fft-ocean
Makes an endlessly repeating sea: a 256 x 256 grid of wave displacements, updated every frame on the GPU, or three grids of different sizes added together so waves near the camera are small and sharp. It follows J. Tessendorf, ["Simulating Ocean Water"](https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf) (2001/2004).
## Use
```wgsl
import { FftOceanSurface, fftOceanSample } from "./fft-ocean.wgsl"; // (field, fieldSampler, ocean, p) -> .position, .normal, .foam
@group(0) @binding(0) var<uniform> ocean: FftOceanSurface; @group(0) @binding(1) var field: texture_2d<f32>; @group(0) @binding(2) var fieldSampler: sampler;
// Three fields: `fftOceanCascadesSample(field0, field1, field2, fieldSampler, sea, w * vec3f(1.0, fftOceanCascadesFade(sea, metresPerPixel).yz), p)` (a field is drawn in full up to 4 of its texels per pixel and is gone at 32; `fftOceanCascadesFadeRange(sea, metresPerPixel, start, end)` takes the two limits in texels), `sea: FftOceanCascades`, `w` = (1, 1, 1) shades, `sea.weights` only displaces; the part a pixel no longer draws is `fftOceanCascadesLostVariance(variance, w.yz fades)` (`variance` a `vec3f` of yours, `w` the fade fractions, field 0 kept at 1), which `microfacetWaterFilteredRoughness` turns into a wider highlight
```
```ts
import { createFftOcean, createFftOceanReader, fftOceanSurfaceUniform } from "./fft-ocean";
const ocean = await createFftOcean(gpu); // async: it compiles its compute shaders
const reader = createFftOceanReader(ocean); // optional: `reader.heightAt(x, z, time)` is the sea height, 0 until `reader.ready`
const surface = draw(gpu, { shader, set: { ocean: fftOceanSurfaceUniform(ocean), field: ocean.texture, fieldSampler: ocean.sampler } });
frameLoop(gpu, (frame) => {
  const time = clock(gpu).time; ocean.encode(frame, time); reader.capture(frame, time); // once per instance per frame, before the pass that reads `ocean.texture`
  frame.pass(output, surface);
});
// Three fields: `sea = await createFftOceanCascades(gpu)`; `sea.encode(frame, time)` like `ocean`; `set: { sea: fftOceanCascadesUniform(sea), field0: sea.cascades[0].texture, field1: sea.cascades[1].texture, field2: sea.cascades[2].texture, fieldSampler: sea.sampler }`; full shader: `demo/cascades-surface.wgsl`; `fftOceanCascadesSlopeVariance(sea, { height })` gives that `variance` from the spectrum (same `height` as the uniform; `fftOceanSlopeVariance(ocean)` for one field), write it again after every `sea.set(...)`
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `windSpeed`, `windDirection` | 24, 18 degrees | Wind in m/s (faster makes longer, taller waves) and where the waves travel, `[x, z]`. |
| `amplitude` | 4 | Overall wave size. |
| `patchSize` | 265 | Metres of sea before the pattern repeats. |
| `band` | `[0, Infinity]` | Only waves with `2 pi / length` in `[kMin, kMax)`; a band no cell falls in is flat. |
| `smallWaveCutoff` | `patchSize / 2000` | Metres; waves shorter than about 6 times this fade out. |
| `depth` | Infinity | Water depth in metres, positive; single field only. |
All of them and `seed` (integer, default 0; another seed is another sea) go through `ocean.set({ ... })`. Cascades take `patchSizes` (default `[265, 43, 7]`, neighbours 2 to 9 times apart), the wind, `amplitude` as for a 265 m field and one `smallWaveCutoff` (default `patchSizes[2] / 400`). Height and sideways push (34 and 14) are `fftOceanSurfaceUniform(ocean, { height, choppy })`; give the reader the same, plus `rate` (reads per second, default 10).
## Resize and cleanup
After submission, release readers and foam before fields: `reader.dispose(); ocean.dispose(); sea.dispose();` Your own targets stay yours.
## Keep in mind
- At creation only, pass `initialSpectrum` to skip Phillips: keep your same-device 256² storage buffer alive (device checked at binding), each cell `[Re h0(k), Im h0(k), Re h0(-k), -Im h0(-k)]` with zero frequency at (128,128), x fastest. Update it yourself before encoding; wind, amplitude, seed and filters no longer shape waves, and slope variance is unavailable.
- `patchSize` also changes the wave height, so retune `height` and `choppy` with it, and after `set({ patchSize })` set your surface uniform again; the repeat shows when it tiles to the horizon.
- The reader's answers lag the drawn sea by up to one read interval (0.1 s at `rate: 10`) plus the read; a change of wind or `patchSize` drops its copies and `ready` is false for a moment. A read takes about 0.3 ms and does not slow the frames that overlap it (Apple M5 Max, 2026-12-02).
- Cascades cost three times the single field (3 compute and 3 bake passes, 24 buffers, 16.5 MiB, 9 samples per `fftOceanCascadesSample`), turn the 7 m field 6 times faster (fade the two small fields by pixel size, or the 7 m field aliases a few metres out; keep `time` under about ten minutes; a wrap jumps all three) and need the uniform set again after `set({ patchSizes })`. `fftOceanCascadesSlopeVariance` sums about 200,000 cells on the CPU when an option other than `seed` changes and costs nothing per frame; it is half the total slope variance (the axes differ 3 to 1), for the options last given to `set`; the WGSL function is a few multiplications.
- With cascades, give the reader and `createJacobianFoam` `sea.cascades[0]`: they see the swell only (reader about 6 cm rms off), so retune the foam `threshold`, and the one you use on the cascade sample's `.foam` (the small waves spread it wider). The swell still repeats from far away; use a larger `patchSizes[0]`.
- Store amplitudes in metres × 256²: a 1 m cosine needs 32768 in one cell’s x and its opposite’s z. Set zw to the conjugate of the opposite xy or imaginary output is lost; zero the Nyquist row and column (index 0). Depth changes phase only, not horizontal displacement by 1/tanh(kh).
## Check
`pnpm exec vitest run apps/docs/registry/fft-ocean`
