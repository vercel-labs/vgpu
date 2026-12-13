# charlie-sheen

Gives cloth and velvet their soft glow at the edges, where fibres catch the light.
It follows the sheen of [Estevez and Kulla (2017)](https://blog.selfshadow.com/publications/s2017-shading-course/).

## Use
```ts
import { createCharlieSheenTable } from "./charlie-sheen";
const table = createCharlieSheenTable(gpu); // bind table.texture and table.sampler
```
```wgsl
import { charlieSheen, charlieSheenBaseScale, charlieSheenTableUv } from "./charlie-sheen.wgsl";
let tv = textureSampleLevel(table, samp, charlieSheenTableUv(nv, alpha), 0.0).rg; // (Lambda, albedo)
let tl = textureSampleLevel(table, samp, charlieSheenTableUv(nl, alpha), 0.0).rg;
let sheen = sheenColor * charlieSheen(dot(n, h), nv, nl, alpha, tv.x, tl.x);
let radiance = (base * charlieSheenBaseScale(tv.y, sheenColor) + sheen) * nl * lightColor;
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `size` | 32 | Table width and height. |
| `steps` | 64 | Points per integral: accuracy against build time. |
## Keep in mind
- `alpha` is the sheen roughness in (0, 1], used as it is (no squaring inside, unlike the other items' roughness); small values give a tight rim, 1 a soft fuzz.
- The table is computed on the CPU when you create it (about 0.3 s): create it once.
- Clamp nv and nl above 0 before dividing; the visibility grows quickly at grazing angles.
- Dim the layer under the sheen with `charlieSheenBaseScale`, or the cloth gets brighter than its light.
## Check
```sh
pnpm exec vitest run apps/docs/registry/charlie-sheen
```
