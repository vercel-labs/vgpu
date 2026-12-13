# multiscatter-energy-compensation

Keeps rough metals bright: light that bounces between tiny surface bumps is added back instead of lost.
It follows [Kulla and Conty (2017)](https://blog.selfshadow.com/publications/s2017-shading-course/).

## Use
```ts
import { multiscatterAverageAlbedoUniform } from "./multiscatter-energy-compensation";
effect.set({ averageAlbedo: multiscatterAverageAlbedoUniform() }); // E_avg at 32 roughnesses, once (about 0.1 s)
```
```wgsl
import { MultiscatterAverageAlbedo, multiscatterAverageAlbedoAt, multiscatterCompensation } from "./multiscatter-energy-compensation.wgsl";
import { splitSumSpecular } from "../split-sum-ibl/split-sum-ibl.wgsl";
@group(0) @binding(5) var<uniform> averageAlbedo: MultiscatterAverageAlbedo;
// light: prefiltered radiance, ab: the DFG pair of split-sum-ibl at (nv, roughness)
let eAvg = multiscatterAverageAlbedoAt(averageAlbedo, roughness);
let specular = splitSumSpecular(light, ab, f0) + light * multiscatterCompensation(ab, eAvg, f0);
```
For a direct light add `multiscatterLobe(eOut, eIn, eAvg) * multiscatterFresnel(multiscatterFresnelAverage(f0), eAvg) * nl`: E of the light's direction (`eIn`) is `A + B` of a second DFG fetch at nl, one per light.
## Keep in mind
- `roughness` is the perceptual one, as in split-sum-ibl; E(mu) is `A + B` of its DFG table.
- Metals change the most; a dielectric with f0 = 0.04 gets back well under 1% of its light.
- The bounced light uses the same prefiltered radiance as the single bounce: an approximation.
## Check
```sh
pnpm exec vitest run apps/docs/registry/multiscatter-energy-compensation
```
