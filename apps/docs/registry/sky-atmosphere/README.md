# sky-atmosphere

A clear sky for a camera near the ground: the colour of the sky in any direction, the sun disc and the sunlight, from noon to twilight. It follows S. Hillaire, ["A Scalable and Production Ready Sky and Atmosphere Rendering Technique"](https://sebh.github.io/publications/egsr2020.pdf) (EGSR 2020).
## Use
```wgsl
import { SkyAtmosphere, skyAtmosphereLuminance, skyAtmosphereSunDisc, skyAtmosphereSunLight, skyAtmosphereAmbient, skyAtmosphereHorizonBlend } from "./sky-atmosphere.wgsl";
@group(0) @binding(0) var<uniform> sky: SkyAtmosphere; @group(0) @binding(1) var transmittance: texture_2d<f32>; @group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler; // set it to `sky.sampler` (linear, clamp): a repeating sampler wraps at the horizon
let colour = skyAtmosphereLuminance(sky, skyView, samp, dir) + skyAtmosphereSunDisc(sky, transmittance, samp, dir); // dir: unit, from the eye into the sky
```
```ts
import { createSkyAtmosphere, skyAtmosphereUniform } from "./sky-atmosphere";
const sky = await createSkyAtmosphere(gpu, { sunDirection: [0.3, 0.4, 0.5], altitude: 2 }); // async: it compiles three shaders
const scene = effect(gpu, shader, { set: { sky: skyAtmosphereUniform(sky), transmittance: sky.transmittance, skyView: sky.skyView, samp: sky.sampler } });
frameLoop(gpu, (frame) => {
  sky.set({ sunDirection }); scene.set({ sky: skyAtmosphereUniform(sky) }); // after every change
  sky.encode(frame); // once per frame, before the pass that samples the tables
  frame.pass(output, scene);
});
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `sunDirection` | required | Unit vector from the camera towards the sun, y up. |
| `altitude` | 2 | Camera height in metres above the water; under 1 counts as 1. |
| `sunIlluminance` | [1, 1, 1] | Colour and strength of the sun; the sky scales with it. |
| `medium` | Earth | Air and ground (`SkyAtmosphereMedium`, in km), changed field by field. |
All of them, and `sunAngularRadius` (0.004651, the sun disc's radius in radians), also go through `sky.set({ ... })`. `skyAtmosphereSunLight` takes `transmittance`; `skyAtmosphereAmbient` and `skyAtmosphereLuminance` take `skyView`.
## Resize and cleanup
```ts
sky.dispose(); // frees the three tables once the last frame that encoded it was submitted; nothing depends on the output size
```
## Keep in mind
- A moving sun, or an `altitude` change of over half a metre, costs one 192 x 108 pass, a changed `medium` three: set `altitude` once, not every frame. The tables are three `rgba16float` textures of 256 x 64, 32 x 32 and 192 x 108.
- The sun disc is about 14000 times `sunIlluminance` and holds about 90% of `skyAtmosphereSunLight`'s energy: keep `sunIlluminance * exposure` under 4.4 or clamp it with `min(disc, vec3f(65000))`, which only stops infinity, so check it against your bloom.
- Below the horizon the sky is almost black: the water has to reach the horizon, or clamp `direction.y` to 0, also for reflections.
- `skyAtmosphereHorizonBlend(sky, skyView, samp, surface, direction, distance, halfDistance)` is an artistic blend, not aerial perspective: it fades a far surface into the sky just above the horizon, half of it gone at `halfDistance` metres (`direction` goes from the eye to the surface). Real clear air leaves a sea seen from a few metres a sharp line (water 7.9 km away keeps 85% of its light), and this gives the soft one.
- The tables are valid after the first frame is submitted; if a frame is cancelled after `encode`, they stay empty until a value changes. `skyAtmosphereAmbient` takes five lookups, so call it per vertex.
## Check
`pnpm exec vitest run apps/docs/registry/sky-atmosphere`
