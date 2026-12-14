# perlin-worley-cloud-noise

Bake two volumes for the shape and ragged edges of clouds.
Based on the [cloud modeling talk by Schneider and Vos (2015)](https://advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf).

## Use
```wgsl
import { perlinWorleyErode } from "./cloud.wgsl";
let b = textureSampleLevel(base, repeat, p, 0.0);
let w = textureSampleLevel(detail, repeat, p * 4.0, 0.0).rgb;
let d = perlinWorleyErode(smoothstep(0.52,0.91,b.r), w);
```
```ts
const noise = await createCloudNoise(gpu, {baseSize:128, detailSize:32});
const repeat = sampler(gpu, {minFilter:'linear', magFilter:'linear',
  addressModeU:'repeat', addressModeV:'repeat', addressModeW:'repeat'});
frame(gpu, f => noise.encode(f));
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| baseSize | 128 | Shape edge length, multiple of four from 4 to 256. |
| detailSize | 32 | Detail edge length, same limits. |
## Resize and cleanup
```ts
noise.dispose(); // fixed sizes, after submission
```
## Keep in mind
- Bind `noise.base` and `noise.detail` with a linear sampler that repeats on all three axes.
- Base red already includes the three billow bands in GBA.
- Both volumes repeat every unit; use smaller texture coordinates for larger clouds.
- Use `perlinWorleyGradient(p,6)` and `perlinWorleyBand(p,12)` for custom frequencies (1–1024).
- By default each encode rewrites 128³ and 32³ RGBA8 texels (8.125 MiB), so bake once.

## Check
```sh
pnpm exec vitest run apps/docs/registry/perlin-worley-cloud-noise
```
