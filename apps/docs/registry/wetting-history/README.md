# wetting-history

Remember the height a moving liquid reached after its surface falls away.
Two receding marks let a shader distinguish running water from a slower drying stain.

## Use
```wgsl
import { wettingHistoryCoverage } from "./wetting-history.wgsl";
let marks = textureSampleLevel(history, linear, uv, 0.0).rg;
let filmAndStain = wettingHistoryCoverage(marks, world.y, 0.03);
```
```ts
import { createWettingHistory } from './wetting-history';
const wet = await createWettingHistory(gpu, field.size, { channel: 1 });
wet.encode(frame, field, deltaSeconds);
draw.set({ history: wet.texture }); // rebind after each encode
```
## Options
| Name | Default | Meaning |
| --- | --- | --- |
| channel | 0 | Component of the height target, 0 through 3. |
| filmRate | 0.8 | Fast mark fall in height units per second. |
| stainRate | 0.08 | Slow mark fall, no faster than filmRate. |
## Resize and cleanup
```ts
wet.reset(); // next frame starts at the new liquid height
wet.resize(field.size); // a different size forgets history
wet.dispose(); // after submission
```
## Keep in mind
- Encode once per submitted frame, after writing a matching r16float, rg16float or rgba16float height target. Reset after discarding a frame or changing coordinate systems.
- The red and green channels are heights, not opacities. Choose a positive edge width for coverage in the same units.
- Use a fixed coordinate grid: the marks do not flow sideways or model absorption.
- One pass reads two texels and writes one; two half-float targets cost 16 bytes per cell.
## Check
```sh
pnpm exec vitest run apps/docs/registry/wetting-history
```
