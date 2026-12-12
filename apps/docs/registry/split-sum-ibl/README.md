# split-sum-ibl

Lights shiny and rough surfaces with an environment picture: mirror-sharp reflections on smooth metal, soft glows on rough plastic.
It follows the split sum of [Karis (2013)](https://blog.selfshadow.com/publications/s2013-shading-course/).

## Use
```ts
import { createSplitSumIbl } from "./split-sum-ibl";
const ibl = await createSplitSumIbl(gpu);             // size 256, 6 levels
frame(gpu, (f) => ibl.encode(f, environment));        // equirectangular, y up; again when it changes
// bind ibl.prefiltered with ibl.sampler, ibl.dfg with ibl.dfgSampler, and ibl.levels
```
```wgsl
import { splitSumDfgUv, splitSumLevel, splitSumSpecular } from "./split-sum-ibl.wgsl";
import { shEquirectUv } from "../sh-irradiance/sh-irradiance.wgsl";
let light = textureSampleLevel(prefiltered, samp, shEquirectUv(reflect(-v, n)), splitSumLevel(roughness, levels)).rgb;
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
- The top and bottom of the equirectangular map pinch: rough surfaces facing straight up or down can show a small dimple.
- Re-run `encode` only when the environment changes: it prefilters every level each time.
- Sample `dfg` with `dfgSampler` (clamped): a repeating sampler darkens the middle of every sphere.
- The textures are valid after the frame that encoded them is submitted.
## Check
```sh
pnpm exec vitest run apps/docs/registry/split-sum-ibl
```
