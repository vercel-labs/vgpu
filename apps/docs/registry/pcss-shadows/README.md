# pcss-shadows

Filter a shadow map with a fixed radius or let shadows sharpen where objects touch.
The variable radius follows [Fernando (2005)](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf).

## Use
```wgsl
import { PcssOptions, pcssShadow, pcfShadow } from "./pcss.wgsl";
@group(0) @binding(0) var depths: texture_2d<f32>;
@group(0) @binding(1) var nearest: sampler;
@group(0) @binding(2) var<uniform> settings: PcssOptions;
// In the shader, with top-left UV and distance from the light in metres:
let visibility = pcssShadow(depths, nearest, uv, 6.0, settings);
let fixed = pcfShadow(depths, nearest, uv, 4.0, 0.125);
```
```ts
import { pcssUniform } from './pcss';
probe.set({ depths: map, nearest, settings: pcssUniform({ width: 8 }) });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| near | 1 | Closest possible caster in metres, positive. |
| width | 10 | Width of the square orthographic view in metres, positive. |
| lightRadius | 0.1 | Radius in metres, zero for hard edges. |
| bias | 0.002 | Metres subtracted from receiver depth to avoid self-shadowing. |

## Keep in mind
- Store distance in the red channel and clear to the far distance.
- Use nearest sampling with clamp-to-edge; filtering depth before comparison changes the result.
- Leave a margin around casters so the search does not repeat texels at the edge.
- Use `pcssShadowRotated` or `pcfShadowRotated` with a final `vec2f(cos(angle), sin(angle))` varying per pixel to trade bands for grain.
- Visibility runs from 0 (shadow) to 1 (lit); small casters can fall between samples.

## Check
```sh
pnpm exec vitest run apps/docs/registry/pcss-shadows
```
