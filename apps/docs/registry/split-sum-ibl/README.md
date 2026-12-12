# split-sum-ibl

Lights shiny and rough surfaces with an environment picture: mirror-sharp reflections on smooth metal, soft glows on rough plastic.
It follows the split sum of [Karis (2013)](https://blog.selfshadow.com/publications/s2013-shading-course/).

## Use
```ts
import { createSplitSumIbl } from "./split-sum-ibl";
const ibl = await createSplitSumIbl(gpu);             // size 256, 6 levels
frame(gpu, (f) => ibl.encode(f, environment));        // equirectangular, y up; again when it changes
```
```wgsl
import { splitSumDfgUv, splitSumLevel, splitSumSpecular } from "./split-sum-ibl.wgsl";
import { shEquirectUv } from "../sh-irradiance/sh-irradiance.wgsl"; // installed with this item
struct Ibl { levels: u32 }
@group(0) @binding(0) var<uniform> ibl: Ibl;               // ibl.levels from TypeScript
@group(0) @binding(1) var prefiltered: texture_2d<f32>;    // with ibl.sampler
@group(0) @binding(2) var dfg: texture_2d<f32>;            // with ibl.dfgSampler
@group(0) @binding(3) var samp: sampler; @group(0) @binding(4) var dfgSamp: sampler;
let light = textureSampleLevel(prefiltered, samp, shEquirectUv(reflect(-v, n)), splitSumLevel(roughness, ibl.levels)).rgb;
let ab = textureSampleLevel(dfg, dfgSamp, splitSumDfgUv(max(dot(n, v), 1e-4), roughness), 0.0).rg;
let specular = splitSumSpecular(light, ab, f0);
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `size` | 256 | Width of the prefiltered map (height is half): sharper mirror reflections. |
| `levels` | 6 | Roughness steps; level k is roughness k / (levels - 1). |
| `samples` | 128 | Samples per prefiltered texel: less noise around small bright lights. |
## Keep in mind
- `roughness` is the perceptual one (0..1); the item squares it for GGX like ggx-microfacet-brdf.
- Re-run `encode` only when the environment changes: it prefilters every level each time.
- Sample `dfg` with `dfgSampler` (clamped): a repeating sampler darkens the middle of every sphere.
- The direction helpers come from sh-irradiance (`uses`), which is installed with this item.
- The poles of an equirectangular map pinch in the small rough levels: avoid reflections that point straight up.
- The textures are valid after the frame that encoded them is submitted.
## Check
```sh
pnpm exec vitest run apps/docs/registry/split-sum-ibl
```
