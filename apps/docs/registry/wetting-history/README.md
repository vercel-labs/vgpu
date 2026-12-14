# wetting-history

Remember the height a moving liquid reached after its surface falls away.
Two receding marks let a shader distinguish running water from a slower drying stain.

## Use
```wgsl
import { wettingHistoryCoverage, wettingHistoryUnpack } from "./wetting-history.wgsl";
let marks = wettingHistoryUnpack(textureSampleLevel(history, linear, uv, 0.0));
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
wet.resize(field.size); // outside a frame, after submission; a new size forgets history
wet.dispose(); // after submission
```
## Keep in mind
- Encode once per submitted frame, after writing a matching single-sample R, RG or RGBA height target with 16- or 32-bit floats. Reset after discarding a frame or changing coordinate systems.
- Use finite local heights in [−32,32]; subtract a shared origin before upload. Reset after NaNs. Rounding can accumulate; tiny steps can stall.
- `wettingHistoryPack` stores film and stain heights in RG and rounding errors in BA. Unpack before comparing; use positive edge widths.
- Use a fixed coordinate grid: the marks do not flow sideways or model absorption.
- One pass reads two texels and writes one; two half-float targets cost 16 bytes per cell.
- The page shows the step function directly: blue water, teal film, orange stain, beige dry.
## Check
```sh
pnpm exec vitest run apps/docs/registry/wetting-history
```
