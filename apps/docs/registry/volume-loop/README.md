# volume-loop

Record a 3D simulation once and play it back forever, without a seam.
Playing costs two texture reads, whatever the simulation cost. Loops that fade over their seam follow [Video Textures (2000)](https://doi.org/10.1145/344779.345012).

## Use
```ts
import { createVolumeLoop } from "./volume-loop";
const loop = await createVolumeLoop(gpu, { size: [128, 88, 56], frames: 40, seconds: 80 });
while (!loop.ready) frame(gpu, (f) => { simulate(f, loop.interval); loop.record(f, volume); }); // values 0 to 1
draw.set({ loop_: loop.value, recording: loop.recording, samp: loop.sampler, time });
```
```wgsl
import { VolumeLoop, volumeLoopSample } from "./volume-loop.wgsl";
let v = volumeLoopSample(loop_, recording, samp, uv, time, motion); // time in seconds wraps by itself
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `size`, `frames` | required | Cells of a frame, and how many frames. Memory is 4 bytes × size × frames. |
| `seconds` | required | Length of the loop, in the simulation's own time. |
| `overlap` | half of `frames` | Extra takes that hide the seam. Longer is smoother and takes longer to bake. |
| `sweep` | everywhere at once | Send the change-over through the volume from one point to another. |

`motion` is how fast things move at this place, in volume widths per second. Zero is fine for slow things.
## Keep in mind
- Let the simulation settle before the first take, so the loop never shows it starting.
- For smoke or water, sweep the way it flows and at about its speed: the seam then travels with it and cannot be seen.
- Motion lets you space frames far apart. An average over the recording is enough: `ashfall` keeps one for all 40 frames.
- Four channels hold what is slow to work out, not only density: `ashfall` keeps its light and shade too.
- Anything you animate on top, such as noise, must repeat with the loop. Free the simulation once `ready` is true.
## Check
`pnpm exec vitest run apps/docs/registry/volume-loop`
