# realistic-ocean

Open sea to the horizon at golden hour: swell, waves and centimetre ripples, a sun path of separate glints, turquoise light through backlit crests, lacy whitecaps, ray-marched cumulus over high thin clouds and a graded filmic picture. Built only from [fft-ocean](../fft-ocean), [jacobian-foam](../jacobian-foam), [microfacet-water](../microfacet-water), [sky-view-lut](../sky-view-lut), [raymarched-cloud-layer](../raymarched-cloud-layer) and [pyramid-bloom](../pyramid-bloom).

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
| `exposure` | 3 | Brightness; it already follows the sun, so noon and dusk both read. |
| `windSpeed`, `windDirection` | 12, 18 degrees | Size and heading of the waves (and of the foam streaks). |
| `foamThreshold` | 0.96 | Higher gives more whitecaps (Jacobian of the swell). |
| `bloomIntensity` | 0.025 | Glow around the sun and the glitter. |
| `cloudCoverage` | 0.5 | How much of the sky is cumulus, 0 to 1 (raymarched-cloud-layer `coverage`). |
All but `size` also go through `ocean.set({ ... })`; camera `fov` (vertical degrees) defaults to 40.
## Resize and cleanup
```ts
ocean.resize([width, height]); // before the first encode at the new size
ocean.dispose();
```
## Keep in mind
- Foam builds up over frames: pass the real `deltaSeconds` and call `ocean.reset()` after a jump in time.
- Keep the camera at least 2 m above the sea, and move it slowly: the water mesh follows it.
- Whitecaps are lit with a wrapped sun term and the crest glow is the glue's (`realisticOceanGlow`); microfacet-water draws reflection, glitter and body with `crestStrength: 0`.
- The small cascades fade slowly (from 4 to 32 texels per pixel) so the sun path keeps its glints far out; what they no longer draw widens the glitter (`fftOceanCascadesSlopeVariance`, recomputed when the wind changes). The sky is reflected by a second, early-faded normal so it does not alias into noise (`realisticOceanSurface`).
- The cascades turn the 15 m field fast: keep `time` under about ten minutes.
- The water reflects the thin clouds only: the cumulus are not in the reflection and cast no shadow, so the views keep them off the sun and its path. A frame takes about 4.9 ms at 1600 x 900 on an Apple M5 Max, 3.2 ms of it the cumulus march at half resolution (three water fields, 1.2 million vertices, about 50 texture samples per water pixel).
## Check
`pnpm registry:check realistic-ocean --demo <dir>`
