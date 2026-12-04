# jacobian-foam

Draws foam where waves break, keeps it a few seconds while it fades, and wears it into threads and holes. Where foam starts follows J. Tessendorf, ["Simulating Ocean Water"](https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf), section 4.6; the fade and the lace are this item's own design (its cell noise is S. Worley's, SIGGRAPH 1996).
## Use
```wgsl
import { JacobianFoamLace, jacobianFoamLace, jacobianFoamSample } from "./jacobian-foam.wgsl";
@group(0) @binding(3) var foamMap: texture_2d<f32>; @group(0) @binding(4) var foamSampler: sampler;
@group(0) @binding(6) var<uniform> lace: JacobianFoamLace; // jacobianFoamLaceUniform() in TypeScript
// Rest position, the p you give fftOceanSample. A pixel's metres of sea, larger at grazing angles:
let footprint = sqrt(sqrt(length(dpdx(rest)) * length(dpdy(rest))) * max(length(dpdx(rest)), length(dpdy(rest))));
let density = saturate(2.5 * jacobianFoamSample(foamMap, foamSampler, ocean.patchSize, rest)); // 0..1, a blob
let foam = jacobianFoamLace(lace, density, rest, footprint); // 0..1: threads and holes, then smooth with distance
```
```ts
import { createJacobianFoam, jacobianFoamLaceUniform } from "./jacobian-foam";
const foam = await createJacobianFoam(gpu, { displacement: ocean.texture, patchSize: ocean.patchSize, scale: [-14, 34, -14] });
frameLoop(gpu, (frame) => { // `water` is your draw with the shader above
  ocean.encode(frame, clock(gpu).time);
  foam.encode(frame, clock(gpu).deltaTime); // seconds since the previous call, after the ocean
  water.set({ foamMap: foam.texture, foamSampler: foam.sampler, lace: jacobianFoamLaceUniform() }); // read `texture` every frame
  frame.pass(output, water); // `output` is your target
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `displacement`, `patchSize`, `scale` | required | Your displacement texture and the metres it covers; `scale` is `[-choppy, height, -choppy]` (minus signs dropped: foam in the troughs). |
| `size`, `lifetime` | 256, 4 | Foam map side in texels (16 to 2048, fixed); seconds for foam to fall to 1 / e. |
| `threshold`, `softness` | 0.9, 0.325 | Higher `threshold` starts foam sooner; `softness` is how gradually it goes from none to full. |
| lace `windDirection`, `stretch` | 18 degrees, 1.8 | Direction the wind blows and how many times longer than wide the cells are along it. |
| lace `cellSize`, `softness` | 0.8, 0.09 | Metres across one cell; half-width of the erosion edge, in density. |
All but `size` also go through `foam.set({ ... })`, which never clears the map: call `foam.reset()` after changing `displacement`, `patchSize` or `scale`. `foam.dispose()` frees both maps once the last frame using them was submitted.
## Keep in mind
- On the default `fft-ocean` sea the map peaks near 0.5: multiply it (above, 2.5) before `jacobianFoamLace`, or the lace has little to show.
- Call `encode` once per frame with the real seconds since the last call, and `reset()` after a jump in time; `foam.texture` alternates between two textures, so read it after each `encode` and never in a bundle.
- Sample at the rest position, not the displaced one; when the ocean's choppy or `patchSize` changes, `foam.set` the same.
- Pass a footprint that grows at grazing angles; so the lace fades to its mean before a pixel row squeezes it into noise. The lace costs 3 cell lookups (27 hashes) and 4 noise lookups near the camera.
## Check
`pnpm exec vitest run apps/docs/registry/jacobian-foam`
