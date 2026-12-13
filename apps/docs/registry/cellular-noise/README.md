# cellular-noise

Get the distances to the closest two seeds and a colour key for the nearest one.
This follows [Worley (1996)](https://dl.acm.org/doi/pdf/10.1145/237170.237267) with one seed per cell.

## Use
```wgsl
import { cellularNoise2, cellularNoise3Tiled } from "./cellular-noise.wgsl";
let cell = cellularNoise2(uv * 6.5);
let edge = cell.f2 - cell.f1;
let cloud = cellularNoise3Tiled(p, vec3i(8)).f1;
```

## Keep in mind
- Use `cellularNoise2Tiled` or `cellularNoise3Tiled` with a positive integer repeat count per axis.
- Positions are in cells; keep their magnitudes and repeat counts at or below 1048576.
- Fine detail degrades past about 65536 cells; wrap or offset large coordinates before conversion to f32.
- The gap goes to zero at borders, where rounding can change which seed wins.
- The `id` is a colour key, not a unique index.
- The shader checks up to 25 boxes in 2D and 125 in 3D; bake volumes you sample often.

## Check
```sh
pnpm exec vitest run apps/docs/registry/cellular-noise
```
