# perlin-worley-cloud-noise

Bake two volumes for the shape and ragged edges of clouds.
Based on the [cloud modeling talk by Schneider and Vos (2015)](https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn).

## Use
```wgsl
import { perlinWorleyErode } from "./cloud.wgsl";
let b = textureSampleLevel(base, repeat, p, 0.0);
let w = textureSampleLevel(detail, repeat, p * 4.0, 0.0).rgb;
let d = perlinWorleyErode(smoothstep(0.52,0.91,b.r), w);
```
```ts
const noise = await createCloudNoise(gpu);
frame(gpu, f => noise.encode(f));
```
## Resize and cleanup
```ts
noise.dispose(); // fixed sizes, after submission
```
## Keep in mind
- Bind `noise.base` and `noise.detail` with a linear sampler that repeats on all three axes.
- Base red gives the shape and the remaining channels give increasingly fine billows.
- Both volumes repeat every unit; use smaller texture coordinates for larger clouds.
- Each encode rewrites 128³ and 32³ RGBA8 texels (8.125 MiB), so bake once.

## Check
```sh
pnpm exec vitest run apps/docs/registry/perlin-worley-cloud-noise
```
