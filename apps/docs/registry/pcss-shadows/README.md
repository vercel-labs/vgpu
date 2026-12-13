# pcss-shadows

Filter a directional light’s orthographic shadow map with a fixed radius or let shadows sharpen where objects touch.
The variable radius follows [Fernando (2005)](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf).

## Use
```wgsl
import { PcssOptions, pcssBias, pcssShadow, pcfShadow } from "./pcss.wgsl";
@group(0) @binding(0) var depths: texture_2d<f32>;
@group(0) @binding(1) var nearest: sampler;
@group(0) @binding(2) var<uniform> settings: PcssOptions;
// In the shader, with top-left UV and axial distance in any consistent unit:
var light = settings;
light.bias = pcssBias(6.0, 0.001, 2.0, settings.bias, 10u);
let visibility = pcssShadow(depths, nearest, uv, 6.0, light);
let fixed = pcfShadow(depths, nearest, uv, 4.0, 0.125);
```
```ts
import { pcssUniform } from './pcss';
probe.set({ depths: map, nearest, settings: pcssUniform({ width: 8 }) });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| near | 1 | Closest possible caster, positive. |
| width | 10 | Width of the square orthographic view, positive. |
| lightRadius | 0.1 | Radius in the width unit, zero for hard edges. |
| bias | 0.002 | Depth offset; positive values use at least half a float16 step, zero disables bias. |

## Keep in mind
- Bind a colour copy, not the depth attachment: rgba16float costs 8 bytes per texel; clear red to far distance.
- Use nearest sampling with clamp-to-edge; filtering depth before comparison changes the result.
- For slopes pass depth change per texel, footprint radius in texels and 10 or 23 fraction bits; a small normal offset also helps.
- Use `pcssShadowRotated` or `pcfShadowRotated` with a final `vec2f(cos(angle), sin(angle))` varying per pixel to trade bands for grain.
- Budget 16 search and 32 filter taps; aim below 32 texels of filter radius to limit grain and missed casters.
## Check
```sh
pnpm exec vitest run apps/docs/registry/pcss-shadows
```
