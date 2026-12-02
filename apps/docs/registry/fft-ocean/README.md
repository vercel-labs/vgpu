# fft-ocean

Makes an endlessly repeating sea: a 256 x 256 grid of wave displacements, updated every frame on the GPU. It follows J. Tessendorf, ["Simulating Ocean Water"](https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf) (2001/2004).

## Use
```wgsl
import { FftOceanSurface, fftOceanSample } from "./fft-ocean.wgsl";
@group(0) @binding(0) var<uniform> ocean: FftOceanSurface;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var fieldSampler: sampler;
// fftOceanSample(field, fieldSampler, ocean, p) -> .position, .normal, .foam; p: xz in metres
```
```ts
import { createFftOcean, fftOceanSurfaceUniform } from "./fft-ocean";
const ocean = await createFftOcean(gpu); // async: it compiles its compute shaders
const surface = draw(gpu, { shader, set: { ocean: fftOceanSurfaceUniform(ocean), field: ocean.texture, fieldSampler: ocean.sampler } });
frameLoop(gpu, (frame) => {
  ocean.encode(frame, clock(gpu).time); // before the pass that reads `ocean.texture`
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
All four also go through `ocean.set({ ... })`. Height and sideways push (34 and 14) are `fftOceanSurfaceUniform(ocean, { height, choppy })`.
## Resize and cleanup
```ts
ocean.dispose(); // frees its buffers and `ocean.texture`; your own targets stay yours
```
## Keep in mind
- `windDirection` is where the waves travel.
- `patchSize` also changes the wave height, so retune `height` and `choppy` with it, and after `set({ patchSize })` set your surface uniform again.
- Call `encode` once per instance per frame.
- The patch repeats every `patchSize` metres; the repeat shows when it tiles to the horizon.
## Check
`pnpm exec vitest run apps/docs/registry/fft-ocean`
