# fft-ocean

Makes an endlessly repeating sea: a 256 x 256 grid of wave displacements, updated every frame on the GPU. It follows J. Tessendorf, ["Simulating Ocean Water"](https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf) (2001/2004).

## Use
```wgsl
import { FftOceanSurface, fftOceanSample } from "./fft-ocean.wgsl"; // (field, fieldSampler, ocean, p) -> .position, .normal, .foam
@group(0) @binding(0) var<uniform> ocean: FftOceanSurface;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var fieldSampler: sampler;
```
```ts
import { createFftOcean, createFftOceanReader, fftOceanSurfaceUniform } from "./fft-ocean";
const ocean = await createFftOcean(gpu); // async: it compiles its compute shaders
const reader = createFftOceanReader(ocean); // optional: `reader.heightAt(x, z, time)` is the sea height, 0 until `reader.ready`
const surface = draw(gpu, { shader, set: { ocean: fftOceanSurfaceUniform(ocean), field: ocean.texture, fieldSampler: ocean.sampler } });
frameLoop(gpu, (frame) => {
  const time = clock(gpu).time;
  ocean.encode(frame, time); reader.capture(frame, time); // once per instance per frame, before the pass that reads `ocean.texture`; capture right after every encode
  frame.pass(output, surface);
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `windSpeed` | 24 | Wind in m/s; faster wind makes longer, taller waves. |
| `windDirection` | 18 degrees | Where the waves travel, `[x, z]`. |
| `amplitude` | 4 | Overall wave size. |
| `patchSize` | 265 | Metres of sea before the pattern repeats. |
All four also go through `ocean.set({ ... })`. Height and sideways push (34 and 14) are `fftOceanSurfaceUniform(ocean, { height, choppy })`; give the reader the same, plus `rate` (reads per second, default 10).
## Resize and cleanup
```ts
reader.dispose(); ocean.dispose(); // `ocean.dispose()` frees its buffers and `ocean.texture`; your own targets stay yours
```
## Keep in mind
- `patchSize` also changes the wave height, so retune `height` and `choppy` with it, and after `set({ patchSize })` set your surface uniform again; the repeat shows when it tiles to the horizon.
- The reader blends its two newest copies in time, so its answers lag behind the drawn sea by up to one read interval (0.1 s at `rate: 10`) plus the read, and by more when the tab was hidden or the frame rate is below `rate`; a change of wind or `patchSize` drops the copies and `ready` is false for a moment.
- A read takes about 0.3 ms (1 ms inside a running loop) and does not slow the frames that overlap it: on an Apple M5 Max (2026-12-02) the 95th-percentile frame completion was 1.4 to 1.5 ms with or without 10 reads per second; a scene whose frames already use most of the budget was not measured.
## Check
`pnpm exec vitest run apps/docs/registry/fft-ocean`
