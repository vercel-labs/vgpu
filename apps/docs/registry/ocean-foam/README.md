# ocean-foam

Draws foam where waves break and keeps it for a few seconds while it fades, as a map that repeats over the same patch of sea as your displacement texture. Where foam starts follows J. Tessendorf, ["Simulating Ocean Water"](https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf), section 4.6; how long it stays is this item's own design.
## Use
```wgsl
import { oceanFoamSample } from "./ocean-foam.wgsl"; // (map, samp, patchSize, p) -> 0..1
@group(0) @binding(3) var foamMap: texture_2d<f32>; @group(0) @binding(4) var foamSampler: sampler;
let foam = oceanFoamSample(foamMap, foamSampler, ocean.patchSize, restPosition); // the p you give fftOceanSample
```
```ts
import { createOceanFoam } from "./ocean-foam";
const foam = await createOceanFoam(gpu, { displacement: ocean.texture, patchSize: ocean.patchSize, scale: [-14, 34, -14] });
frameLoop(gpu, (frame) => { // `water` is your draw with the shader above, `output` your target
  ocean.encode(frame, clock(gpu).time);
  foam.encode(frame, clock(gpu).deltaTime); // seconds since the previous call, after the ocean
  water.set({ foamMap: foam.texture, foamSampler: foam.sampler }); // read `texture` again every frame
  frame.pass(output, water);
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `displacement`, `patchSize` | required | Your displacement texture (`ocean.texture`) and the metres of sea it covers (`ocean.patchSize`). |
| `scale` | required | `[-choppy, height, -choppy]` of your water, so the same `choppy` as the water's; with the minus signs dropped, foam shows in the troughs. |
| `size` | 256 | Side of the foam map in texels, 16 to 2048; use the displacement's size. Fixed at creation. |
| `threshold`, `softness` | 0.9, 0.325 | Higher `threshold` starts foam sooner, before the surface folds; `softness` is how gradually it goes from none to full. |
| `lifetime` | 4 | Seconds for foam to fall to a third (1 / e). |
All but `size` also go through `foam.set({ ... })`; `set` never clears the map, so call `foam.reset()` after changing `displacement`, `patchSize` or `scale`.
## Resize and cleanup
```ts
foam.reset(); foam.dispose(); // reset forgets all foam; dispose frees both maps, once the last frame using them was submitted
```
## Keep in mind
- On the default `fft-ocean` sea foam peaks near 0.5, not 1: lower `softness` or multiply it in your shader.
- Foam depends on the frames before it: call `encode` once per frame with the real seconds since the last call, and `reset()` after a jump in time.
- `foam.texture` alternates between two textures: use the one read after each `encode`, and do not record a draw that binds it in a bundle.
- Foam stays on the water where it formed, so sample it at the rest position, not the displaced one; when the ocean's choppy or `patchSize` changes, `foam.set` the same.
- It costs one pass of `size x size` per frame, five texture reads per texel and two 256 KiB maps at 256.
## Check
`pnpm exec vitest run apps/docs/registry/ocean-foam`
