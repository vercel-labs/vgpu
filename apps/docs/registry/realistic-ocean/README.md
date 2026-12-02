# realistic-ocean

Open sea to the horizon under a real sky, with sun glitter, whitecaps and a soft glow around the sun. Built only from [fft-ocean](../fft-ocean), [ocean-foam](../ocean-foam), [ocean-shading](../ocean-shading), [sky-atmosphere](../sky-atmosphere) and [pyramid-bloom](../pyramid-bloom).

## Use
```ts
import { createRealisticOcean } from "./realistic-ocean";
const ocean = await createRealisticOcean(gpu, { size: surface.size, sunDirection: [0, 0.14, -1] }); // async: it compiles shaders
let last = 0;
frameLoop(gpu, (frame) => {
  const { time } = clock(gpu);
  const camera = { position: [0, 4, 0], target: [0.34, 3.93, -0.94] }; // metres, y up, sea at y = 0
  ocean.encode(frame, { time, deltaSeconds: time - last, camera }, surface); // once per frame
  last = time;
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `sunDirection` | required | From the eye towards the sun, y up. |
| `exposure` | 2.8 | Brightness; it already follows the sun, so noon and dusk both read. |
| `windSpeed`, `windDirection` | 13, 18 degrees | Size and heading of the waves. |
| `foamThreshold` | 0.87 | Higher gives more whitecaps. |
| `bloomIntensity` | 0.02 | Glow around the sun and the glitter. |
All but `size` also go through `ocean.set({ ... })`; camera `fov` (vertical degrees) defaults to 40.
## Resize and cleanup
```ts
ocean.resize([width, height]); // before the first encode at the new size
ocean.dispose();
```
## Keep in mind
- Foam builds up over frames: pass the real `deltaSeconds` and call `ocean.reset()` after a jump in time.
- Keep the camera at least 2 m above the sea, and move it slowly: the water mesh follows it.
- Whitecaps facing away from a low sun are lit with a wrapped sun term here, not by `oceanShadingColor`.
- A frame takes about 0.9 ms at 1600 x 900 on an Apple M5 Max; most of it is the 1.2 million vertices of the water.
## Check
`pnpm registry:check realistic-ocean --demo <dir>`
