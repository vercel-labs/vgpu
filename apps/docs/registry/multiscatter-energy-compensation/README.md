# multiscatter-energy-compensation

Keeps rough metals bright: light that bounces between tiny surface bumps is added back instead of lost.
It follows [Kulla and Conty (2017)](https://blog.selfshadow.com/publications/s2017-shading-course/).

## Use
```ts
import { multiscatterAverageAlbedoTable } from "./multiscatter-energy-compensation";
const eAvg = multiscatterAverageAlbedoTable(32); // E_avg at roughness (i + 0.5) / 32: a uniform or a 1D texture
```
```wgsl
import { multiscatterCompensation } from "./multiscatter-energy-compensation.wgsl";
import { splitSumSpecular } from "../split-sum-ibl/split-sum-ibl.wgsl";
// light: prefiltered radiance, ab: the DFG pair of split-sum-ibl, eAvg: from the table at this roughness
let specular = splitSumSpecular(light, ab, f0) + light * multiscatterCompensation(ab, eAvg, f0);
```
For direct lights add `multiscatterLobe(eOut, eIn, eAvg) * multiscatterFresnel(multiscatterFresnelAverage(f0), eAvg) * nl` to the BRDF.
## Keep in mind
- `roughness` is the perceptual one, as in split-sum-ibl; E(mu) is `A + B` of its DFG table.
- The table is computed on the CPU (about 0.1 s for 32 entries): build it once, not per frame.
- Metals change the most; a dielectric with f0 = 0.04 gets back well under 1% of its light.
- The bounced light uses the same prefiltered radiance as the single bounce: an approximation.
## Check
```sh
pnpm exec vitest run apps/docs/registry/multiscatter-energy-compensation
```
