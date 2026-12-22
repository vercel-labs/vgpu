# volume-lighting

Light for smoke, fire and clouds: shade from the sun and the sky, and the glow of their own hot parts.
Sunlight that bounces inside the cloud follows [Wrenninge, Kulla and Lundqvist (2013)](https://doi.org/10.1145/2504459.2504518).

## Use
```ts
import { createVolumeLighting } from "./volume-lighting";
// medium: your 3D texture. rgb = light given off per metre, a = how much a metre blocks.
const lighting = await createVolumeLighting(gpu, { medium, origin: [-1, 0, -1], extent: [2, 3, 2], sunDirection: [0.7, 0.4, 0.2] });
frameLoop(gpu, (frame) => { writeMedium(frame); lighting.encode(frame); frame.pass(output, march); });
```
```wgsl
import { VolumeLightingBox, volumeLightingUv, volumeLightingSun, VolumeLamp, volumeLampIrradiance } from "./volume-lighting.wgsl";
let l = textureSampleLevel(light, samp, volumeLightingUv(box, p), 0.0); // inside your ray march
let source = m.rgb + albedo * m.a * (l.rgb + sunColour * volumeLightingSun(l.a, dot(ray, box.sunDirection)));
ground += albedo / 3.14159 * volumeLampIrradiance(lamp, world, normal); // the fire lights the room
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `medium`, `origin`, `extent` | required | The gas, and the box it fills in metres. |
| `size` | half of `medium` | Cells of the light grid. |
| `steps` | 12 | Samples towards each light. |
| `sunDirection`, `sky`, `sunReach` | up, black, the whole box | Also through `lighting.set({ ... })`. |

## Keep in mind
- Write `medium` first in the frame, then `encode`, then draw.
- Pair it with `volume-segment` for the march, and `fire-smoke-solver` for the gas.
- The lamp is one soft ball for all the glow, and slides as the fire moves. It casts no shadows on your scene: test your own objects.
- Detail finer than a light cell needs a few samples of your own towards the sun; `ashfall` takes three.
- `rgb` already includes the sky; the sun is kept apart in `a`, because it depends on where you look from.

## Check
`pnpm exec vitest run apps/docs/registry/volume-lighting`
